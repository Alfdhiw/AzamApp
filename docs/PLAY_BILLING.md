# Azam Pro — integrasi Google Play

Kode checkout Android, verifikasi backend, RTDN, rekonsiliasi, dan bukti akses offline sudah tersedia. **Ini bukan aktivasi penjualan:** produk Console, secret backend, public key APK, serta pengujian transaksi masih harus disiapkan. Jangan mengaktifkan penjualan publik sebelum checklist pengujian selesai.

Untuk fase percobaan saat ini, pengguna memilih [uji checkout tanpa RTDN/Scheduler](PLAY_BILLING_TESTING.md). Layanan background dan penautan Cloud Billing ditunda; verifikasi server, acknowledgement, serta pemeriksaan akun tetap digunakan. Jalur ini bukan pengganti setup lifecycle lengkap untuk produksi.

## Paket dan Console

Package tetap `com.emergent.qurandaily.fst79v`. Kredensial Play Developer API **berbeda** dari Firebase `google-services.json`.

| Produk | Base plan | Harga target konsumen Indonesia | Trial offer |
| --- | --- | --- | --- |
| `azam_pro` | `monthly` | Rp15.000/bulan, auto-renew | `trial-monthly-3d` |
| `azam_pro` | `annual` | Rp150.000/tahun, auto-renew | `trial-annual-3d` |

1. Siapkan profil pembayaran dan rekening penerimaan di Play Console.
2. Buat satu subscription `azam_pro`, lalu kedua base plan dengan periode P1M/P1Y. Aktifkan hanya Indonesia untuk penjualan awal.
3. Atur harga target **termasuk pajak yang berlaku**; periksa harga akhir pada Console dan checkout. Aplikasi mengambil harga resmi `ProductDetails`, bukan angka hardcode.
4. Buat trial gratis P3D pada masing-masing offer. Atur kriteria pengguna baru yang sesuai; aplikasi hanya memilih offer jika backend mengizinkan dan Google mengembalikan offer tersebut. Tanpa offer trial, gunakan base plan biasa.
5. Publikasikan informasi langganan dan URL privasi: biaya setelah trial, perpanjangan otomatis, dan pembatalan melalui Google Play. Fitur mendatang tidak boleh diklaim sebagai manfaat berbayar yang sudah tersedia.

Pergantian base plan memakai `WITHOUT_PRORATION`: akses paket baru mengikuti hasil Google, tanpa tagihan tambahan sekarang; tarif baru dikenakan pada penagihan berikutnya. `DEFERRED` tidak digunakan untuk pergantian dalam produk yang sama.

## Secret dan kunci

Untuk persiapan project pembayaran `azam-play-billing` dan backend `https://azam-app-tau.vercel.app`, ikuti [PLAY_BILLING_SETUP.md](PLAY_BILLING_SETUP.md). Verifier Play dan callback RTDN/Scheduler menggunakan project pembayaran yang sama; project Firebase `azamapp-f262c` tidak berubah. Utility `backend/scripts/setup_play_billing.py` menyiapkan kunci secara idempotent, mengimpor JSON service account, dan memeriksa konfigurasi; `check --online` membaca katalog Google Play tanpa transaksi. Script `backend/scripts/setup_play_cloud.sh` dapat dijalankan di Cloud Shell untuk menyiapkan Pub/Sub/Scheduler dengan identitas terpisah. Membuat env lokal belum berarti kredensial telah terpasang di Vercel/EAS atau resource Cloud sudah tersedia.

Konfigurasikan melalui secret deployment, jangan commit ke Git atau memasukkan private key ke EAS/APK:

