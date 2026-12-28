// Configuración de ESLint (flat config) basada en la de Expo + Prettier
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');
const prettierConfig = require('eslint-config-prettier');
const globals = require('globals');

module.exports = defineConfig([
  expoConfig,
  prettierConfig,
  {
    // Los scripts del pipeline de datos y el servidor se ejecutan con Node, no en la app
    files: ['scripts/**/*.mjs', 'server/**/*.ts'],
    languageOptions: { globals: globals.node },
  },
  {
    ignores: ['dist/*', 'android/*', 'ios/*', 'scripts/data/.cache/*', 'assets/geo/*'],
  },
]);
