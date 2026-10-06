# Menyiapkan koneksi pembayaran Google Play

Panduan operasional untuk [PLAY_BILLING.md](PLAY_BILLING.md). Kode backend sudah tersedia; service account dan izin Google Play harus dibuat pada akun pemilik project.

## Jalur percobaan yang dipilih

Pengguna memilih **pengujian checkout tanpa RTDN/Pub/Sub dan Cloud Scheduler** terlebih dahulu. Ikuti [PLAY_BILLING_TESTING.md](PLAY_BILLING_TESTING.md) untuk license tester, validasi checkout, aktivasi Vercel manual, dan batasan pengujian. Jangan menjalankan script setup Cloud atau menautkan akun penagihan untuk tahap ini. Bagian layanan background di bawah tetap menjadi panduan full sebelum penjualan publik, bukan syarat percobaan checkout sekarang.

## Status penyiapan terkini

- Akses baca katalog Google Play berhasil. Produk `azam_pro`, base plan `monthly`/`annual`, dan kedua offer trial sudah aktif untuk Indonesia; periode paket P1M/P1Y dan trial gratis P3D telah diverifikasi melalui API.
- Harga Indonesia yang dibaca dari katalog: bulanan IDR 15000 dan tahunan IDR 150000. Harga resmi yang ditampilkan checkout tetap mengikuti Google Play.
- Public key `EXPO_PUBLIC_PRO_OFFLINE_PUBLIC_KEY` sudah dipasang sebagai **plaintext/string**, scope **project**, pada EAS environment **preview**, project `@alfdhiws-team/frontend` (`319c103f-410c-485c-aae8-4e78612fd974`). Nilai dibaca kembali dan cocok dengan pasangan kunci backend lokal. Nilai satu baris dengan literal `\n` diproses `app.config.ts` menjadi PEM multiline; pemeriksaan Expo public config berhasil.
- Profile `play`, `preview`, dan `sideload` menggunakan environment EAS yang sama. Pemasangan public key berlaku untuk **build berikutnya**, bukan APK/AAB yang sudah dibuat. Tidak ada build baru yang dijalankan pada tahap ini.
- **Vercel dikelola manual oleh pengguna.** Pengguna sudah melakukan redeploy; health check dan penolakan callback anonim berhasil diperiksa. Konfigurasi callback lokal kini memakai project `azam-play-billing`; penyamaan dua email callback Vercel diperlukan nanti saat setup full, bukan syarat checkout awal. Tidak ada perubahan remote yang dilakukan otomatis. Pertahankan kunci yang sudah disiapkan.
- RTDN/Pub/Sub dan Cloud Scheduler **ditunda dan belum diuji**. Percobaan script Cloud Shell berhenti saat aktivasi Scheduler karena project belum terhubung ke Cloud Billing; tidak ada resource yang dihapus dan tidak diasumsikan seluruh resource sudah tersedia. Tidak perlu melanjutkan langkah 2/6 untuk jalur checkout awal.
- `PLAY_BILLING_ENABLED` lokal tetap `false`; sakelar Vercel tidak diubah otomatis. Pemeriksaan `check --checkout-only --online` berhasil membaca kedua paket/trial. Sebanyak 71 tes backend dan 17 tes frontend lulus, termasuk checkout/acknowledgement tanpa konfigurasi callback serta retry melalui verifikasi ulang. Tes menggunakan mock, bukan pembelian perangkat. Delivery RTDN dan autentikasi Scheduler ditunda untuk setup full.

## Konfigurasi Azam

| Komponen | Nilai |
| --- | --- |
| Google Cloud project verifikasi Play | `azam-play-billing` |
| Google Cloud project callback RTDN/Scheduler | `azam-play-billing` |
| Backend | `https://azam-app-tau.vercel.app` |
| Android package | `com.emergent.qurandaily.fst79v` |
| Produk | `azam_pro` |
| Service account verifikasi Play | `azam-play-billing@azam-play-billing.iam.gserviceaccount.com` |
| Service account push RTDN | `azam-play-push@azam-play-billing.iam.gserviceaccount.com` |
| Service account Scheduler | `azam-play-scheduler@azam-play-billing.iam.gserviceaccount.com` |
| Topic RTDN | `projects/azam-play-billing/topics/azam-play-rtdn` |
| Callback RTDN | `https://azam-app-tau.vercel.app/api/billing/google-play/rtdn` |
| Callback Scheduler | `https://azam-app-tau.vercel.app/api/billing/reconcile` |

