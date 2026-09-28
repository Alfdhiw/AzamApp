export const IMG = {
  logo: require('../assets/images/gen/logo.png'),
  heroBirds: require('../assets/images/gen/hero_birds.jpg'),
  welcome: require('../assets/images/gen/welcome_hero.jpg'),
  cat: require('../assets/images/gen/cat_sleeping.jpg'),
  rain: require('../assets/images/gen/rain_window.jpg'),
  kaaba: require('../assets/images/gen/kaaba.jpg'),
  hajj: require('../assets/images/gen/hajj.jpg'),
  shareBg: require('../assets/images/gen/share_bg.jpg'),
  notif: require('../assets/images/gen/onboard_notif.jpg'),
  location: require('../assets/images/gen/onboard_location.jpg'),
  gender: require('../assets/images/gen/onboard_gender.jpg'),
  creator: require('../assets/images/gen/onboard_creator.jpg'),
  instagram: require('../assets/images/gen/onboard_instagram.jpg'),
  timer: require('../assets/images/gen/onboard_timer.jpg'),
};

export const PRAYER_CARD_ASSETS = {
  Subuh: require('../assets/images/prayer-cards/subuh.png'),
  Zuhur: require('../assets/images/prayer-cards/zuhur.png'),
  Asar: require('../assets/images/prayer-cards/asar.png'),
  Magrib: require('../assets/images/prayer-cards/magrib.png'),
  Isya: require('../assets/images/prayer-cards/isya.png'),
} as const;

// Full card surfaces derived from the supplied artwork, without baked-in times/checkmarks.
export const PRAYER_BUTTON_BACKGROUNDS = {
  Subuh: require('../assets/images/prayer-cards/subuh-card.png'),
  Zuhur: require('../assets/images/prayer-cards/zuhur-card.png'),
  Asar: require('../assets/images/prayer-cards/asar-card.png'),
  Magrib: require('../assets/images/prayer-cards/magrib-card.png'),
  Isya: require('../assets/images/prayer-cards/isya-card.png'),
} as const;

export const LEVEL_COPY: Record<string, string> = {
  Awan: 'Langkah pertama yang berarti. Satu hari penuh lima waktu.',
  Bintang: 'Tujuh hari merawat niat. Kamu mulai bersinar.',
  Purnama: 'Tiga puluh hari terang dalam ketekunan.',
  Syams: 'Seratus hari konsisten. Cahaya untuk sekitarmu.',
};
