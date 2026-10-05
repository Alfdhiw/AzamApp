import app from './app.json' with { type: 'json' };

const googleServicesFile = process.env.GOOGLE_SERVICES_FILE;
const includeAccessibilityService = process.env.AZAM_INCLUDE_ACCESSIBILITY_SERVICE !== 'false';
const proOfflinePublicKey = (process.env.EXPO_PUBLIC_PRO_OFFLINE_PUBLIC_KEY || '').replace(/\\n/g, '\n');
const nativeGoogleSignInPlugin = googleServicesFile
  ? [['react-native-nitro-google-signin', { androidGoogleServicesFile: googleServicesFile }]]
  : [];
const nativeFirebasePlugins = googleServicesFile ? ['@react-native-firebase/app', '@react-native-firebase/auth'] : [];

export default {
  ...app.expo,
  name: 'Azam – App Blocker',
  scheme: 'azam',
  plugins: [...app.expo.plugins.map(plugin => plugin === 'expo-audio' ? ['expo-audio', { microphonePermission: 'Izinkan Azam merekam suara dzikir custom.', recordAudioAndroid: true }] : plugin),
    ['./modules/azam-blocker/app.plugin.js', { includeAccessibilityService }],
    ['./modules/azam-billing/app.plugin.js', { publicKey: proOfflinePublicKey }],
    ...nativeFirebasePlugins, ...nativeGoogleSignInPlugin, 'expo-sharing',
    ['expo-sensors', { motionPermission: 'Azam menggunakan sensor gerak perangkat untuk mengarahkan kompas Kiblat.' }],
    // Native home/lock-screen widgets (only in development/store builds, not Expo Go).
    ['react-native-android-widget', { fonts: ['./assets/fonts/PlusJakartaSans-Bold.ttf', './assets/fonts/PlusJakartaSans-ExtraBold.ttf', './assets/fonts/PlusJakartaSans-Medium.ttf', './assets/fonts/Amiri.ttf'], widgets: [
      { name: 'AzamAzan', label: 'Azam · Hitung mundur azan', description: 'Salat berikutnya dan sisa waktunya.', minWidth: '250dp', minHeight: '110dp', targetCellWidth: 4, targetCellHeight: 2, resizeMode: 'horizontal|vertical', updatePeriodMillis: 1800000 },
      { name: 'AzamAyat', label: 'Azam · Seayat hari ini', description: 'Ayat harian dengan terjemahan Indonesia.', minWidth: '250dp', minHeight: '140dp', targetCellWidth: 4, targetCellHeight: 2, resizeMode: 'horizontal|vertical', updatePeriodMillis: 3600000 },
    ] }],
    ['expo-image-picker', { photosPermission: 'Pilih foto untuk kartu story salatmu', cameraPermission: 'Ambil selfie untuk kartu story salatmu' }],
    // Alarm & prayer reminders: exact, custom dhikr sound + vibration.
    ['expo-notifications', { color: '#0B7FC4', defaultChannel: 'alarms-dhikr-v2', sounds: ['./assets/audio/dzikir_alarm.mp3'], enableBackgroundRemoteNotifications: false }],
    '@bacons/apple-targets'],
  extra: {
    backendUrl: process.env.EXPO_PUBLIC_BACKEND_URL,
    systemBlockerIncluded: includeAccessibilityService,
    proOfflinePublicKey,
    eas: { projectId: '319c103f-410c-485c-aae8-4e78612fd974' },
  },
  ios: { ...app.expo.ios, infoPlist: { NSLocationWhenInUseUsageDescription: 'Temukan jadwal salat dan arah kiblat Anda.', NSMotionUsageDescription: 'Azam menggunakan sensor gerak perangkat untuk mengarahkan kompas Kiblat.', NSCameraUsageDescription: 'Ambil selfie untuk kartu story salatmu', NSPhotoLibraryUsageDescription: 'Pilih foto untuk kartu story salatmu' }, entitlements: { 'com.apple.security.application-groups': ['group.com.emergent.qurandaily.fst79v'] } },
  android: { ...app.expo.android, ...(googleServicesFile ? { googleServicesFile } : {}), permissions: ['ACCESS_COARSE_LOCATION', 'ACCESS_FINE_LOCATION', 'POST_NOTIFICATIONS', 'CAMERA', 'READ_MEDIA_IMAGES', 'SCHEDULE_EXACT_ALARM', 'USE_EXACT_ALARM', 'RECEIVE_BOOT_COMPLETED', 'FOREGROUND_SERVICE', 'FOREGROUND_SERVICE_MEDIA_PLAYBACK', 'VIBRATE', 'com.android.alarm.permission.SET_ALARM'] },
};
