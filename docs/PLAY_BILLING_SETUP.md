# Menyiapkan koneksi pembayaran Google Play

Panduan operasional untuk [PLAY_BILLING.md](PLAY_BILLING.md). Kode backend sudah tersedia; service account dan izin Google Play harus dibuat pada akun pemilik project.

## Konfigurasi Azam

| Komponen | Nilai |
| --- | --- |
| Google Cloud project verifikasi Play | `azam-play-billing` |
| Google Cloud project callback RTDN/Scheduler | `azamapp-f262c` |
| Backend | `https://azam-app-tau.vercel.app` |
| Android package | `com.emergent.qurandaily.fst79v` |
| Produk | `azam_pro` |
| Service account verifikasi Play | `azam-play-billing@azam-play-billing.iam.gserviceaccount.com` |
| Service account push RTDN | `azam-play-push@azamapp-f262c.iam.gserviceaccount.com` |
| Service account Scheduler | `azam-play-scheduler@azamapp-f262c.iam.gserviceaccount.com` |
| Topic RTDN | `projects/azamapp-f262c/topics/azam-play-rtdn` |
| Callback RTDN | `https://azam-app-tau.vercel.app/api/billing/google-play/rtdn` |
| Callback Scheduler | `https://azam-app-tau.vercel.app/api/billing/reconcile` |

Konfigurasi callback lokal menyimpan identitas yang akan dibuat. Itu belum membuktikan bahwa service account/resource Google Cloud sudah ada.

JSON yang diunduh pengguna berasal dari project khusus `azam-play-billing`. Project ini berbeda dari Firebase/callback `azamapp-f262c`; keduanya dapat digunakan pada perannya masing-masing. Aktifkan Developer API pada **project pemilik JSON**, dan undang **email yang benar-benar ada di JSON** ke Play Console. Argumen `--project-id` pada utility lokal tetap memilih project callback, bukan mengganti identitas verifier pada JSON.

## 1. Persiapan lokal

Dari root project, jalankan:

```powershell
& .\backend\.venv\Scripts\python.exe .\backend\scripts\setup_play_billing.py prepare --project-id azamapp-f262c --backend-url https://azam-app-tau.vercel.app
& .\backend\.venv\Scripts\python.exe .\backend\scripts\setup_play_billing.py check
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

## 2. Buat resource Google Cloud

Buka [Google Play Android Developer API](https://console.cloud.google.com/apis/library/androidpublisher.googleapis.com?project=azam-play-billing) pada project **`azam-play-billing`**, lalu klik **Enable/Aktifkan**. Untuk callback, aktifkan Pub/Sub API dan Cloud Scheduler API pada project **`azamapp-f262c`**. Pub/Sub/Scheduler memerlukan konfigurasi billing Google Cloud sesuai ketentuan layanannya.

Untuk menyiapkan resource secara konsisten, buka Cloud Shell, upload `backend/scripts/setup_play_cloud.sh`, kemudian jalankan:

```bash
bash setup_play_cloud.sh azamapp-f262c https://azam-app-tau.vercel.app asia-southeast2 azam-play-billing
```

Script menggunakan verifier pada project argumen keempat dan membuat dua akun callback, topic dan push subscription RTDN terautentikasi, serta Scheduler setiap 15 menit dengan OIDC pada project argumen pertama. Verifier yang sudah ada digunakan ulang. Region Scheduler: `asia-southeast2`. Identitas Pub/Sub hanya diberi Token Creator pada service account push; akun API tidak diberi role Owner/Editor project. Tidak ada JSON private key yang dibuat oleh script. Pengguna yang menjalankan script harus memiliki akses konfigurasi pada kedua project tersebut.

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
& .\backend\.venv\Scripts\python.exe .\backend\scripts\setup_play_billing.py prepare --project-id azamapp-f262c --backend-url https://azam-app-tau.vercel.app --service-account .\secrets\play-billing\azam-play-billing-77469e83c816.json
& .\backend\.venv\Scripts\python.exe .\backend\scripts\setup_play_billing.py check --online
```

