import type { Lang } from './i18n';
import { AZAM_ACCESSIBILITY_LABEL, AZAM_ACCESSIBILITY_TOGGLE } from './accessibility-guide';

const id = {
  title: 'Panduan izin Aksesibilitas', step: 'Langkah', previous: 'Sebelumnya', next: 'Lanjut',
  illustration: 'Ilustrasi AI · contoh layar Android',
  disclaimer: 'Gambar bukan tangkapan layar perangkat Anda. Nama dan letak menu dapat berbeda menurut merek, versi Android, dan bahasa perangkat.',
  shortcut: 'Tombol Buka Pengaturan Aksesibilitas langsung menuju langkah 2. Izin harus Anda aktifkan sendiri di pengaturan Android.',
  returnHint: 'Setelah izin aktif, kembali ke Azam lalu aktifkan kembali toggle blocker. Status ON tetap memerlukan jadwal, waktu salat, dan aplikasi pilihan yang siap.',
  failedImage: 'Gambar belum dapat ditampilkan. Ikuti petunjuk teks di bawah.',
  imageHint: 'Bagian yang dipilih ditandai dengan kotak dan panah biru.',
  steps: [
    { title: 'Pengaturan', instruction: 'Buka Pengaturan Android, lalu cari menu Aksesibilitas. Anda juga dapat memakai kolom pencarian pengaturan.' },
    { title: 'Aksesibilitas', instruction: 'Di halaman Aksesibilitas, buka Aplikasi yang didownload. Pada beberapa perangkat, namanya Aplikasi terinstal atau Layanan yang didownload.' },
    { title: 'Aplikasi yang didownload', instruction: `Cari dan ketuk ${AZAM_ACCESSIBILITY_LABEL}. Pilih layanan Azam, bukan layanan aplikasi lain.` },
    { title: AZAM_ACCESSIBILITY_LABEL, instruction: `Pada detail layanan Azam, cari toggle “${AZAM_ACCESSIBILITY_TOGGLE}”. Yang dibutuhkan adalah layanan utama, bukan sekadar pintasan Aksesibilitas.` },
    { title: AZAM_ACCESSIBILITY_TOGGLE, instruction: 'Geser toggle hingga aktif. Jika Android menampilkan dialog izin, baca lalu konfirmasikan hanya jika Anda menyetujuinya. Gambar toggle aktif ini adalah contoh, bukan status izin perangkat Anda.' },
  ],
};
const en: typeof id = {
  title: 'Accessibility permission guide', step: 'Step', previous: 'Previous', next: 'Next',
  illustration: 'AI illustration · Android screen example',
  disclaimer: 'These are illustrations, not screenshots of your device. Menu names and locations vary by manufacturer, Android version and device language. The pictured menus are in Indonesian.',
  shortcut: 'Open Accessibility Settings jumps straight to step 2. You must enable permission yourself in Android Settings.',
  returnHint: 'After granting permission, return to Azam and switch the blocker on again. ON still requires a ready schedule, selected prayers and target apps.',
  failedImage: 'The image could not be displayed. Follow the text instructions below.',
  imageHint: 'A blue outline and arrow mark the item to select.',
  steps: [
    { title: 'Settings', instruction: 'Open Android Settings and find Accessibility. You can also search the Settings app.' },
    { title: 'Accessibility', instruction: 'Open Downloaded apps. Your phone may call this Installed apps or Downloaded services.' },
    { title: 'Downloaded apps', instruction: `Find and tap “${AZAM_ACCESSIBILITY_LABEL}”, Azam’s blocker service. Do not select another app’s service.` },
    { title: AZAM_ACCESSIBILITY_LABEL, instruction: `Find “${AZAM_ACCESSIBILITY_TOGGLE}” on the service details page. Enable the service itself, not only its accessibility shortcut.` },
    { title: 'Use Azam app blocker', instruction: 'Turn the switch on. If Android shows a consent dialog, read it and confirm only if you agree. The enabled switch pictured here is an example, not your device’s permission status.' },
  ],
};
const ms: typeof id = {
  title: 'Panduan kebenaran Aksesibiliti', step: 'Langkah', previous: 'Sebelumnya', next: 'Seterusnya',
  illustration: 'Ilustrasi AI · contoh skrin Android',
  disclaimer: 'Ini ilustrasi, bukan tangkapan skrin peranti anda. Nama dan lokasi menu berbeza mengikut jenama, versi Android dan bahasa peranti. Menu dalam gambar menggunakan Bahasa Indonesia.',
  shortcut: 'Buka Tetapan Aksesibiliti terus menuju langkah 2. Anda mesti mengaktifkan kebenaran sendiri dalam tetapan Android.',
  returnHint: 'Selepas kebenaran aktif, kembali ke Azam dan hidupkan semula penyekat. Status ON masih memerlukan jadual, waktu solat dan aplikasi pilihan yang siap.',
  failedImage: 'Gambar tidak dapat dipaparkan. Ikuti arahan teks di bawah.',
  imageHint: 'Kotak dan anak panah biru menandakan item yang perlu dipilih.',
  steps: [
    { title: 'Tetapan', instruction: 'Buka Tetapan Android dan cari Aksesibiliti. Anda juga boleh mencari melalui ruangan carian tetapan.' },
    { title: 'Aksesibiliti', instruction: 'Buka Aplikasi yang dimuat turun. Pada sesetengah peranti namanya Aplikasi dipasang atau Perkhidmatan dimuat turun.' },
    { title: 'Aplikasi yang dimuat turun', instruction: `Cari dan ketuk “${AZAM_ACCESSIBILITY_LABEL}”. Pilih perkhidmatan Azam, bukan aplikasi lain.` },
    { title: AZAM_ACCESSIBILITY_LABEL, instruction: `Cari suis “${AZAM_ACCESSIBILITY_TOGGLE}”. Aktifkan perkhidmatan utama, bukan hanya pintasan Aksesibiliti.` },
    { title: 'Gunakan penyekat aplikasi Azam', instruction: 'Hidupkan suis. Jika Android memaparkan dialog kebenaran, baca dan sahkan hanya jika anda bersetuju. Suis aktif dalam gambar hanyalah contoh, bukan status kebenaran peranti anda.' },
  ],
};
const ar: typeof id = {
  title: 'دليل إذن إمكانية الوصول', step: 'الخطوة', previous: 'السابق', next: 'التالي',
  illustration: 'رسم بالذكاء الاصطناعي · مثال لشاشة Android',
  disclaimer: 'هذه رسوم توضيحية وليست لقطات شاشة لجهازك. تختلف أسماء القوائم ومواقعها حسب الشركة وإصدار Android ولغة الجهاز. القوائم المصورة باللغة الإندونيسية.',
  shortcut: 'زر فتح إعدادات إمكانية الوصول ينتقل مباشرة إلى الخطوة 2. يجب أن تفعّل الإذن بنفسك في إعدادات Android.',
  returnHint: 'بعد منح الإذن، ارجع إلى عزم وفعّل الحظر مجددًا. تتطلب حالة ON أيضًا جدولًا جاهزًا وصلوات وتطبيقات مختارة.',
  failedImage: 'تعذر عرض الصورة. اتبع التعليمات النصية أدناه.',
  imageHint: 'يشير الإطار والسهم الأزرقان إلى العنصر المطلوب اختياره.',
  steps: [
    { title: 'الإعدادات', instruction: 'افتح إعدادات Android وابحث عن إمكانية الوصول. يمكنك أيضًا استخدام البحث في الإعدادات.' },
    { title: 'إمكانية الوصول', instruction: 'افتح التطبيقات التي تم تنزيلها. قد تسمى التطبيقات المثبتة أو الخدمات التي تم تنزيلها على بعض الأجهزة.' },
    { title: 'التطبيقات التي تم تنزيلها', instruction: `ابحث عن “${AZAM_ACCESSIBILITY_LABEL}” واضغط عليه. اختر خدمة عزم، وليس خدمة تطبيق آخر.` },
    { title: AZAM_ACCESSIBILITY_LABEL, instruction: `ابحث عن مفتاح “${AZAM_ACCESSIBILITY_TOGGLE}” في تفاصيل الخدمة. فعّل الخدمة نفسها، وليس اختصار إمكانية الوصول فقط.` },
    { title: 'استخدام حظر تطبيقات عزم', instruction: 'فعّل المفتاح. إذا عرض Android رسالة موافقة، اقرأها وأكّد فقط إذا وافقت. المفتاح المفعّل في الصورة مثال وليس حالة الإذن الفعلية لجهازك.' },
  ],
};

export function accessibilityGuideText(lang: Lang) { return ({ id, en, ms, ar })[lang] || id; }
