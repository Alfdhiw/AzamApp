const { withStringsXml } = require('@expo/config-plugins');

module.exports = function withAzamBilling(config, options = {}) {
  return withStringsXml(config, config => {
    // Public verification key only; never put a private key or service account in an APK.
    const strings = config.modResults.resources.string || [];
    config.modResults.resources.string = strings.filter(item => item.$?.name !== 'azam_pro_public_key');
    config.modResults.resources.string.push({
      $: { name: 'azam_pro_public_key', translatable: 'false' },
      _: String(options.publicKey || '').replace(/\\n/g, '\n'),
    });
    return config;
  });
};
