const reactNativeConfig = require('@react-native/eslint-config/flat')
const prettierConfig = require('eslint-config-prettier/flat')

module.exports = [
  ...reactNativeConfig,
  {
    ignores: [
      'lib/**',
      'node_modules/**',
      'nitrogen/generated/**',
      'example-app/**',
      'eslint.config.js',
      'react-native.config.js',
    ],
  },
  prettierConfig,
  {
    rules: {
      // GPU usage masks, pixel packing, and base64 encoding are intentionally
      // bitwise-heavy; banning these operators makes the low-level bridge less
      // readable without improving safety.
      'no-bitwise': 'off',
      // Fire-and-forget async frame submission is explicit in the producer.
      'no-void': 'off',
    },
  },
]