`check` memvalidasi bentuk kredensial, kunci, kesesuaian public/private key, callback URL, dan identitas pengirim tanpa mencetak nilainya. `--online` menggunakan request jaringan nyata untuk membaca produk `azam_pro`, kedua paket aktif, ketersediaan Indonesia, periode P1M/P1Y, serta trial P3D aktif. Tidak membuat pembelian, mengubah produk, atau melakukan acknowledgement. Berhasil membaca katalog belum membuktikan seluruh izin verifikasi/acknowledgement pembelian; tetap uji transaksi license tester.

## 5. Deployment Vercel dan public key EAS

Di project backend Vercel, import `secrets/play-billing/backend-billing.env` ke Environment Variables untuk environment yang melayani `https://azam-app-tau.vercel.app`. Jika memasukkan satu per satu, gunakan nilai hasil parse env tanpa quote pembungkus. PEM dengan literal `\n` didukung backend. Pertahankan variabel MongoDB/Firebase yang telah ada, lalu redeploy backend agar env baru digunakan.

Masukkan hanya isi `secrets/play-billing/azam-pro-public.pem` sebagai `EXPO_PUBLIC_PRO_OFFLINE_PUBLIC_KEY` pada EAS environment **preview** yang dipakai profile `play`. Private key, Fernet, HMAC, serta JSON service account tidak masuk EAS/APK. Frontend `.env` lokal tidak otomatis dikirim ke EAS karena diabaikan saat build.

## 6. Hubungkan RTDN dan uji sebelum membuka checkout

Di pengaturan Real-time developer notifications untuk aplikasi Azam di Play Console, isi topic:

```text
projects/azamapp-f262c/topics/azam-play-rtdn
```

Setelah backend env baru terdeploy, kirim **test notification** dari Play Console. Pastikan delivery Pub/Sub berhasil dan backend merespons sukses. Jalankan Scheduler secara manual satu kali untuk memastikan OIDC diterima. Endpoint tersebut sengaja menolak request tanpa token Google yang valid; HTTP 401 dari request anonim bukan kegagalan koneksi.

Saat konfigurasi, kunci APK, dan license tester siap, set `PLAY_BILLING_ENABLED=true` pada environment backend untuk pengujian dan redeploy. Pastikan checkout memakai akun license tester dan metode pembayaran uji. RTDN memproses perubahan langganan; Scheduler menyelesaikan retry acknowledgement/rekonsiliasi. Sebelum rilis publik, tambahkan pemantauan kegagalan dan dead-letter topic untuk RTDN sesuai panduan utama.

## Referensi resmi

Hasil persiapan awal: 57 pengujian pada `test_billing_setup.py` dan `test_billing.py` lulus; public key hasil `expo config --type public --json` cocok dengan key backend. Health check Vercel merespons sukses dan schema publik mencantumkan kelima endpoint Pro/billing.

Setelah JSON `azam-play-billing-77469e83c816.json` diimpor, semua pemeriksaan konfigurasi lokal lulus. Uji jaringan sungguhan mendapat HTTP 403 dengan alasan resmi **`SERVICE_DISABLED`**: Developer API belum aktif pada project verifier `azam-play-billing` (nomor project `239180459350`). Ini tidak membuktikan izin Play Console sudah diberikan; periksa lagi setelah API diaktifkan. Pembuatan resource Cloud, pemasangan env Vercel/EAS, serta transaksi Google Play belum dilakukan. Checkout tetap dinonaktifkan.

Pemeriksaan tambahan setelah import: 59 pengujian backend lulus, termasuk pemisahan project verifier/callback serta diagnosis error API tanpa mencetak isi respons sensitif. Sintaks script Cloud Shell juga valid. Pemeriksaan bukan transaksi pembelian dan belum membuktikan izin acknowledgement.

- [Service account dan izin Google Play Developer API](https://developers.google.com/android-publisher/getting_started)
- [RTDN dan publisher Google Play](https://developer.android.com/google/play/billing/getting-ready)
- [Autentikasi push Pub/Sub](https://docs.cloud.google.com/pubsub/docs/authenticate-push-subscriptions)
- [OIDC Cloud Scheduler](https://docs.cloud.google.com/scheduler/docs/http-target-auth)
- [Baca katalog subscription](https://developers.google.com/android-publisher/api-ref/rest/v3/monetization.subscriptions/get)
