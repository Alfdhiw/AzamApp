package com.azam.blocker

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.text.ParsePosition
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Locale
import java.util.TimeZone
import java.util.UUID

data class BlockerScheduleEntry(
  val id: String,
  val date: String,
  val prayer: String,
  val time: String,
)

data class BlockerConfig(
  val enabled: Boolean,
  val adhanSound: Boolean,
  val backendUrl: String,
  val timezone: String,
  val latitude: Double?,
  val longitude: Double?,
  val blockedPackages: Set<String>,
  val blockedPrayers: Set<String>,
  val reminderMinutes: Long,
  val schedule: List<BlockerScheduleEntry>,
  val completedCheckins: Set<String>,
)

internal object BlockerScheduleResolver {
  /** Next native wake-up, including completed windows which supersede older prayers. */
  fun nextBoundaryMillis(config: BlockerConfig, nowMillis: Long): Long? {
    if (!config.enabled || config.blockedPackages.isEmpty() || config.blockedPrayers.isEmpty()) return null
    val zone = BlockerStore.timeZone(config.timezone)
    val calendar = Calendar.getInstance(zone).apply { timeInMillis = nowMillis }
    val format = SimpleDateFormat("yyyy-MM-dd", Locale.US).apply { timeZone = zone }
    val firstDate = format.format(calendar.time)
    calendar.add(Calendar.DAY_OF_YEAR, BlockerStore.SCHEDULE_WINDOW_DAYS - 1)
    val lastDate = format.format(calendar.time)
    return config.schedule.asSequence()
      .filter { it.date in firstDate..lastDate && config.blockedPrayers.contains(it.prayer) }
      .mapNotNull { BlockerStore.parseStartMillis(it, zone, config.reminderMinutes) }
      .filter { it > nowMillis }
      .minOrNull()
  }

  fun activeEntry(config: BlockerConfig, nowMillis: Long): BlockerScheduleEntry? {
    if (!config.enabled || config.blockedPackages.isEmpty() || config.blockedPrayers.isEmpty()) return null
    val zone = BlockerStore.timeZone(config.timezone)
    val latestStartedEntry = config.schedule.mapNotNull { entry ->
      if (!config.blockedPrayers.contains(entry.prayer)) return@mapNotNull null
      val start = BlockerStore.parseStartMillis(entry, zone, config.reminderMinutes) ?: return@mapNotNull null
      if (nowMillis >= start) start to entry else null
    }.maxByOrNull { it.first }?.second

    // Resolve the newest prayer window before checking completion. Filtering
    // completed entries first resurrects an older missed prayer immediately
    // after the user checks in for the current one.
    return latestStartedEntry?.takeUnless { config.completedCheckins.contains(it.id) }
  }

}

object BlockerStore {
  const val SCHEDULE_WINDOW_DAYS = 14
  private const val PREFS = "azam_blocker"
  private const val CONFIG = "config"
  private const val LAST_ADHAN_ENTRY_ID = "lastAdhanEntryId"
  private const val ACTIVE_ADHAN_ENTRY_ID = "activeAdhanEntryId"
  private const val PENDING_CHECKIN_ID = "pendingCheckinId"
  private const val PENDING_CHECKIN_TOKEN = "pendingCheckinToken"
  private const val PENDING_CHECKIN_AT = "pendingCheckinAt"
  private const val CHECKIN_TOKEN_TTL_MS = 120_000L

  private fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  fun save(context: Context, values: Map<String, Any?>) {
    val json = JSONObject()
    values.forEach { (key, value) -> json.put(key, JSONObject.wrap(value)) }
    val previous = raw(context)
    listOf(LAST_ADHAN_ENTRY_ID, ACTIVE_ADHAN_ENTRY_ID).forEach { key ->
      if (!json.has(key) && previous.has(key)) json.put(key, previous.optString(key, ""))
    }
    if (json.optJSONArray("schedule")?.length() == 0) {
      raw(context).optJSONArray("schedule")?.let { json.put("schedule", it) }
    }
    val hasSchedule = (json.optJSONArray("schedule")?.length() ?: 0) > 0
    val hasBlockedPackages = (json.optJSONArray("blockedPackages")?.length() ?: 0) > 0
    val hasBlockedPrayers = (json.optJSONArray("blockedPrayers")?.length() ?: 0) > 0
    if (!hasSchedule || !hasBlockedPackages || !hasBlockedPrayers) {
      json.put("enabled", false)
    }
    prefs(context).edit().putString(CONFIG, json.toString()).apply()
  }