- `PLAY_SERVICE_ACCOUNT_JSON`: JSON service account khusus dengan scope Android Publisher dan akses minimum di Play Console untuk melihat/mengelola pesanan serta langganan aplikasi ini.
- `PLAY_ACCOUNT_HMAC_KEY`: random secret minimal 32 karakter. Identitas pembayaran tersamarkan terikat ke `user_id`; **jangan mengganti secret tanpa migrasi identitas akun**.
- `PLAY_TOKEN_ENCRYPTION_KEY`: kunci Fernet. Token disimpan terenkripsi; hash token mempunyai index unik. Rotasi memerlukan enkripsi ulang data lama.
- `PRO_OFFLINE_PRIVATE_KEY`: private PEM RSA minimal 2048 bit, PKCS8. Format multiline atau `\n` didukung. Backend menandatangani JWT RS256 berisi akun, package, issuer, `iat`, dan batas expiry resmi.
- `PLAY_BILLING_ENABLED=false` selama persiapan. Aktifkan pada lingkungan pengujian setelah konfigurasi lengkap. Sakelar ini menghentikan checkout baru, **bukan** verifikasi/acknowledgement/RTDN pelanggan lama.

Contoh pembuatan kunci secara lokal (simpan file di direktori `secrets/` yang diabaikan Git):

```powershell
New-Item -ItemType Directory -Force secrets
openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 -out secrets/azam-pro-private.pem
openssl pkey -in secrets/azam-pro-private.pem -pubout -out secrets/azam-pro-public.pem
# Jalankan dengan Python environment backend; salin hasil ke secret manager, bukan Git.
backend/.venv/Scripts/python.exe -c "import secrets; print(secrets.token_urlsafe(48))"
backend/.venv/Scripts/python.exe -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
```

Public PEM pasangan kunci diatur sebagai `EXPO_PUBLIC_PRO_OFFLINE_PUBLIC_KEY` pada environment EAS yang digunakan profile `play` (saat ini `preview`). Ini **public key**, bukan secret. Plugin menambahkan string resource `azam_pro_public_key` dan Expo extra untuk verifikasi web. APK tanpa public key tidak dapat memakai akses Pro offline atau menjadwalkan alarm Pro native. Uji kesesuaian kunci sebelum rollout; rotasi public key membutuhkan APK baru, implementasi saat ini satu kunci aktif.

## RTDN melalui Pub/Sub

1. Aktifkan Google Play Developer API dan Pub/Sub pada Cloud project.
2. Buat topic RTDN. Izinkan publisher resmi `google-play-developer-notifications@system.gserviceaccount.com` sebagai Pub/Sub Publisher pada topic tersebut.
3. Hubungkan topic dari konfigurasi Real-time developer notifications di Play Console.
4. Buat push subscription ke `https://BACKEND/api/billing/google-play/rtdn` dengan **authenticated push** dan service account khusus.
5. Samakan:
   - `PLAY_RTDN_AUDIENCE` dengan audience OIDC push yang dikonfigurasi.
   - `PLAY_RTDN_SERVICE_ACCOUNT_EMAIL` dengan email service account push.
6. Berikan izin penerbitan ID token yang diperlukan pada service agent Pub/Sub. JWT harus mempunyai audience, issuer Google, email tepat, dan `email_verified=true`; webhook tanpa autentikasi ditolak.
7. Kirim test notification dari Console. Duplikat message ID tidak menggandakan transaksi. Pesan langganan selalu mengambil ulang status resmi Google, bukan mempercayai urutan atau tipe event sebagai grant. Kegagalan sementara menjadi HTTP503 agar Pub/Sub retry. Siapkan dead-letter topic dan alert untuk kegagalan permanen.

HTTPX tidak mencatat URL Developer API karena URL itu mengandung token pembelian. Jangan mengaktifkan logging request body atau header Authorization pada endpoint pembayaran, reverse proxy, atau APM.

## Rekonsiliasi tanpa worker persisten

Buat Cloud Scheduler **setiap 15 menit**, HTTP POST ke `/api/billing/reconcile` dengan OIDC service account khusus. Konfigurasikan `PLAY_SCHEDULER_AUDIENCE` dan `PLAY_SCHEDULER_SERVICE_ACCOUNT_EMAIL` sesuai job.

