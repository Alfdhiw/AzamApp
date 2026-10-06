# Azam Pro — materi produk Google Play

Produk: `azam_pro`  
Nama: **Azam Pro**

## Manfaat langganan

Salin setiap manfaat ke satu kolom Play Console. Jumlah karakter termasuk spasi.

| Manfaat | Karakter |
| --- | ---: |
| Unduh surah untuk dibaca offline | 32 |
| Alarm dzikir dengan audio pilihan | 33 |
| Pengingat salat sunnah | 22 |
| Mode malam untuk kenyamanan membaca | 35 |

## Deskripsi opsional

194 karakter, termasuk spasi dan tanda baca:

```text
Azam Pro memberi akses unduhan teks Al-Qur’an offline, alarm dzikir dengan audio pilihan, pengingat salat sunnah, dan mode malam. Tersedia paket bulanan dan tahunan dengan perpanjangan otomatis.
```

Unduhan surah mencakup teks Arab, latin, terjemahan, dan metadata; audio murottal belum termasuk unduhan offline. Manfaat di atas mengikuti fitur Pro yang sudah diimplementasikan. Penghitung rakaat otomatis, suara premium mendatang, dan bebas iklan tidak dimasukkan sebagai manfaat produk ini.

## Ikon produk

File upload: `azam-pro-subscription-icon.png` di folder ini.

Format terverifikasi: PNG RGBA 32-bit (8 bit per kanal, PNG color type 6), 1024 × 1024 piksel, rasio 1:1, 1.539.204 byte (sekitar 1,47 MB). Ikon ini untuk produk langganan di Play Console. Ikon launcher aplikasi tetap memakai aset yang sudah ada.

Dibuat melalui tool imagegen bawaan dengan referensi logo aplikasi `frontend/assets/images/icon.png`. Hasil generation 1254 × 1254 piksel diperkecil menjadi 1024 × 1024 dengan resampling bicubic berkualitas tinggi, kemudian disimpan sebagai RGBA agar sesuai spesifikasi PNG 32-bit. Tidak menggunakan API/CLI generator tambahan.

Prompt final:

```text
Use case: precise-object-edit / logo-brand.
Asset type: Google Play subscription product merchandising icon for Azam Pro.
Input image: the attached local Azam application icon is the branding reference and edit target; use ONLY this application's branding.
Primary request: produce a polished premium subscription variant of this icon. Preserve the recognizable existing white crescent moon, gold shield with white closed padlock, and small four-point white/gold stars, with their silhouette and relationship unchanged. Scale this existing emblem slightly smaller to make breathing room. Fill the entire square canvas edge to edge with a smooth rich navy to blue gradient inspired by the reference, with a restrained warm gold glow behind the existing emblem. Add one small elegant gold rounded badge centered below the emblem, with ONLY the exact text "PRO" in dark navy uppercase, crisp readable type. This badge denotes the paid tier. Keep the result minimal, calm, refined, dimensional like the reference, clearly readable at thumbnail size. Center all main content, use generous safe padding around the emblem and badge. No outer rounded corners or white corner margins: the background must fill the whole square.
Constraints: render exactly one finished icon, square 1024 by 1024 pixels, PNG. Do not add another logo, Google Play logo, crown, shopping imagery, price, slogan, watermark, mockup, or promotional claims. No text except "PRO". Do not turn the image into a screenshot or a presentation. Preserve the original Azam logo identity.
```

## Konsistensi

Produk ini tetap menggunakan satu ID dengan base plan `monthly` dan `annual`, sesuai [PLAY_BILLING.md](../PLAY_BILLING.md). Materi ini tidak mengaktifkan langganan atau mengubah kode pembayaran. Simpan materi ikon ini di dokumentasi distribusi agar tidak ikut menambah aset runtime aplikasi.
