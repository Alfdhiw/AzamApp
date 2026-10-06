import type { Lang } from './i18n';

const id = {
  title: 'Catat salat dengan sekali ketuk',
  tap: 'Sudah salat? Ketuk ikon salat yang sudah Anda tunaikan untuk mencatatnya.',
  doneTitle: 'Checklist berarti sudah tercatat',
  done: 'Ketuk lagi jika ingin membatalkan catatan. Catatan asli akan muncul di menu Progress.',
  example: 'Contoh · tidak disimpan',
  safety: 'Ini hanya latihan. Catatan salat dan streak Anda tidak berubah.',
  try: 'Coba ketuk ikon',
  skip: 'Lewati',
  finish: 'Saya mengerti',
  replay: 'Panduan mencatat salat',
  replayHint: 'Latihan mengetuk ikon salat lima waktu',
  step: 'Langkah',
  demoHint: 'Ikon latihan, tidak menyimpan catatan salat.',
};
const en: typeof id = {
  title: 'Record prayers with one tap',
  tap: 'Finished praying? Tap the prayer icon to record it.',
  doneTitle: 'A checkmark means it is recorded',
  done: 'Tap again to undo a record. Real records appear in Progress.',
  example: 'Example · not saved',
  safety: 'This is practice only. Your prayer records and streak do not change.',
  try: 'Try tapping an icon', skip: 'Skip', finish: 'Got it',
  replay: 'Prayer check-in guide', replayHint: 'Practice tapping the five prayer icons',
  step: 'Step', demoHint: 'Practice icon. No prayer record is saved.',
};
const ms: typeof id = {
  title: 'Catat solat dengan sekali ketuk',
  tap: 'Sudah solat? Ketuk ikon solat yang sudah ditunaikan untuk mencatatnya.',
  doneTitle: 'Tanda semak bermakna sudah dicatat',
  done: 'Ketuk lagi untuk membatalkan catatan. Catatan sebenar muncul di menu Progress.',
  example: 'Contoh · tidak disimpan',
  safety: 'Ini latihan sahaja. Catatan solat dan streak anda tidak berubah.',
  try: 'Cuba ketuk ikon', skip: 'Langkau', finish: 'Saya faham',
  replay: 'Panduan mencatat solat', replayHint: 'Latihan mengetuk ikon solat lima waktu',
  step: 'Langkah', demoHint: 'Ikon latihan, tidak menyimpan catatan solat.',
};
const ar: typeof id = {
  title: 'سجّل الصلاة بلمسة واحدة',
  tap: 'أتممت الصلاة؟ اضغط على رمز الصلاة لتسجيلها.',
  doneTitle: 'علامة الصح تعني أن الصلاة مسجّلة',
  done: 'اضغط مرة أخرى لإلغاء التسجيل. تظهر السجلات الفعلية في صفحة التقدم.',
  example: 'مثال · لا يتم حفظه',
  safety: 'هذا تدريب فقط. لن تتغير سجلات الصلاة أو سلسلة إنجازاتك.',
  try: 'جرّب الضغط على الرمز', skip: 'تخطي', finish: 'فهمت',
  replay: 'دليل تسجيل الصلاة', replayHint: 'تدرّب على الضغط على رموز الصلوات الخمس',
  step: 'الخطوة', demoHint: 'رمز للتدريب. لن يتم حفظ سجل صلاة.',
};

export function prayerTutorialText(lang: Lang) {
  return ({ id, en, ms, ar })[lang] || id;
}