Job memprioritaskan acknowledgement tertunda, kemudian subscription yang lama tidak diverifikasi: aktif/canceled/grace setelah 24 jam; pending/hold/paused setelah 6 jam. Maksimal 20 record per panggilan, concurrency 3, budget proses 45 detik. Unprocessed record tetap disimpan untuk job berikutnya. Set timeout platform backend dan Scheduler paling sedikit 60 detik, serta pantau backlog agar acknowledgement tidak terlambat. Jangan menjalankan worker loop di proses Vercel.

## Kontrak dan akses

- `GET /api/pro/status`: entitlement akun, waktu server, kelayakan trial, flag penjualan, dan bukti offline bila aktif.
- `POST /api/billing/prepare` dengan `{ "plan": "monthly" | "annual" }`: akun non-tamu saja; mengembalikan identitas HMAC, produk, base plan, dan offer yang diizinkan.
- `POST /api/billing/verify` dengan `{ "purchase_token": "..." }`: selalu request jaringan, tidak memakai cache API. Backend menentukan pemilik tetap token, memeriksa produk/base plan/account/state/expiry Google, menangani linked token, kemudian acknowledge secara idempotent.
- Checkout dibatalkan bukan error; `PENDING` belum memberikan Pro. Verifikasi gagal sementara disimpan dalam antrean account-scoped dan dipulihkan dari owned purchases Google Play, tanpa pembayaran ulang.
- `active`, `canceled` belum kedaluwarsa, dan `grace` mengikuti expiry Google. Pending, hold, paused, expired, atau revoked tidak memberikan akses.
- `pro_preview` hanya nilai kompatibilitas turunan. Backend baru tidak memulai trial lewat `PUT /settings`, termasuk ketika sakelar penjualan dimatikan. Trial lama menyelesaikan tiga hari yang telah berjalan; riwayatnya menghilangkan tawaran trial Play tambahan. APK lama perlu diperbarui untuk aktivasi baru.
- Frontend membaca satu entitlement melalui `hasPro()`. Unduhan baru, alarm dzikir, pengingat sunnah, dan mode malam memerlukannya. Surah yang sudah diunduh tetap dapat dibaca.
- Bukti offline terikat akun dan masa berlaku; tanda tangan diperiksa di Android dan web. Perubahan cache tidak memberikan grant. Kemunduran jam yang terdeteksi meminta validasi online; clock guard native memakai elapsed realtime. Ini bukan perlindungan terhadap perangkat root/hooking OS.
- Alarm native tidak dapat melewati expiry terverifikasi, termasuk snooze; audio aktif dihentikan jika entitlement habis. Konfigurasi alarm pengguna tidak dihapus. Logout menghapus cache akses aktif dan konfigurasi native.
- Refund/revocation diketahui perangkat setelah pembaruan online. Tanpa internet tidak ada perpanjangan akses; cache lama tidak menjadi verifikasi baru.
- Web hanya membaca status akun, tanpa checkout. Expo Go/iOS tidak termasuk pembayaran native tahap ini. Android lama tanpa modul baru perlu diperbarui.

## Pengujian dan rollout

Local checks, tanpa transaksi sungguhan:

```powershell
cd backend
.venv/Scripts/python.exe -m pytest tests/test_billing.py
cd ../frontend
node --test scripts/test-pro-billing.test.mjs
npx tsc --noEmit --pretty false
npx expo lint
npx expo config --type public --json
npx expo-modules-autolinking search --platform android --json
```

Native unit tests ada di `ProClockPolicyTest.kt`. Pemeriksaan API lokal menggunakan library Google 9.1.0 resmi dan Android SDK, dengan stand-in bridge Expo: **bukan full Gradle/EAS build atau pengujian perangkat**. APK/AAB harus dibangun ulang.

