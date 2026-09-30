import React, { memo } from 'react';
import { StyleSheet } from 'react-native';
import { Image } from 'expo-image';
import { useReducedMotion } from 'react-native-reanimated';
import { IMG } from '@/src/assets';

const BACKGROUNDS: Record<string, number> = {
  Subuh: require('../../assets/images/prayer-hero/subuh.png'),
  Zuhur: require('../../assets/images/prayer-hero/zuhur.png'),
  Asar: require('../../assets/images/prayer-hero/asar.png'),
  Magrib: IMG.heroBirds,
  Isya: IMG.heroBirds,
};

/** The scene follows the prayer displayed on the card, including tomorrow's Subuh. */
export const PrayerHeroBackground = memo(function PrayerHeroBackground({ prayerName }: { prayerName?: string }) {
  const reduceMotion = useReducedMotion();
  return <Image
    testID={`hero-sky-${prayerName || 'night'}`}
    source={BACKGROUNDS[prayerName || 'Isya'] || IMG.heroBirds}
    placeholder={IMG.heroBirds}
    contentFit="cover"
    placeholderContentFit="cover"
    transition={reduceMotion ? 0 : 700}
    style={StyleSheet.absoluteFill}
    pointerEvents="none"
    accessible={false}
  />;
});
