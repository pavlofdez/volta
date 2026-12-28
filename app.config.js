// La configuración está en app.json. Aquí solo se distingue la app de desarrollo, para poder tenerla
// instalada a la vez que la normal: tiene otro nombre y otro identificador.
module.exports = ({ config }) => {
  if (process.env.APP_VARIANT !== 'development') return config;
  const id = 'io.github.pavlofdez.volta.dev';
  return {
    ...config,
    name: `${config.name} (desarrollo)`,
    // Lo único que hace es quitar los procesadores de los emuladores, y ahí se prueba esta
    plugins: config.plugins.filter((plugin) => plugin[0] !== 'expo-build-properties'),
    ios: { ...config.ios, bundleIdentifier: id },
    android: {
      ...config.android,
      package: id,
      // React Native lo usa para enseñar avisos mientras se desarrolla
      blockedPermissions: config.android.blockedPermissions.filter(
        (permission) => permission !== 'android.permission.SYSTEM_ALERT_WINDOW',
      ),
    },
  };
};
