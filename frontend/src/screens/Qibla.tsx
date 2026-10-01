import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Image, Platform, View, useWindowDimensions } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import * as Location from 'expo-location';
import * as Haptics from 'expo-haptics';
import { Magnetometer } from 'expo-sensors';
import Slider from '@react-native-community/slider';
import Svg, { Circle, G, Line, Text as SvgText } from 'react-native-svg';
import { useQuery } from '@tanstack/react-query';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useApp } from '@/src/AppContext';
import { api } from '@/src/api';
import { makeStyles, useTheme } from '@/src/theme';
import { IMG } from '@/src/assets';
import { Badge, Button, Card, Icon, Page, Status, T, Tap } from '@/src/components/ui';
import { QiblaSkeleton } from '@/src/components/QiblaSkeleton';
import { useI18n } from '@/src/i18n';
import { screenText } from '@/src/screenText';

/** Unwraps a compass heading so the animation always takes the shortest path. */
function unwrap(previous: number, next: number) { let delta = ((next - previous + 540) % 360) - 180; if (delta < -180) delta += 360; return previous + delta; }
/** Converts the flat-phone magnetometer axes into a clockwise heading from magnetic north. */
function magnetometerHeading(x: number, y: number) {
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}
// Retargeting a timing animation on every sensor event cancels the previous animation and
// produces visible steps on slower Android devices. A clamped spring retargets smoothly on
// the UI thread without creating an animation queue.
const FOLLOW = { damping: 28, stiffness: 190, mass: 0.7, overshootClamping: true, restDisplacementThreshold: 0.1, restSpeedThreshold: 0.1 };
const SENSOR_INTERVAL_MS = 40;
const VISUAL_UPDATE_INTERVAL_MS = 32;
const TEXT_UPDATE_INTERVAL_MS = 240;
const HEADING_FILTER_TAU_MS = 220;
const MAX_FILTERED_STEP_DEG = 30;

