const { withAndroidManifest } = require('@expo/config-plugins');

module.exports = function withAzamBlocker(config) {
  return withAndroidManifest(config, (config) => {
    const manifest = config.modResults.manifest;
    const permissions = manifest['uses-permission'] || [];
    const name = 'android.permission.BIND_ACCESSIBILITY_SERVICE';
    if (!permissions.some((permission) => permission.$?.['android:name'] === name)) {
      permissions.push({ $: { 'android:name': name } });
    }
    manifest['uses-permission'] = permissions;
    return config;
  });
};
