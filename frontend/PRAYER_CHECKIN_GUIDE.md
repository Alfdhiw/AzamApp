# Panduan pertama mencatat salat

Panduan beranda terdiri dari dua langkah: ketuk ikon contoh, lalu lihat checklist
dan cara membatalkannya. `Lewati`, `Saya mengerti`, dan tombol kembali Android
menutup panduan. Pengaturan → Tentang → Panduan mencatat salat membuka latihan ulang.

## Data dan urutan tampil

- Flag lokal per akun: `prayer-checkin-guide:v1:{encodedUserId}`. Termasuk akun tamu.
- Flag disimpan saat panduan tampil, bukan pada backend. Instal ulang/hapus data
  perangkat dapat memunculkan panduan kembali; akun lain memiliki flag sendiri.
- Tutorial menunggu onboarding selesai, jadwal lima salat tersedia, layout beranda
  siap, aplikasi di foreground, dan panduan baterai Android ditangani.
- Tidak menimpa modal izin, alarm, atau blocker. Swipe menu tidak aktif selama modal.
- Kartu latihan memakai aset serta animasi checklist yang sama, dengan state terpisah.
  Tidak memanggil `checkin`, membuat antrean offline, mengubah progress/streak,
  atau mengirim konfirmasi ke native blocker. Label `Contoh · tidak disimpan`
  selalu ditampilkan.
- Layar sempit/landscape menggunakan layout yang dipadatkan. Penjelasan dapat
  digulir saat ukuran font besar; tombol aksi tetap berada di luar area gulir.

## Verifikasi

Jalankan dari `frontend`:

```powershell
node --test scripts/test-prayer-tutorial.test.mjs
npx tsc --noEmit --pretty false
npx expo lint
```

Tes menguji state/layout dan komponen/hook dengan bridge platform tiruan.
Tes tersebut tidak menggantikan pemeriksaan visual, animasi, dan TalkBack di APK.

Uji manual sebelum rilis:

1. Akun baru: selesaikan intro dan panduan izin; tutorial muncul hanya di beranda.
2. Ketuk contoh, ketuk ulang, lalu selesai. Jumlah salat, streak, dan antrean tetap sama.
3. Lewati/tutup dengan tombol kembali, lalu buka kembali aplikasi: tidak muncul otomatis.
4. Buka ulang dari Pengaturan, kemudian coba check-in asli setelah latihan ditutup.
5. Uji 320–430 dp, landscape, mode malam, font besar, Bahasa Arab, dan TalkBack.
6. Buka modal lain atau pindahkan aplikasi ke background sebelum panduan muncul;
   panduan harus menunggu. Logout/ganti akun tidak membawa permintaan replay akun lama.

Perubahan hanya JavaScript/TypeScript, tanpa permission native atau migrasi database
baru. APK yang sudah terpasang memerlukan build/update yang memuat kode ini.
