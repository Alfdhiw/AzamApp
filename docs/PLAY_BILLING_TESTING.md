# Uji pembayaran Azam tanpa RTDN dan Cloud Scheduler

Jalur yang dipilih untuk percobaan awal: checkout resmi Google Play, verifikasi transaksi backend, acknowledgement, dan pemulihan pembelian. RTDN/Pub/Sub dan Cloud Scheduler ditunda. Tidak perlu menautkan akun penagihan Google Cloud untuk menjalankan jalur pengujian checkout ini.

Ini **bukan pembayaran simulasi yang memberikan Pro tanpa verifikasi**. Backend tetap membaca `purchases.subscriptionsv2.get`, memeriksa kepemilikan token/produk/paket/masa berlaku, dan melakukan acknowledgement. Transaksi Google Play gratis hanya jika akun merupakan **license tester** dan memilih metode pembayaran uji. Biaya backend/layanan yang sudah digunakan tetap mengikuti paket masing-masing.

## 1. Jangan jalankan setup Cloud dahulu

- Tidak perlu menjalankan `backend/scripts/setup_play_cloud.sh` sekarang; script tersebut menyiapkan layanan background yang ditunda.
- Jangan aktifkan Cloud Scheduler/Pub/Sub atau menautkan akun penagihan untuk percobaan ini.
- Belum perlu mengisi topic RTDN di Play Console. Jika topic sudah terisi tetapi resource belum tersedia, catat sebagai konfigurasi yang belum siap; jangan menganggap delivery RTDN bekerja.
- Jangan menghapus resource atau variabel callback yang sudah ada. Konfigurasi full tetap dapat dilanjutkan melalui [PLAY_BILLING_SETUP.md](PLAY_BILLING_SETUP.md).
- Firebase, package aplikasi, service account Play, kunci HMAC/Fernet/RSA, dan public key EAS tidak berubah.

## 2. Periksa prasyarat checkout

Dari root project:

```powershell
& .\backend\.venv\Scripts\python.exe .\backend\scripts\setup_play_billing.py check --checkout-only
& .\backend\.venv\Scripts\python.exe .\backend\scripts\setup_play_billing.py check --checkout-only --online
```

Arti hasil:

| Field | Arti |
| --- | --- |
| `validation_scope: checkout_only` | Callback RTDN/Scheduler tidak menjadi syarat untuk pemeriksaan ini |
| `checkout_config_ready: true` | Kredensial inti dan pasangan kunci lokal valid |
| `required_config_ready: true` | Seluruh prasyarat untuk lingkup yang dipilih valid |
| `products_ready: true` | Hanya muncul pada pemeriksaan online; katalog paket/trial cocok |
| `checkout_enabled` | Nilai sakelar backend lokal, bukan nilai deployment Vercel |
| `background_callback_config_ready` | Hanya validasi bentuk email/URL; bukan bukti resource Cloud atau delivery tersedia |

`--checkout-only` hanya mengubah lingkup pemeriksaan: tidak mengaktifkan penjualan, membuat transaksi gratis, menulis env, atau mengurangi validasi transaksi. Tanpa flag tersebut, pemeriksaan full tetap memerlukan konfigurasi callback. Membaca katalog belum membuktikan izin verifikasi/acknowledgement; transaksi license tester tetap diperlukan.

## 3. Vercel tetap dikonfigurasi manual

Pastikan backend yang dipakai APK memiliki lima variabel inti berikut dari export lokal yang sudah disiapkan:

- `PLAY_SERVICE_ACCOUNT_JSON`
- `PLAY_ACCOUNT_HMAC_KEY`
- `PLAY_TOKEN_ENCRYPTION_KEY`
- `PRO_OFFLINE_PRIVATE_KEY`
- `PLAY_BILLING_ENABLED`

Pertahankan secret yang sudah ada; jangan membuat kunci baru. `PLAY_RTDN_*` dan `PLAY_SCHEDULER_*` boleh tetap tersimpan untuk konfigurasi full nanti, tetapi tidak diperlukan oleh `/billing/prepare` atau `/billing/verify`. Jangan membuka endpoint callback tanpa autentikasi sebagai jalan pintas.

`PLAY_BILLING_ENABLED=false` selama persiapan. Setelah akun license tester dan binary internal track siap, pengguna dapat mengubahnya menjadi `true` pada environment backend yang dipakai APK, kemudian redeploy.

**Penting:** sakelar ini membuka checkout untuk semua akun non-tamu pada backend tersebut, bukan hanya license tester. Tidak ada flag backend yang otomatis mengubah transaksi menjadi gratis. Batasi distribusi binary pada internal track yang terkontrol dan pastikan setiap peserta juga masuk daftar license tester. Jika backend yang sama sudah melayani publik, jangan aktifkan checkout tanpa pembatasan/separasi lingkungan yang disepakati lebih dahulu. Setelah percobaan selesai, kembalikan ke `false` dan redeploy bila checkout ingin ditutup; verifikasi transaksi yang sudah ada tetap berjalan.