  fun clear(context: Context) {
    prefs(context).edit().clear().apply()
  }

  fun raw(context: Context): JSONObject {
    val value = prefs(context).getString(CONFIG, null) ?: return JSONObject()
    return try { JSONObject(value) } catch (_: Exception) { JSONObject() }
  }

  fun isEnabled(context: Context) = parse(context).enabled

  fun parse(context: Context): BlockerConfig {
    val json = raw(context)
    return BlockerConfig(
      enabled = json.optBoolean("enabled", false),
      adhanSound = json.optBoolean("adhanSound", true),
      backendUrl = json.optString("backendUrl", "").trimEnd('/'),
      timezone = json.optString("timezone", "Asia/Jakarta"),
      latitude = if (json.has("latitude") && !json.isNull("latitude")) json.optDouble("latitude") else null,
      longitude = if (json.has("longitude") && !json.isNull("longitude")) json.optDouble("longitude") else null,
      blockedPackages = json.optStringSet("blockedPackages"),
      blockedPrayers = json.optStringSet("blockedPrayers"),
      reminderMinutes = json.optLong("reminderMinutes", 10L).coerceIn(0L, 180L),
      schedule = json.optSchedule(),
      completedCheckins = json.optStringSet("completedCheckins"),
    )
  }

  fun updateSchedule(context: Context, entries: List<BlockerScheduleEntry>) {
    val json = raw(context)
    json.put("schedule", entries.toJson())
    prefs(context).edit().putString(CONFIG, json.toString()).apply()
  }

  fun setCompleted(context: Context, checkinId: String, completed: Boolean) {
    val json = raw(context)
    val completedIds = json.optStringSet("completedCheckins").toMutableSet()
    if (completed) completedIds.add(checkinId) else completedIds.remove(checkinId)
    json.put("completedCheckins", JSONArray(completedIds.toList()))
    prefs(context).edit().putString(CONFIG, json.toString()).apply()
  }

  @Synchronized
  fun issueCheckinToken(context: Context, entryId: String): String? {
    val config = parse(context)
    if (!config.enabled || config.completedCheckins.contains(entryId)) return null
    if (BlockerScheduleResolver.activeEntry(config, System.currentTimeMillis())?.id != entryId) return null

    val token = UUID.randomUUID().toString().replace("-", "") + UUID.randomUUID().toString().replace("-", "")
    val saved = prefs(context).edit()
      .putString(PENDING_CHECKIN_ID, entryId)
      .putString(PENDING_CHECKIN_TOKEN, token)
      .putLong(PENDING_CHECKIN_AT, System.currentTimeMillis())
      .commit()
    return token.takeIf { saved }
  }

  @Synchronized
  fun consumeCheckinToken(context: Context, entryId: String, token: String): Boolean {
    val preferences = prefs(context)
    val storedId = preferences.getString(PENDING_CHECKIN_ID, null)
    val storedToken = preferences.getString(PENDING_CHECKIN_TOKEN, null)
    val issuedAt = preferences.getLong(PENDING_CHECKIN_AT, 0L)
    if (storedId != entryId || storedToken.isNullOrBlank() || storedToken != token) return false

    // A matching token is one-use even if it expired or its schedule was
    // disabled while Azam was opening.
    preferences.edit()
      .remove(PENDING_CHECKIN_ID)
      .remove(PENDING_CHECKIN_TOKEN)
      .remove(PENDING_CHECKIN_AT)
      .commit()

    val age = System.currentTimeMillis() - issuedAt
    if (age !in 0..CHECKIN_TOKEN_TTL_MS) return false
    val config = parse(context)
    return config.enabled && !config.completedCheckins.contains(entryId) &&
      BlockerScheduleResolver.activeEntry(config, System.currentTimeMillis())?.id == entryId
  }

