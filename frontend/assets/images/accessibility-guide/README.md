# Panduan visual izin Accessibility

Lima PNG lokal untuk `AccessibilityPermissionGuide.tsx` pada sheet izin blocker.
Dibuat pada 2026-10-06 dengan **tool bawaan imagegen**, bukan fallback CLI/API.
Ini ilustrasi AI bergaya pengaturan Android, **bukan screenshot perangkat asli**
dan bukan materi resmi Google/Android. Tidak mengandung data pengguna.

## Urutan gambar

1. `01-settings.png`: Pengaturan → sorot Aksesibilitas.
2. `02-accessibility.png`: Aksesibilitas → sorot Aplikasi yang didownload.
3. `03-downloaded-apps.png`: daftar layanan → sorot Pemblokir aplikasi Azam.
4. `04-azam-service.png`: detail layanan → tunjuk toggle utama yang masih nonaktif.
5. `05-enable-toggle.png`: contoh toggle Gunakan Pemblokir aplikasi Azam sudah aktif.

Nama layanan harus sama dengan `azam_accessibility_service_name` di
`modules/azam-blocker/android/src/main/res/values/strings.xml`.
Menu dan konfirmasi Android dapat berbeda antarperangkat; gambar memakai Bahasa
Indonesia, sedangkan petunjuk teks tersedia pada semua bahasa aplikasi.
Bantuan Google mengenai perbedaan menu:
https://support.google.com/accessibility/android/answer/16323943?hl=id

Gambar dibundel dan tidak diunduh saat aplikasi berjalan, sehingga dapat dibuka
offline. Hanya gambar langkah terpilih yang dirender. Compression PNG dilakukan
secara lossless: ukuran/resolusi dan seluruh piksel RGBA dipertahankan. File asli
hasil imagegen tetap disimpan di lokasi hasil generator.

## Perilaku izin

- Panduan ini hanya informasi; memilih langkah tidak memberikan izin atau mengubah
  pengaturan blocker.
- Tombol yang sudah ada membuka `Settings.ACTION_ACCESSIBILITY_SETTINGS`, langsung
  ke langkah kedua. Pengguna memberi persetujuan sendiri di pengaturan Android.
- Setelah mengaktifkan izin, kembali ke Azam dan aktifkan blocker lagi.
- Status ON tetap mengikuti pemeriksaan Accessibility, jadwal, salat dan package
  terpasang pada halaman Focus; gambar toggle aktif bukan bukti izin.
- Tidak menambahkan permission, mengganti layanan native, mengubah allowlist,
  menonaktifkan proteksi Android, atau melewati konfirmasi OS.

## Verifikasi

Dari `frontend`:

```powershell
node --test scripts/test-accessibility-guide.test.mjs
npx tsc --noEmit --pretty false
npx eslint src/components/AccessibilityPermissionGuide.tsx src/accessibility-guide.ts src/accessibilityGuideText.ts src/components/FormSheets.tsx
```

Uji APK: buka izin dari toggle blocker, lihat kelima gambar, pilih langkah secara
langsung, kembali/lanjut, buka pengaturan OS, tolak atau berikan izin, lalu kembali
ke Azam. Pastikan blocker tetap OFF sebelum syarat aktivasi lengkap. Uji layar
320–430 dp, font besar, mode malam, TalkBack, dan perangkat Xiaomi/Samsung/Pixel.

Tidak ada migrasi backend atau perubahan konfigurasi build. APK lama perlu build
atau update yang membawa kode dan kelima aset ini.

## Prompt final

Prompt bersama berikut digabungkan dengan prompt langkah masing-masing. Setiap
aset dibuat melalui satu panggilan tool bawaan imagegen; tidak mengambil screenshot
maupun memodifikasi data perangkat.