Konfigurasi callback lokal menyimpan identitas yang akan dibuat. Itu belum membuktikan bahwa service account/resource Google Cloud sudah ada.

JSON yang diunduh pengguna berasal dari project khusus `azam-play-billing`. Verifikasi Play, RTDN, dan Scheduler sekarang menggunakan project ini karena akun penyiapan hanya melihat project tersebut dan mendapat penolakan izin pada `azamapp-f262c`. Firebase tetap memakai `azamapp-f262c` tanpa perubahan. Google mengizinkan RTDN memakai project yang sama dengan Play Developer API; tidak diperlukan migrasi Firebase untuk penyiapan pembayaran ini.

Aktifkan Developer API pada **project pemilik JSON**, dan undang **email yang benar-benar ada di JSON** ke Play Console. Argumen `--project-id` pada utility lokal memilih project callback, bukan mengganti identitas verifier pada JSON. Utility mempertahankan email callback yang sudah tersimpan saat dijalankan ulang; migrasi lokal kedua email sudah dilakukan secara eksplisit tanpa mengganti kunci atau audience. Perubahan lokal belum memperbarui Vercel/resource Cloud.

## 1. Persiapan lokal

Dari root project, jalankan:

```powershell
& .\backend\.venv\Scripts\python.exe .\backend\scripts\setup_play_billing.py prepare --project-id azam-play-billing --backend-url https://azam-app-tau.vercel.app
& .\backend\.venv\Scripts\python.exe .\backend\scripts\setup_play_billing.py check --checkout-only
```

Script menghasilkan kunci HMAC, Fernet untuk enkripsi token, serta pasangan RSA 2048-bit untuk bukti akses Pro offline. Kunci yang sudah ada dipertahankan pada eksekusi ulang. Konfigurasi lain seperti MongoDB/Firebase tetap dipertahankan. Kunci frontend yang tidak cocok menyebabkan proses berhenti sebelum env backend diubah. PEM disimpan sebagai nilai multiline agar parser Python dan Expo/Node menghasilkan kunci yang sama; JSON service account disimpan compact tanpa quote pembungkus agar escape private key tidak berubah saat import deployment.

Output lokal:

- `backend/.env`: variabel pembayaran ditambahkan.
- `frontend/.env`: public key pasangan backend ditambahkan.
- `secrets/play-billing/backend-billing.env`: variabel khusus backend untuk deployment.
- `secrets/play-billing/azam-pro-private.pem`: private key, hanya backend.
- `secrets/play-billing/azam-pro-public.pem`: public key untuk EAS/web.
- `secrets/play-billing/eas-public.env`: public key dalam format env.

Semua output di atas diabaikan Git; folder secrets dan env lokal dikecualikan dari arsip EAS. Script tidak mencetak isi secret. `PLAY_BILLING_ENABLED` tetap `false` ketika pertama disiapkan. Pemeriksaan mengembalikan exit code 2 jika service account belum tersedia; kondisi itu diharapkan sebelum langkah 3.

## 2. Buat resource Google Cloud (ditunda untuk percobaan awal)