  @Synchronized
  fun revokeCheckinToken(context: Context, token: String) {
    val preferences = prefs(context)
    if (preferences.getString(PENDING_CHECKIN_TOKEN, null) != token) return
    preferences.edit()
      .remove(PENDING_CHECKIN_ID)
      .remove(PENDING_CHECKIN_TOKEN)
      .remove(PENDING_CHECKIN_AT)
      .commit()
  }

  fun findScheduleEntry(context: Context, entryId: String): BlockerScheduleEntry? =
    parse(context).schedule.firstOrNull { it.id == entryId }

  fun hasAdhanPlayed(context: Context, entryId: String): Boolean =
    raw(context).optString(LAST_ADHAN_ENTRY_ID, "") == entryId

  fun lastAdhanEntryId(context: Context): String =
    raw(context).optString(LAST_ADHAN_ENTRY_ID, "")

  fun activeAdhanEntryId(context: Context): String =
    raw(context).optString(ACTIVE_ADHAN_ENTRY_ID, "")

  fun markAdhanStarted(context: Context, entryId: String) {
    val json = raw(context)
    json.put(LAST_ADHAN_ENTRY_ID, entryId)
    json.put(ACTIVE_ADHAN_ENTRY_ID, entryId)
    prefs(context).edit().putString(CONFIG, json.toString()).apply()
  }

  fun markAdhanFinished(context: Context, entryId: String) {
    val json = raw(context)
    if (json.optString(ACTIVE_ADHAN_ENTRY_ID, "") == entryId) {
      json.put(ACTIVE_ADHAN_ENTRY_ID, "")
      prefs(context).edit().putString(CONFIG, json.toString()).apply()
    }
  }

  fun activeEntry(context: Context, nowMillis: Long = System.currentTimeMillis()): BlockerScheduleEntry? {
    return BlockerScheduleResolver.activeEntry(parse(context), nowMillis)
  }

  fun prayerMillis(context: Context, entry: BlockerScheduleEntry): Long? {
    val config = parse(context)
    return parseTimeMillis(entry, timeZone(config.timezone), 0L)
  }

  internal fun timeZone(value: String): TimeZone {
    val zone = value.trim()
    return if (zone in TimeZone.getAvailableIDs()) TimeZone.getTimeZone(zone) else TimeZone.getTimeZone("Asia/Jakarta")
  }

  internal fun parseStartMillis(entry: BlockerScheduleEntry, zone: TimeZone, reminderMinutes: Long): Long? =
    parseTimeMillis(entry, zone, reminderMinutes)

  private fun parseTimeMillis(entry: BlockerScheduleEntry, zone: TimeZone, offsetMinutes: Long): Long? {
    val format = SimpleDateFormat("yyyy-MM-dd HH:mm", Locale.US).apply {
      timeZone = zone
      isLenient = false
    }
    val position = ParsePosition(0)
    val parsed = format.parse("${entry.date} ${entry.time}", position) ?: return null
    if (position.index != "${entry.date} ${entry.time}".length) return null
    return parsed.time - offsetMinutes * 60_000L
  }

  private fun JSONObject.optStringSet(key: String): Set<String> {
    val array = optJSONArray(key) ?: return emptySet()
    return buildSet {
      for (index in 0 until array.length()) {
        val value = array.optString(index).trim()
        if (value.isNotEmpty()) add(value)
      }
    }
  }

  private fun JSONObject.optSchedule(): List<BlockerScheduleEntry> {
    val array = optJSONArray("schedule") ?: return emptyList()
    return buildList {
      for (index in 0 until array.length()) {
        val item = array.optJSONObject(index) ?: continue
        val date = item.optString("date").trim()
        val prayer = item.optString("prayer").trim()
        val time = item.optString("time").trim()
        if (date.isNotEmpty() && prayer.isNotEmpty() && time.isNotEmpty()) {
          add(BlockerScheduleEntry(item.optString("id", "$date:$prayer"), date, prayer, time))
        }
      }
    }
  }

  private fun List<BlockerScheduleEntry>.toJson() = JSONArray().also { array ->
    forEach { entry ->
      array.put(JSONObject().apply {
        put("id", entry.id); put("date", entry.date); put("prayer", entry.prayer); put("time", entry.time)
      })
    }
  }
}
