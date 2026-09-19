import math
from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo
from typing import Literal

import httpx
from fastapi import Depends, HTTPException, Query
from pydantic import BaseModel, Field

PRAYERS = {'Subuh': 'Fajr', 'Zuhur': 'Dhuhr', 'Asar': 'Asr', 'Magrib': 'Maghrib', 'Isya': 'Isha'}
QURAN_AYAT_COUNTS = (
    7, 286, 200, 176, 120, 165, 206, 75, 129, 109, 123, 111, 43, 52, 99, 128, 111, 110, 98, 135,
    112, 78, 118, 64, 77, 227, 93, 88, 69, 60, 34, 30, 73, 54, 45, 83, 182, 88, 75, 85,
    54, 53, 89, 59, 37, 35, 38, 29, 18, 45, 60, 49, 62, 55, 78, 96, 29, 22, 24, 13,
    14, 11, 11, 18, 12, 12, 30, 52, 52, 44, 28, 28, 20, 56, 40, 31, 50, 40, 46, 42,
    29, 19, 36, 25, 22, 17, 19, 26, 30, 20, 15, 21, 11, 8, 8, 19, 5, 8, 8, 11,
    11, 8, 3, 9, 5, 4, 7, 3, 6, 3, 5, 4, 5, 6,
)


class CheckIn(BaseModel):
    date: date
    prayer: Literal['Subuh', 'Zuhur', 'Asar', 'Magrib', 'Isya']
    completed: bool


class QuranBookmark(BaseModel):
    surah: int = Field(ge=1, le=114)
    verse: int = Field(ge=1, le=286)


def valid_quran_verse(surah: int, verse: int) -> bool:
    return 1 <= surah <= len(QURAN_AYAT_COUNTS) and 1 <= verse <= QURAN_AYAT_COUNTS[surah - 1]


