/**
 * Phase 2E: Metro configuration for the trial app only (use with `--config`, see README.md).
 *
 * The native shell asks Metro for "/index.bundle". This config rewrites that request to the trial entry, so a DEBUG trial
 * build can load it from Metro without changing the application's index.js or its metro.config.js.
 */
const path = require('path');
const { getDefaultConfig, mergeConfig } = require('@react-native/metro-config');

const projectRoot = path.resolve(__dirname, '..', '..', '..');

module.exports = mergeConfig(getDefaultConfig(projectRoot), {
  projectRoot,
  server: {
    rewriteRequestUrl: url => url.replace(/^\/index\.bundle/, '/src/dev/decoderTrial/index.bundle'),
  },
});