Build EAS menggunakan Continuous Native Generation: `.easignore` di root repository dan frontend mengecualikan project aplikasi `frontend/android` dan `frontend/ios` hasil prebuild lokal. Jangan mengirim folder tersebut dari Windows karena cache autolinking Gradle berisi jalur absolut perangkat dan dapat membuat build Linux gagal sebelum kompilasi. EAS akan menjalankan prebuild di server, termasuk plugin Billing, Firebase, blocker, dan `versionCode` dari app config. Source native di `frontend/modules/azam-billing/android` dan `frontend/modules/azam-blocker/android` tetap harus masuk arsip; hanya cache/build output modul yang dikecualikan. Backend dikecualikan seluruhnya dari arsip Android karena deployment-nya terpisah; ini juga mencegah EAS membaca cache pytest yang dikunci Windows. Gunakan pola direktori tanpa slash penutup agar direktori tersebut dipangkas saat proses copy EAS, bukan hanya isi di dalamnya.

Untuk memeriksa isi arsip sebelum build, jalankan dari frontend: `npx eas-cli@latest build:inspect --platform android --stage archive --profile play --output ../.cache/eas-archive-inspect`. Gunakan direktori output baru jika direktori tersebut sudah ada. Pastikan source kedua modul tersedia, sedangkan project aplikasi `frontend/android`, `node_modules`, cache autolinking, dan secret lokal tidak ikut terunggah.

Pada sesi implementasi: 52 tes backend (billing dan Firebase auth), 17 tes frontend, dan 6 tes clock guard native lokal lulus; TypeScript, Expo config, dan lint file pembayaran lulus. Pemeriksaan kompilasi API Kotlin terbatas juga lulus. Full Expo lint masih memiliki error komponen lama `StreakNudge`/`ui`, dan full pytest lama masih menghubungi server eksternal dengan error TLS. Jangan menyatakan seluruh suite, full build Android, atau checkout perangkat sudah lulus.

1. Deploy backend kompatibel terlebih dahulu dengan penjualan mati. Tidak perlu migrasi destruktif; startup membuat index baru. Pastikan Mongo mengizinkan pembuatan index.
2. Lengkapi produk/kunci dan license tester. Untuk uji checkout awal, RTDN/Scheduler dapat ditunda sesuai [PLAY_BILLING_TESTING.md](PLAY_BILLING_TESTING.md); keduanya wajib diselesaikan sebelum penjualan publik. Sakelar billing bukan pembatas license tester: aktifkan hanya pada lingkungan/distribusi pengujian yang terkontrol.
3. Tambahkan akun **license testers** di Play Console. Anggota internal track saja tidak otomatis menerima pembelian gratis.
4. Bangun AAB baru: `npx eas-cli build --platform android --profile play`. Kode saat ini versionCode 3; pastikan selalu lebih tinggi dari versi yang telah diunggah.
5. Instal dari internal track menggunakan akun tester yang benar, bukan Expo Go. Pastikan checkout bertanda transaksi uji sebelum melanjutkan.
6. Uji bulanan/tahunan, trial eligible/ineligible, pembatalan checkout, pending/gagal/berhasil, app process mati setelah checkout, restore lintas perangkat, token akun lain, pergantian base plan, renewal/cancel/grace/hold/paused/expiry/revoke.
7. Uji RTDN duplikat/out-of-order/503/retry, ack retry, jam dimundurkan, offline sampai expired, alarm berhenti, logout dan pergantian akun.
8. Aktifkan penjualan publik secara bertahap hanya setelah seluruh pengujian perangkat dan konfigurasi layanan selesai. Pantau kegagalan verifikasi, ack backlog, webhook dan entitlement tanpa merekam token.

## Referensi resmi

- [Integrasi Google Play Billing](https://developer.android.com/google/play/billing/integrate)
- [Release notes Billing Library](https://developer.android.com/google/play/billing/release-notes)
- [Keamanan pembelian](https://developer.android.com/google/play/billing/security)
- [Siklus hidup subscriptions](https://developer.android.com/google/play/billing/lifecycle/subscriptions)
- [Pergantian subscriptions](https://developer.android.com/google/play/billing/subscriptions)
- [Subscriptions v2 API](https://developers.google.com/android-publisher/api-ref/rest/v3/purchases.subscriptionsv2)
- [Authenticated Pub/Sub push](https://docs.cloud.google.com/pubsub/docs/authenticate-push-subscriptions)
- [Pengujian Billing](https://developer.android.com/google/play/billing/test)