def register_routes(router, db, http, current_user, Data, get_settings):
    async def cached(key, url, params=None):
        hit = await db.cache.find_one({'key': key}, {'_id': 0})
        if hit and hit['expires_at'].replace(tzinfo=timezone.utc) > datetime.now(timezone.utc):
            return hit['data']
        try:
            response = await http.get(url, params=params)
            response.raise_for_status()
            payload = response.json()
            if payload.get('code') != 200 or 'data' not in payload:
                raise ValueError('invalid payload')
        except (httpx.HTTPError, ValueError):
            raise HTTPException(503, 'Sumber data belum dapat dijangkau. Silakan coba lagi.')
        await db.cache.update_one({'key': key}, {'$set': {'data': payload['data'], 'expires_at': datetime.now(timezone.utc) + timedelta(days=7)}}, upsert=True)
        return payload['data']

    @router.get('/prayers', response_model=Data)
    async def prayers(latitude: float = Query(ge=-90, le=90), longitude: float = Query(ge=-180, le=180), day: date = Query()):
        data = await cached(f'prayers:{day}:{latitude:.4f}:{longitude:.4f}',
                            f'https://api.aladhan.com/v1/timings/{day.strftime("%d-%m-%Y")}',
                            {'latitude': latitude, 'longitude': longitude, 'method': 20})
        times = [{'name': name, 'time': data['timings'][key][:5]} for name, key in PRAYERS.items()]
        return Data(data={'prayers': times, 'sunrise': data['timings']['Sunrise'][:5],
                          'hijri': data['date']['hijri'], 'timezone': data['meta']['timezone'],
                          'method': 'Kemenag RI · AlAdhan', 'date': day.isoformat()})

    @router.get('/quran', response_model=Data)
    async def quran():
        return Data(data=await cached('quran-list', 'https://equran.id/api/v2/surat'))

    @router.get('/quran/daily', response_model=Data)
    async def daily(day: date = Query()):
        choices = [(94, 5), (93, 5), (2, 152), (13, 28), (94, 6), (2, 153), (20, 14), (65, 3), (39, 53), (2, 186), (29, 69), (3, 139), (12, 87), (2, 286), (57, 4), (50, 16), (73, 8), (17, 78), (11, 114), (62, 10), (2, 45), (103, 3), (8, 2), (33, 41)]
        surah, verse = choices[day.toordinal() % len(choices)]
        data = await cached(f'quran-{surah}', f'https://equran.id/api/v2/surat/{surah}')
        item = next(item for item in data['ayat'] if item['nomorAyat'] == verse)
        return Data(data={**item, 'surah': data['namaLatin'], 'number': surah})

    @router.get('/quran/bookmarks', response_model=Data)
    async def quran_bookmarks(user=Depends(current_user)):
        bookmarks = await db.quran_bookmarks.find(
            {'user_id': user['user_id']},
            {'_id': 0, 'surah': 1, 'verse': 1, 'created_at': 1},
        ).sort('created_at', -1).to_list(500)
        return Data(data=bookmarks)

    @router.put('/quran/bookmarks', response_model=Data)
    async def add_quran_bookmark(body: QuranBookmark, user=Depends(current_user)):
        if not valid_quran_verse(body.surah, body.verse):
            raise HTTPException(422, 'Nomor ayat tidak valid untuk surah tersebut.')
        key = {'user_id': user['user_id'], 'surah': body.surah, 'verse': body.verse}
        await db.quran_bookmarks.update_one(
            key,
            {'$setOnInsert': {'created_at': datetime.now(timezone.utc).isoformat()}},
            upsert=True,
        )
        return Data(data={**key, 'created_at': (await db.quran_bookmarks.find_one(key, {'_id': 0}))['created_at']})

    @router.delete('/quran/bookmarks/{surah}/{verse}', response_model=Data)
    async def remove_quran_bookmark(surah: int, verse: int, user=Depends(current_user)):
        if not valid_quran_verse(surah, verse):
            raise HTTPException(422, 'Nomor ayat tidak valid untuk surah tersebut.')
        await db.quran_bookmarks.delete_one({'user_id': user['user_id'], 'surah': surah, 'verse': verse})
        return Data(data={'ok': True, 'surah': surah, 'verse': verse})

    @router.get('/quran/{number}', response_model=Data)
    async def surah(number: int):
        if not 1 <= number <= 114:
            raise HTTPException(422, 'Nomor surah harus 1–114.')
        return Data(data=await cached(f'quran-{number}', f'https://equran.id/api/v2/surat/{number}'))

    @router.get('/qibla', response_model=Data)
    async def qibla(latitude: float = Query(ge=-90, le=90), longitude: float = Query(ge=-180, le=180)):
        lat, lon, kaaba_lat, kaaba_lon = map(math.radians, [latitude, longitude, 21.422487, 39.826206])
        delta = kaaba_lon - lon
        bearing = (math.degrees(math.atan2(math.sin(delta), math.cos(lat) * math.tan(kaaba_lat) - math.sin(lat) * math.cos(delta))) + 360) % 360
        a = math.sin((kaaba_lat-lat)/2)**2 + math.cos(lat)*math.cos(kaaba_lat)*math.sin(delta/2)**2
        distance = 6371 * 2 * math.atan2(math.sqrt(a), math.sqrt(max(0, 1-a)))
        return Data(data={'bearing': round(bearing, 1), 'distance_km': round(distance)})

    @router.put('/checkins', response_model=Data)
    async def checkin(body: CheckIn, user=Depends(current_user)):
        settings = await get_settings(user)
        today = datetime.now(ZoneInfo(settings.timezone)).date()
        if body.date > today:
            raise HTTPException(422, 'Salat di masa depan belum dapat dicatat.')
        key = {'user_id': user['user_id'], 'date': body.date.isoformat(), 'prayer': body.prayer}
        if body.completed:
            await db.logs.update_one(key, {'$set': {'completed_at': datetime.now(timezone.utc).isoformat()}}, upsert=True)
        else:
            await db.logs.delete_one(key)
        return Data(data={'ok': True, 'completed': body.completed})

    @router.get('/progress', response_model=Data)
    async def progress(month: str = Query(pattern=r'^\d{4}-\d{2}$'), user=Depends(current_user)):
        try:
            month_start = date.fromisoformat(f'{month}-01')
        except ValueError:
            raise HTTPException(422, 'Bulan tidak valid.')

        # Aggregate to one row per date instead of loading every log into the
        # API process. This keeps the response correct for long-lived accounts
        # and avoids the old 50,000-log truncation.
        day_rows = await db.logs.aggregate([
            {'$match': {'user_id': user['user_id']}},
            {'$group': {
                '_id': '$date',
                'prayers': {'$addToSet': '$prayer'},
                'count': {'$sum': 1},
            }},
            {'$project': {'_id': 0, 'date': '$_id', 'prayers': 1, 'count': 1}},
        ]).to_list(length=None)

        grouped = {}
        total = 0
        for row in day_rows:
            names = set(row.get('prayers') or [])
            grouped[row['date']] = [name for name in PRAYERS if name in names]
            total += int(row.get('count') or 0)

        settings = await get_settings(user)
        today = datetime.now(ZoneInfo(settings.timezone)).date()
        full = {
            day for day, names in grouped.items()
            if set(names) == set(PRAYERS) and len(names) == len(PRAYERS)
        }
        cursor = today if today.isoformat() in full else today - timedelta(days=1)
        streak = 0
        while cursor.isoformat() in full:
            streak += 1
            cursor -= timedelta(days=1)
        best = run = 0
        previous = None
        for day in sorted(full):
            d = date.fromisoformat(day)
            run = run + 1 if previous and d == previous + timedelta(days=1) else 1
            best = max(best, run)
            previous = d
        levels = [{'name': 'Awan', 'days': 1, 'icon': 'cloud'}, {'name': 'Bintang', 'days': 7, 'icon': 'star'},
                  {'name': 'Purnama', 'days': 30, 'icon': 'moon'}, {'name': 'Syams', 'days': 100, 'icon': 'sunny'}]
        next_month = (month_start.replace(day=28) + timedelta(days=4)).replace(day=1)
        month_start_key = month_start.isoformat()
        next_month_key = next_month.isoformat()
        recent_start_key = (today - timedelta(days=6)).isoformat()
        return Data(data={'streak': streak, 'best': best, 'total': total, 'complete_days': len(full),
                          'today': grouped.get(today.isoformat(), []), 'date': today.isoformat(),
                          'recent': {d: p for d, p in grouped.items() if recent_start_key <= d <= today.isoformat()},
                          'calendar': {d: p for d, p in grouped.items() if month_start_key <= d < next_month_key},
                          'completed_dates': sorted(full),
                          'levels': [{**level, 'unlocked': best >= level['days']} for level in levels]})
