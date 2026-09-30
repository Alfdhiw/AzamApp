# Latar kartu Salat berikutnya

Aset dibuat menggunakan built-in image_gen dengan referensi lokal `../gen/hero_birds.jpg`. Tiga PNG ini dibundel dalam aplikasi dan tersedia offline. Magrib dan Isya memakai aset asli tersebut.

Latar mengikuti nama salat yang ditampilkan pada kartu, bukan jam matahari aktual: setelah Isya, kartu Subuh besok memakai ilustrasi fajar. Gambar adalah ilustrasi suasana, bukan penentuan waktu terbit/terbenam matahari. Jadwal dan timezone tetap mengikuti data kartu.

`PrayerHeroBackground.tsx` memakai cross-dissolve 700 ms dari expo-image. Gambar tidak diberi key berdasarkan salat agar lapisan lama bertahan selama transisi. Reduced Motion menonaktifkan fade. Burung tetap dianimasikan oleh SkyLife sebagai lapisan terpisah.

## Prompt final

### subuh.png

Use case: lighting-weather. Asset type: landscape background illustration for Azam's next prayer mobile card. Input image 1 is the existing hero background and style reference. Create its SUBUH / SUNRISE companion. Preserve the same smooth blue vector-like mosque silhouettes, palms, pond, rounded layered clouds and calm digital spirituality aesthetic. Replace crescent and stars with a warm pale gold rising sun peeking over a soft cloud horizon near upper-middle-right (about 63% across, 40% down); blue dawn sky fading gently to peach and pale gold. Keep lower landscape dark blue and quiet for white UI text overlay. Important: no text, no UI, no borders, no bird shapes (animated birds are added separately in the app), no stars or moon. Full bleed landscape 3:2, polished simple gradients matching the source, usable even with a center crop on narrow phones.

### zuhur.png

Use case: lighting-weather. Asset type: landscape background illustration for Azam's next prayer mobile card. Input image 1 is the existing hero background and style reference. Create its ZUHUR / MIDDAY companion. Preserve the same smooth blue vector-like mosque silhouettes, palms, pond, rounded layered clouds and calm digital spirituality aesthetic. Replace crescent and stars with a clear warm golden sun HIGH in the sky near upper-middle-right (about 65% across, 20% down); bright cyan and azure sunny midday sky, soft white rounded clouds. Keep lower landscape deep blue and quiet for white UI text overlay. Important: no text, no UI, no borders, no bird shapes (animated birds are added separately in the app), no stars or moon. Full bleed landscape 3:2, polished simple gradients matching the source, usable even with a center crop on narrow phones.

### asar.png

Use case: lighting-weather. Asset type: landscape background illustration for Azam's next prayer mobile card. Input image 1 is the existing hero background and style reference. Create its ASAR / WARM LATE AFTERNOON SUNSET companion. Preserve the same smooth blue vector-like mosque silhouettes, palms, pond, rounded layered clouds and calm digital spirituality aesthetic. Replace crescent and stars with a low amber-orange setting sun partially behind rounded clouds near upper-middle-right (about 65% across, 40% down); warm apricot, muted coral and golden light near the horizon blending into a blue upper sky. Keep lower landscape dark navy and quiet for white UI text overlay. Important: no text, no UI, no borders, no bird shapes (animated birds are added separately in the app), no stars or moon. Full bleed landscape 3:2, polished simple gradients matching the source, usable even with a center crop on narrow phones. Warm afternoon mood clearly distinct from pale blue/gold dawn.

