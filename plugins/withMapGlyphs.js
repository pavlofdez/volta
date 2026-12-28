// Copia las fuentes del mapa a los assets nativos de Android. MapLibre no sabe usar las fuentes del
// sistema: las lee de `asset://glyphs/...`, así los nombres se ven también sin conexión.
// Pendiente: iOS (añadir la carpeta a los recursos del proyecto Xcode).
const fs = require('fs');
const path = require('path');
const { withDangerousMod } = require('expo/config-plugins');

module.exports = (config) =>
  withDangerousMod(config, [
    'android',
    (cfg) => {
      const { projectRoot, platformProjectRoot } = cfg.modRequest;
      fs.cpSync(
        path.join(projectRoot, 'assets/glyphs'),
        path.join(platformProjectRoot, 'app/src/main/assets/glyphs'),
        { recursive: true },
      );
      return cfg;
    },
  ]);