```text
Use case: ui-mockup.
Asset type: one raster illustration for Azam's Android accessibility permission guide.
Create ONE extremely realistic Android system Settings screenshot-style instructional illustration in Bahasa Indonesia, NOT a real screenshot. Portrait canvas approximately 4:5 (768 by 960 or equivalent high resolution). The image fills the frame; no physical phone frame, no perspective, no hands, no collage, no decorative background. Use consistent authentic Android Material Settings light mode: off-white #F7F8FA screen, charcoal Roboto-like sans-serif labels, subtle gray separators, simple gray system icons, blue #1A73E8 accents, status bar 09.41 with signal/wifi/battery icons, small bottom gesture pill. Labels must be large, crisp, readable on a phone, with comfortable margins. Make the specified action unmistakable using a thin BLUE rounded rectangle and ONE short blue pointer arrow aimed at the correct row/control, never hiding text. Show only the specified small number of plausible settings rows; don't invent personal data, brand claims, logos, scary warnings, shortcuts, or buttons to bypass Android security. No extra instructional paragraph in the image; app will provide accessible instructions separately. No watermark. EXACT requested Indonesian text, carefully spelled. Avoid any garbled letters. Do not present as an official Android screenshot.
```

### 1. 01-settings.png

```text
Screen 1 of 5: the main Settings page. Header text EXACT "Pengaturan". A search bar reading "Cari pengaturan". Six list rows: "Jaringan dan internet", "Perangkat terhubung", "Aplikasi", "Notifikasi", "Aksesibilitas", "Sistem". Put the "Aksesibilitas" row near the middle-lower area and outline the whole "Aksesibilitas" row in blue; arrow points at that row. No account/profile header.
```

### 2. 02-accessibility.png

```text
Screen 2 of 5: Android Accessibility settings. Back arrow and header EXACT "Aksesibilitas". Show these five list rows with a right chevron where appropriate: "TalkBack" with subtitle "Nonaktif"; "Ukuran tampilan dan teks"; "Pembesaran" with subtitle "Nonaktif"; "Menu Aksesibilitas"; "Aplikasi yang didownload". Highlight ONLY "Aplikasi yang didownload" with a blue outline and pointer arrow. That phrase must be exact and readable, wrapping cleanly if necessary.
```

### 3. 03-downloaded-apps.png

```text
Screen 3 of 5: downloaded accessibility services list. Back arrow and header EXACT "Aplikasi yang didownload" (wrap the title in two lines if necessary). One main service list row EXACT "Pemblokir aplikasi Azam", subtitle EXACT "Nonaktif", and a right chevron. Generic small blue shield icon to the left, not a logo. Outline the entire "Pemblokir aplikasi Azam" row and point to it with the blue arrow. Keep the remainder of screen simple and mostly empty like a real service list.
```

### 4. 04-azam-service.png

```text
Screen 4 of 5: service details before enabling. Back arrow and header EXACT "Pemblokir aplikasi Azam" on at most two lines. Below, a prominent Android settings row with EXACT label "Gunakan Pemblokir aplikasi Azam" wrapping cleanly on two lines on the left and a clearly OFF gray toggle on the RIGHT. Small plain subtitle "Nonaktif". Highlight the whole toggle row in blue and aim the pointer directly at the OFF toggle. Lower on the page one simple descriptive sentence EXACT "Mendeteksi aplikasi yang dipilih dan menampilkan jeda salat sebelum azan." Keep this small but legible. Do NOT show an accessibility shortcut toggle, do NOT show a permission confirmation dialog.
```

### 5. 05-enable-toggle.png

```text
Screen 5 of 5: same service details page after user has granted permission. Back arrow and header EXACT "Pemblokir aplikasi Azam" on at most two lines. Prominent row EXACT "Gunakan Pemblokir aplikasi Azam" wrapping on two lines on the left, clearly ON blue toggle with knob on RIGHT. Status label EXACT "Aktif" under the row. Highlight just the ON toggle area in blue and point to it with a short blue arrow; add a small simple blue check icon next to "Aktif". Lower descriptive sentence EXACT "Mendeteksi aplikasi yang dipilih dan menampilkan jeda salat sebelum azan." Do NOT show a shortcut toggle or automatic enable button. This is an example illustration, not an action the image performs.
```