Buka [Google Play Android Developer API](https://console.cloud.google.com/apis/library/androidpublisher.googleapis.com?project=azam-play-billing) pada project **`azam-play-billing`**, lalu klik **Enable/Aktifkan** jika belum aktif. Pada project yang sama, aktifkan [Pub/Sub API](https://console.cloud.google.com/apis/library/pubsub.googleapis.com?project=azam-play-billing) dan [Cloud Scheduler API](https://console.cloud.google.com/apis/library/cloudscheduler.googleapis.com?project=azam-play-billing). Pub/Sub/Scheduler memerlukan konfigurasi billing Google Cloud sesuai ketentuan layanannya dan dapat menimbulkan biaya.

Melihat project belum membuktikan izin mengaktifkan API. Jika masih mendapat `Permission denied`, periksa akun Cloud Shell yang aktif dan minta administrator project memberikan izin yang diperlukan. Aktivasi API memerlukan `roles/serviceusage.serviceUsageAdmin`; pembuatan resource dan pengaturan IAM juga memerlukan izin masing-masing. Jangan memberikan Owner/Editor ke service account verifikasi pembayaran hanya untuk mengatasi izin akun pengguna.

Untuk menyiapkan resource secara konsisten, buka Cloud Shell, upload `backend/scripts/setup_play_cloud.sh`, kemudian jalankan:

```bash
bash setup_play_cloud.sh azam-play-billing https://azam-app-tau.vercel.app asia-southeast2 azam-play-billing
```

Script menggunakan verifier pada project argumen keempat dan membuat dua akun callback, topic dan push subscription RTDN terautentikasi, serta Scheduler setiap 15 menit dengan OIDC pada project argumen pertama. Kedua argumen project sekarang bernilai `azam-play-billing`; akses konfigurasi ke Firebase `azamapp-f262c` tidak diperlukan. Verifier yang sudah ada digunakan ulang. Region Scheduler: `asia-southeast2`. Identitas Pub/Sub hanya diberi Token Creator pada service account push; akun API tidak diberi role Owner/Editor project. Tidak ada JSON private key yang dibuat oleh script. Pengguna yang menjalankan script harus memiliki akses konfigurasi pada project `azam-play-billing`.

Google Play publisher resmi mendapat role Pub/Sub Publisher pada topic. Push memakai audience URL callback RTDN dan service account `azam-play-push`. Scheduler memakai audience URL reconcile dan `azam-play-scheduler`. Payload RTDN harus tetap dibungkus sebagai `message.data`, jangan aktifkan payload unwrapping. Resource dengan nama yang sama digunakan ulang; skrip ini memang mengubah konfigurasi push dan Scheduler Azam yang sudah ada agar cocok dengan endpoint pada argumen.

Saat deployment backend belum menerima env baru, panggilan otomatis dapat mengembalikan 503. Selesaikan deployment pada langkah 5, lalu kirim test notification.

## 3. Buat JSON service account verifikasi

1. Buka [IAM → Service Accounts](https://console.cloud.google.com/iam-admin/serviceaccounts?project=azam-play-billing).
2. Jika tidak memakai script Cloud Shell, buat service account dengan ID **`azam-play-billing`**. Nama tampilan boleh **Azam Play Billing**. Tidak perlu memberi role project Owner/Editor.
3. Buka service account tersebut → **Keys/Kunci** → **Add key/Tambahkan kunci** → **Create new key/Buat kunci baru**.
4. Pilih **JSON**, lalu download.
5. Simpan di folder `D:\Project\Kerjaan\AzamApp\secrets\play-billing`. File yang saat ini diimpor adalah `azam-play-billing-77469e83c816.json`; tidak perlu mengganti nama file hasil download.

Gunakan service account khusus ini, bukan file Firebase `google-services.json` atau akun Firebase Admin. Akun push dan Scheduler tidak perlu private key JSON karena menggunakan token OIDC dari Google.

Di Play Console tingkat akun developer, buka **Pengguna dan izin** → **Undang pengguna baru**, lalu masukkan `azam-play-billing@azam-play-billing.iam.gserviceaccount.com`. Batasi akses aplikasi ke Azam. Berikan izin melihat data keuangan/pesanan/tanggapan survei pembatalan dan mengelola pesanan/langganan. Simpan/undang pengguna tersebut. Developer API tidak lagi mengharuskan penautan lama akun developer dengan project Cloud.

## 4. Import kredensial dan periksa akses

```powershell
& .\backend\.venv\Scripts\python.exe .\backend\scripts\setup_play_billing.py prepare --project-id azam-play-billing --backend-url https://azam-app-tau.vercel.app --service-account .\secrets\play-billing\azam-play-billing-77469e83c816.json
& .\backend\.venv\Scripts\python.exe .\backend\scripts\setup_play_billing.py check --checkout-only --online
```

`check` memvalidasi bentuk kredensial, kunci, kesesuaian public/private key, callback URL, dan identitas pengirim tanpa mencetak nilainya. `--online` menggunakan request jaringan nyata untuk membaca produk `azam_pro`, kedua paket aktif, ketersediaan Indonesia, periode P1M/P1Y, serta trial P3D aktif. Tidak membuat pembelian, mengubah produk, atau melakukan acknowledgement. Berhasil membaca katalog belum membuktikan seluruh izin verifikasi/acknowledgement pembelian; tetap uji transaksi license tester.

`--checkout-only` membuat callback RTDN/Scheduler tidak menjadi prasyarat pemeriksaan. Gunakan `required_config_ready` untuk lingkup terpilih dan `checkout_config_ready` untuk kredensial inti. Pemeriksaan full tanpa flag tetap membutuhkan bentuk callback yang valid. `background_callback_config_ready` hanya memeriksa env, tidak membuktikan resource/delivery tersedia. Flag ini tidak mengubah env, mengaktifkan checkout, atau membuat pembelian menjadi gratis.

## 5. Deployment Vercel dan public key EAS

Deployment Vercel pada tahap ini dilakukan **manual oleh pengguna**:

Tabel berikut adalah konfigurasi **full**. Untuk percobaan checkout saja, gunakan lima variabel inti dan ketentuan aktivasi pada [panduan percobaan](PLAY_BILLING_TESTING.md); callback dapat ditunda tanpa menurunkan keamanan verifikasi transaksi.

1. Buka project backend Azam di Vercel, lalu **Settings → Environment Variables**. Pilih environment **Production** yang melayani `https://azam-app-tau.vercel.app`; jangan hanya memasang variabel pada Preview.
2. Import `secrets/play-billing/backend-billing.env`. File ini berisi sembilan variabel khusus pembayaran, bukan seluruh konfigurasi MongoDB/Firebase. Jangan mengunggahnya ke EAS, Play Console, Git, atau chat.
3. Pastikan variabel berikut terpasang. Pertahankan `PLAY_BILLING_ENABLED=false` sampai pengujian siap; gunakan opsi Sensitive untuk JSON service account, HMAC, Fernet, dan private key.

   | Variabel | Sumber nilai / perlakuan |
   | --- | --- |
   | `PLAY_BILLING_ENABLED` | `false` selama penyiapan |
   | `PLAY_SERVICE_ACCOUNT_JSON` | JSON compact dari export lokal, hanya backend |
   | `PLAY_ACCOUNT_HMAC_KEY` | Kunci HMAC yang sudah dihasilkan, jangan dirotasi |
   | `PLAY_TOKEN_ENCRYPTION_KEY` | Kunci Fernet yang sudah dihasilkan, jangan dirotasi |
   | `PRO_OFFLINE_PRIVATE_KEY` | Private PEM pasangan public key EAS, hanya backend |
   | `PLAY_RTDN_AUDIENCE` | `https://azam-app-tau.vercel.app/api/billing/google-play/rtdn` |
   | `PLAY_RTDN_SERVICE_ACCOUNT_EMAIL` | `azam-play-push@azam-play-billing.iam.gserviceaccount.com` |
   | `PLAY_SCHEDULER_AUDIENCE` | `https://azam-app-tau.vercel.app/api/billing/reconcile` |
   | `PLAY_SCHEDULER_SERVICE_ACCOUNT_EMAIL` | `azam-play-scheduler@azam-play-billing.iam.gserviceaccount.com` |

4. Simpan, lalu **redeploy backend** agar deployment aktif membaca environment baru. Jangan menghapus variabel MongoDB/Firebase atau foto profil yang sudah ada.

Jika sudah mengimpor konfigurasi lama dengan callback pada `azamapp-f262c`, cukup ubah **dua** variabel email callback di tabel menjadi alamat pada `azam-play-billing`, lalu redeploy. Audience/URL, JSON verifier, HMAC, Fernet, private key backend, dan public key EAS tetap sama. Tidak perlu membuat kredensial baru atau build ulang hanya karena perpindahan project callback.

Jika memasukkan satu per satu, gunakan nilai hasil parse env tanpa quote pembungkus. Jangan menyalin hanya baris pertama private PEM: salin seluruh blok PEM tanpa tanda kutip pembungkus, atau gunakan representasi literal `\n` yang didukung backend. Jangan mengubah escape `\n` di dalam JSON compact service account. Private key yang berbeda dari public key EAS membuat bukti Pro offline gagal diverifikasi.

Public key EAS **sudah dipasang dan diverifikasi** pada environment `preview` yang dipakai profile `play`. Tidak perlu memasangnya ulang. Private key, Fernet, HMAC, serta JSON service account tidak masuk EAS/APK. Frontend `.env` lokal tidak otomatis dikirim ke EAS karena diabaikan saat build. Setelah backend/Cloud siap, buat AAB baru agar resource kunci ikut dikompilasi; pemasangan environment tidak memperbarui binary lama.

## 6. Hubungkan RTDN dan uji sebelum penjualan publik (ditunda)

Di pengaturan Real-time developer notifications untuk aplikasi Azam di Play Console, isi topic:

```text
projects/azam-play-billing/topics/azam-play-rtdn
```

Setelah backend env baru terdeploy, kirim **test notification** dari Play Console. Pastikan delivery Pub/Sub berhasil dan backend merespons sukses. Jalankan Scheduler secara manual satu kali untuk memastikan OIDC diterima. Endpoint tersebut sengaja menolak request tanpa token Google yang valid; HTTP 401 dari request anonim bukan kegagalan koneksi.

Saat konfigurasi, kunci APK, dan license tester siap, set `PLAY_BILLING_ENABLED=true` pada environment backend untuk pengujian dan redeploy. Pastikan checkout memakai akun license tester dan metode pembayaran uji. RTDN memproses perubahan langganan; Scheduler menyelesaikan retry acknowledgement/rekonsiliasi. Sebelum rilis publik, tambahkan pemantauan kegagalan dan dead-letter topic untuk RTDN sesuai panduan utama.

## Referensi resmi

Hasil persiapan awal: 57 pengujian pada `test_billing_setup.py` dan `test_billing.py` lulus; public key hasil `expo config --type public --json` cocok dengan key backend. Health check Vercel merespons sukses dan schema publik mencantumkan kelima endpoint Pro/billing.

Pada uji awal setelah JSON `azam-play-billing-77469e83c816.json` diimpor, semua pemeriksaan konfigurasi lokal lulus tetapi jaringan mendapat HTTP 403 **`SERVICE_DISABLED`** pada project verifier `azam-play-billing` (nomor project `239180459350`). Setelah pengguna mengaktifkan API dan memperbarui izin Play Console, akses katalog berhasil. Trial tahunan yang semula P3M juga sudah diperbaiki menjadi P3D dan pemeriksaan kedua paket lulus. Status deployment terkini tercatat di bagian awal panduan; pembelian/acknowledgement belum diuji.

Pemeriksaan tambahan setelah import: 59 pengujian backend lulus, termasuk pemisahan project verifier/callback serta diagnosis error API tanpa mencetak isi respons sensitif. Sintaks script Cloud Shell juga valid. Pemeriksaan bukan transaksi pembelian dan belum membuktikan izin acknowledgement.

- [Service account dan izin Google Play Developer API](https://developers.google.com/android-publisher/getting_started)
- [RTDN dan publisher Google Play](https://developer.android.com/google/play/billing/getting-ready)
- [Izin aktivasi API Google Cloud](https://docs.cloud.google.com/service-usage/docs/enable-disable)
- [Autentikasi push Pub/Sub](https://docs.cloud.google.com/pubsub/docs/authenticate-push-subscriptions)
- [OIDC Cloud Scheduler](https://docs.cloud.google.com/scheduler/docs/http-target-auth)
- [Baca katalog subscription](https://developers.google.com/android-publisher/api-ref/rest/v3/monetization.subscriptions/get)
- [Environment Variables Vercel](https://vercel.com/docs/environment-variables)
- [Environment Variables EAS](https://docs.expo.dev/eas/environment-variables/)