## 4. Daftarkan license tester dan instal binary

1. Di Play Console tingkat akun developer, buka **Pengaturan / Settings → Pengujian lisensi / License testing** dan tambahkan email Google yang akan dipakai membeli.
2. Tambahkan email yang sama sebagai penguji internal aplikasi Azam, terima undangan/opt-in, lalu instal dari Google Play internal track.
3. Pastikan versi tersebut sudah mengandung modul `azam-billing`, package `com.emergent.qurandaily.fst79v`, dan public key offline pasangan backend. Expo Go/web tidak menjalankan checkout Android.
4. Bila versi pada track belum mengandung perubahan tersebut, buat AAB baru dengan profile `play` dan `versionCode` lebih tinggi, lalu upload ke internal track. Jika binary sudah sesuai, tidak perlu build ulang hanya untuk menunda RTDN/Scheduler.
5. Masuk ke akun Azam non-tamu. Akun Google Play yang melakukan pembelian harus merupakan license tester; Google memilih akun yang menginstal aplikasi jika perangkat memiliki beberapa akun.

Menjadi penguji internal **tidak otomatis** menjadikan pengguna license tester. Ikuti [panduan resmi pengujian Google](https://developer.android.com/google/play/billing/test).

## 5. Percobaan transaksi

1. Buka halaman Pro, pilih bulanan atau tahunan, lalu buka checkout.
2. Pastikan dialog menyebut pembelian uji dan menyediakan **Test card, always approves** (atau metode uji lain). Jika yang tersedia hanya metode pembayaran sungguhan, **batalkan**, jangan lanjut membayar.
3. Pilih metode uji, selesaikan checkout, dan pastikan Pro hanya aktif setelah backend mengonfirmasi transaksi. Di Play Console, periksa pesanan uji serta acknowledgement; jangan hanya menilai perubahan UI.
4. Tutup lalu buka Azam, atau tekan **Pulihkan pembelian**, untuk meminta verifikasi ulang tanpa membeli lagi. Request ini membaca Google Play dan backend; `/pro/status` sendiri membaca ringkasan database, bukan selalu mengambil ulang status dari Google.
5. Ulangi untuk pembayaran ditolak, pembatalan checkout, pending, serta paket lainnya. Pending atau checkout dibatalkan tidak boleh memberikan Pro.
6. Uji logout/login dan pemulihan pada perangkat lain dengan akun Azam yang sama. Token akun lain tetap ditolak.

Jika verifikasi sementara gagal, gunakan Pulihkan pembelian; jangan membeli ulang. Backend mencoba acknowledgement saat verifikasi dan mengulanginya pada verifikasi berikutnya jika masih tertunda. Tanpa Scheduler, tidak ada retry background saat aplikasi tertutup. Untuk tes acknowledgement gagal, segera pulihkan ulang dan periksa pesanan, jangan menunggu timer lima menit aplikasi.

Menurut [panduan Google](https://developer.android.com/google/play/billing/test), pembelian license tester yang belum di-acknowledge dapat otomatis dikembalikan setelah sekitar tiga menit. Periode tes juga dipercepat: paket bulanan sekitar lima menit, tahunan sekitar tiga puluh menit, dan trial sekitar tiga menit. Angka ini hanya durasi pengujian, bukan perubahan paket/trial produksi. Aplikasi tetap memakai expiry resmi hasil API.

## 6. Batasan yang sengaja ditunda

- Renewal, refund, hold, dan pencabutan akses saat aplikasi tertutup belum otomatis dikirim ke backend melalui RTDN.
- Membuka kembali aplikasi dapat memverifikasi pembelian yang masih dikembalikan Google Play; tidak menjamin refund/revocation yang tokennya tidak lagi ada dalam daftar pembelian langsung diketahui. Jangan menganggap status database lama sebagai verifikasi baru.
- Bukti akses offline tetap berhenti pada expiry yang terakhir diverifikasi; renewal yang belum diverifikasi tidak memperpanjangnya. Alarm Pro mengikuti batas yang sama.
- Retry acknowledgement/rekonsiliasi terjadwal belum ada. Jangan mengandalkan membuka halaman Pro sebagai pengganti layanan background produksi.
- Fase ini belum menyatakan pembayaran perangkat lulus dan **bukan kesiapan penjualan publik**.

Sebelum penjualan publik, selesaikan RTDN, Scheduler, autentikasi callback, pemantauan retry, dan pengujian lifecycle penuh pada [PLAY_BILLING.md](PLAY_BILLING.md).
