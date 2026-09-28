const { withAndroidManifest } = require('@expo/config-plugins');

module.exports = function withAzamBlocker(config, options = {}) {
  return withAndroidManifest(config, (config) => {
    const manifest = config.modResults.manifest;
    const name = 'android.permission.BIND_ACCESSIBILITY_SERVICE';
    // This is a signature/system permission the Android system holds to bind an
    // AccessibilityService. Apps must declare it on the <service>, not request it
    // as a <uses-permission>. The optional service entry is added below.
    manifest['uses-permission'] = (manifest['uses-permission'] || []).filter(
      (permission) => permission.$?.['android:name'] !== name,
    );

    const application = manifest.application?.[0];
    if (!application) return config;

    const serviceName = 'com.azam.blocker.AzamAccessibilityService';
    const services = (application.service || []).filter((service) =>
      ![serviceName, '.AzamAccessibilityService'].includes(service.$?.['android:name']),
    );

    if (options.includeAccessibilityService !== false) {
      services.push({
        $: {
          'android:name': serviceName,
          'android:label': '@string/azam_accessibility_service_name',
          'android:permission': name,
          'android:exported': 'true',
          'android:stopWithTask': 'false',
        },
        'intent-filter': [{
          action: [{ $: { 'android:name': 'android.accessibilityservice.AccessibilityService' } }],
        }],
        'meta-data': [{
          $: {
            'android:name': 'android.accessibilityservice',
            'android:resource': '@xml/azam_accessibility_service_config',
          },
        }],
      });
    }

    application.service = services;
    return config;
  });
};