export function Qibla() {
  const { settings, setModal } = useApp(); const s = useStyles(); const { colors } = useTheme(); const { width } = useWindowDimensions();
  const { lang, locale } = useI18n(); const tx = screenText(lang).qibla;
  const [heading, setHeading] = useState<number | null>(null); const [accuracy, setAccuracy] = useState(0); const [simulated, setSimulated] = useState(0);
  const query = useQuery({ queryKey: ['qibla', settings.latitude, settings.longitude], queryFn: () => api(`/qibla?latitude=${settings.latitude}&longitude=${settings.longitude}`).then(r => r.data) });
  const bearing = query.data?.bearing || 0; const bearingRef = useRef(bearing);
  const dial = useSharedValue(0); const needle = useSharedValue(0); const pulse = useSharedValue(1); const last = useRef(0); const lastNeedle = useRef(0); const smoothed = useRef<number | null>(null);
  const sensor = heading !== null;
  const current = sensor ? heading : simulated;
  // Pushes a heading into the dial/needle shared values. The sensor callback only updates the
  // target; Reanimated performs the actual interpolation on the UI thread.
  const drive = (value: number, animate = true) => {
    const target = unwrap(last.current, value); last.current = target;
    const needleTarget = unwrap(lastNeedle.current, bearingRef.current - target); lastNeedle.current = needleTarget;
    if (animate) { dial.value = withSpring(-target, FOLLOW); needle.value = withSpring(needleTarget, FOLLOW); }
    else { dial.value = -target; needle.value = needleTarget; }
  };
  useEffect(() => { bearingRef.current = bearing; drive(last.current, false); }, [bearing]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!sensor) drive(simulated); }, [simulated, sensor]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    let locationSubscription: Location.LocationSubscription | null = null;
    let magnetometerSubscription: { remove: () => void } | null = null;
    let cancelled = false;
    let magnetometerStarted = false;
    let lastUi = 0;
    let lastVisualUpdate = 0;
    let lastSampleAt = 0;
    smoothed.current = null;

    const publishHeading = (raw: number, sensorAccuracy: number) => {
      if (cancelled || !Number.isFinite(raw)) return;
      const normalized = ((raw % 360) + 360) % 360;
      const now = Date.now();
      const elapsed = lastSampleAt > 0 ? Math.min(250, Math.max(1, now - lastSampleAt)) : SENSOR_INTERVAL_MS;
      lastSampleAt = now;

      // Time-based circular low-pass filter. This keeps the feel consistent when Android
      // delivers sensor events at a slightly different rate. Limit each accepted step as well,
      // because magnetic interference can otherwise create a one-frame jump.
      const previous = smoothed.current ?? normalized;
      const rawDelta = unwrap(previous, normalized) - previous;
      const delta = Math.sign(rawDelta) * Math.min(Math.abs(rawDelta), Math.min(MAX_FILTERED_STEP_DEG, Math.max(8, elapsed * 0.75)));
      const baseAlpha = 1 - Math.exp(-elapsed / HEADING_FILTER_TAU_MS);
      const alpha = Math.min(0.38, Math.max(0.1, baseAlpha));
      const next = ((previous + delta * alpha) % 360 + 360) % 360;
      smoothed.current = next;
      const visualStamp = now;
      if (visualStamp - lastVisualUpdate >= VISUAL_UPDATE_INTERVAL_MS) {
        lastVisualUpdate = visualStamp;
        drive(next);
      }
      // Text/state updates are throttled to ~8 Hz — they only feed labels and the aligned check.
      if (now - lastUi > TEXT_UPDATE_INTERVAL_MS) {
        lastUi = now;
        setHeading(next);
        setAccuracy(sensorAccuracy);
      }
    };

    const startMagnetometer = async () => {
      if (cancelled || magnetometerStarted) return;
      magnetometerStarted = true;
      if (!(await Magnetometer.isAvailableAsync()) || cancelled) return;
      // More frequent samples give the low-pass filter enough points to produce a steady turn.
      Magnetometer.setUpdateInterval(SENSOR_INTERVAL_MS);
      magnetometerSubscription = Magnetometer.addListener(({ x, y }) => {
        if (Math.hypot(x, y) < 0.01) return;
        publishHeading(magnetometerHeading(x, y), 2);
      });
    };

    (async () => {
      if (Platform.OS === 'web') return;
      try {
        const permission = await Location.getForegroundPermissionsAsync();
        if (cancelled) return;
        if (!permission.granted) {
          // Location is only needed for automatic coordinates/true north. The magnetic
          // sensor itself can still point the device without asking for location access.
          await startMagnetometer();
          return;
        }
        locationSubscription = await Location.watchHeadingAsync(
          value => publishHeading(value.trueHeading >= 0 ? value.trueHeading : value.magHeading, value.accuracy),
          () => {
            locationSubscription?.remove();
            locationSubscription = null;
            startMagnetometer().catch(() => {});
          },
        );
        if (cancelled) locationSubscription.remove();
      } catch {
        await startMagnetometer();
      }
    })();
    return () => {
      cancelled = true;
      locationSubscription?.remove();
      magnetometerSubscription?.remove();
    };
  }, [settings.location_set, settings.latitude, settings.longitude]); // eslint-disable-line react-hooks/exhaustive-deps
  const delta = Math.abs(((bearing - current + 540) % 360) - 180);
  const aligned = delta <= 5 && (!sensor || accuracy >= 2);
  useEffect(() => { pulse.value = withTiming(aligned ? 1.025 : 1, { duration: 180, easing: Easing.out(Easing.quad) }); if (aligned && Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {}); }, [aligned, pulse]);
  const dialStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${dial.value}deg` }] }));
  const needleStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${needle.value}deg` }] }));
  const uprightStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${-needle.value}deg` }] }));
  const ringStyle = useAnimatedStyle(() => ({ transform: [{ scale: pulse.value }] }));
  const size = Math.min(width - 60, 330); const half = size / 2;
  // Drag anywhere on the dial to spin it in simulation mode (no sensor).
  const spin = useMemo(() => {
    let startAngle = 0; let startValue = simulated;
    const angleOf = (x: number, y: number) => (Math.atan2(y - half, x - half) * 180) / Math.PI;
    return Gesture.Pan().enabled(!sensor).runOnJS(true)
      // eslint-disable-next-line react-hooks/immutability
      .onBegin(e => { startAngle = angleOf(e.x, e.y); startValue = simulated; })
      .onUpdate(e => { setSimulated((((startValue + angleOf(e.x, e.y) - startAngle) % 360) + 360) % 360); });
  }, [sensor, half, simulated]);
  return <Page title={tx.title} subtitle={tx.subtitle}>
    <Tap testID="qibla-location-button" style={s.location} onPress={() => setModal({ type: 'location' })}><Icon name="location" color={colors.brandTertiary} size={16} /><T size={13} weight="700">{settings.city}</T><Icon name="chevron-down" color={colors.muted} size={15} /></Tap>
    {query.isLoading && !query.data ? <QiblaSkeleton size={size} /> : query.error ? <Status error={query.error} retry={query.refetch} /> : <>
      <View style={s.compassWrap}><Badge text={sensor ? tx.deviceCompass : tx.simMode} icon="compass-outline" />
        <GestureDetector gesture={spin}><View testID="qibla-compass" style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
          <Animated.View style={[s.ring, { width: size, height: size, borderRadius: half, borderColor: aligned ? colors.success : colors.border }, ringStyle]} />
          <Animated.View style={[{ position: 'absolute', width: size, height: size }, dialStyle]}>
            <Svg width={size} height={size} viewBox="0 0 340 340"><Circle cx="170" cy="170" r="160" fill={colors.solid} /><Circle cx="170" cy="170" r="130" fill={colors.surfaceSecondary} />
              {Array.from({ length: 72 }, (_, i) => <Line key={i} x1="170" y1={i % 6 === 0 ? '18' : '22'} x2="170" y2={i % 6 === 0 ? '36' : '30'} transform={`rotate(${i * 5} 170 170)`} stroke={i % 18 === 0 ? colors.brandTertiary : i % 6 === 0 ? colors.onSurfaceTertiary : colors.borderStrong} strokeWidth={i % 6 === 0 ? 2.5 : 1} strokeLinecap="round" />)}
              {[['U', 170, 70], ['T', 275, 176], ['S', 170, 282], ['B', 65, 176]].map(([label, x, y]) => <SvgText key={String(label)} x={x} y={y} fill={label === 'U' ? colors.brandTertiary : colors.onSurfaceTertiary} fontSize="18" fontWeight="700" textAnchor="middle" fontFamily="PlusJakartaSans-Bold">{label}</SvgText>)}
              <G>{Array.from({ length: 8 }, (_, i) => <Circle key={i} cx="170" cy="120" r="2" fill={colors.muted} transform={`rotate(${i * 45 + 22.5} 170 170)`} />)}</G>
            </Svg>
          </Animated.View>
          <Animated.View style={[{ position: 'absolute', width: size, height: size, alignItems: 'center' }, needleStyle]}>
            <Animated.View style={[s.kaabaWrap, { top: size * 0.10, borderColor: aligned ? colors.success : colors.gold }, uprightStyle]}><Image source={IMG.kaaba} style={s.kaaba} /></Animated.View>
            <View style={[s.needle, { top: size * 0.10 + 52, height: half - size * 0.10 - 52, backgroundColor: aligned ? colors.success : colors.brandTertiary }]} />
            <View style={[s.needleTail, { top: half, height: half * 0.36 }]} />
          </Animated.View>
          <View style={s.hub}><Icon name="navigate" size={18} color={colors.onBrandPrimary} /></View>
        </View></GestureDetector>
        <T testID="qibla-bearing" size={40} weight="800" style={{ letterSpacing: -1.5 }}>{bearing.toFixed(1)}<T size={26} color={colors.brandTertiary}>°</T></T>
        <T testID="qibla-sensor-status" size={13} weight="600" color={aligned ? colors.success : colors.onBrandSecondary}>{aligned ? tx.aligned : sensor ? tx.turnToFollow : tx.clockwise(bearing.toFixed(0))}</T>
        <T size={11} muted>{tx.distance(query.data.distance_km.toLocaleString(locale))}</T>
      </View>
      {!sensor && <Card style={s.sim}><View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Icon name="hand-left-outline" size={18} color={colors.onBrandSecondary} /><T size={13} weight="700">{tx.dragHint}</T><View style={{ flex: 1 }} /><T testID="qibla-simulated-heading" size={12} weight="700" color={colors.onBrandSecondary}>{Math.round(simulated)}°</T></View>
        <Slider testID="qibla-simulation-slider" style={{ height: 40 }} minimumValue={0} maximumValue={359} step={1} value={simulated} onValueChange={setSimulated} minimumTrackTintColor={colors.brandPrimary} maximumTrackTintColor={colors.borderStrong} thumbTintColor={colors.brandTertiary} accessibilityLabel={tx.dragHint} />
        <T size={11} muted>{tx.sliderNote}</T></Card>}
      {sensor && <Card style={s.sim}><Icon name="information-circle-outline" color={colors.onBrandSecondary} /><T size={12} muted>{tx.sensorHint}</T>{accuracy < 2 && <T size={11} color={colors.warning}>{tx.lowAccuracy}</T>}</Card>}
      <Button testID="qibla-manual-location-button" variant="secondary" title={tx.changeLocation} icon="locate-outline" onPress={() => setModal({ type: 'location' })} />
    </>}
  </Page>;
}
const useStyles = makeStyles(c => ({
  location: { alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, paddingHorizontal: 18, backgroundColor: c.glass, borderRadius: 15, borderWidth: 1, borderColor: c.border },
  compassWrap: { alignItems: 'center', gap: 10 }, ring: { position: 'absolute', borderWidth: 3 },
  kaabaWrap: { position: 'absolute', width: 52, height: 52, borderRadius: 18, overflow: 'hidden', borderWidth: 2, borderColor: c.gold }, kaaba: { width: '100%', height: '100%' },
  needle: { position: 'absolute', width: 8, borderRadius: 4 }, needleTail: { position: 'absolute', width: 6, borderRadius: 3, backgroundColor: c.borderStrong },
  hub: { width: 40, height: 40, borderRadius: 20, backgroundColor: c.brandPrimary, alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: c.surfaceSecondary },
  sim: { gap: 8 },
}));
