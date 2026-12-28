# Volta

App para marcar en un mapa los países, las regiones y las ciudades que has visitado, y apuntar tus viajes. Funciona sin
conexión y sin cuenta. Si quieres sincronizar varios móviles, puedes alojar tu propio servidor.

- **Mapa** de países, regiones y unas 32.000 ciudades, incluido en la app.
- **Pasaporte** con tus países, continentes y porcentajes, que puedes compartir como imagen.
- **Viajes** con fechas, estadísticas y sellos.
- **Copia de seguridad** en un archivo, para guardarla donde quieras.
- **Servidor propio opcional**, con Docker. No hay un servicio central: cada servidor es independiente.

Está en español. De momento solo se distribuye para **Android**; en iOS faltan las fuentes del mapa y probarla.

## Instalar la app

1. Descarga la APK de la [última versión](https://github.com/pavlofdez/volta/releases/latest) en el móvil.
2. Ábrela y permite instalar aplicaciones desde el navegador, si Android lo pide.

La app avisa cuando hay una versión nueva y puede instalarla. Para eso consulta GitHub una vez al día.

## Montar el servidor

Hace falta un equipo con Docker y una forma de publicarlo con HTTPS, como Cloudflare Tunnel. Los pasos están en
[`server/README.md`](server/README.md). Después, en la app: Configuración > Servidor y cuenta.

## Privacidad

- Sin servidor, tus lugares y viajes no salen del móvil, salvo que los compartas o exportes. Tampoco entran en la copia
  automática de Android: **si desinstalas la app sin exportar antes una copia, se pierden**.
- Con servidor, quien lo administra puede leer lo que guardas en él. Usa solo servidores de gente de confianza.
- La app no lleva publicidad ni estadísticas de uso.

## Desarrollo

Requisitos: Node.js 22 y Android Studio, o un móvil Android con depuración USB. Para iOS, macOS con Xcode.

```bash
npm install
npm run android        # compila e instala la app de desarrollo (la primera vez tarda)
npm start              # arranca Metro para la app ya instalada
```

MapLibre trae código nativo, así que **no funciona en Expo Go**.

Para compilar tu propia versión con EAS, cambia en `app.json` y `app.config.js` los identificadores
(`io.github.pavlofdez.volta`), y en `app.json` también `owner` y `extra.eas.projectId`. Para que busque tus versiones y no
estas, cambia `REPOSITORY` en `src/features/updates/releases.ts`.

| Comando                | Qué hace                                              |
| ---------------------- | ----------------------------------------------------- |
| `npm test`             | Tests (incluida la validación de los datos generados) |
| `npm run typecheck`    | Comprobación de tipos con TypeScript                  |
| `npm run lint`         | ESLint                                                |
| `npm run format`       | Prettier                                              |
| `npm run data:build`   | Regenera los datos geográficos y las ciudades         |
| `npm run cities:build` | Regenera solo las ciudades                            |

```
src/
  app/              Pantallas (Expo Router)
  features/         Mapa, pasaporte, viajes, sincronización, actualizaciones...
  data/generated/   Catálogo generado por los scripts (no editar a mano)
  store/            Estado de la app
  db/               Datos guardados en el móvil (SQLite)
assets/geo/         Mapas generados
scripts/data/       Scripts que generan los mapas y las ciudades
server/             Servidor opcional
```

### Datos geográficos

`npm run data:build` descarga las fuentes, las simplifica con mapshaper y genera los archivos.

- **Países:** ISO 3166-1 alfa-3 (`ESP`). Cuando no existe, el código de Natural Earth (`KOS`).
- **Regiones:** ISO 3166-2 (`ES-AN`). Donde las de Natural Earth son demasiado pequeñas se agrupan: España en comunidades,
  Reino Unido en naciones... Ver `REGION_GROUPS` en `scripts/data/config.mjs`.

## Próximos pasos

- Amigos: comparar mapas solo con quien aceptes.
- Versión para iOS.
- Reino Unido como cuatro países.

## Seguridad

Para avisar de un fallo de seguridad, sigue [`SECURITY.md`](SECURITY.md). No abras una incidencia pública.

## Licencia y créditos

El código tiene licencia [AGPL-3.0](LICENSE): puedes usarlo y cambiarlo, y si ofreces una versión modificada, también por
internet, tienes que publicar su código.

- Mapas: [Natural Earth](https://www.naturalearthdata.com/), de dominio público.
- Ciudades: [GeoNames](https://www.geonames.org/), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- Letras del mapa: [Noto Sans](https://fonts.google.com/noto), [OFL](assets/glyphs/OFL.txt).
- Contraseñas comunes: [SecLists](https://github.com/danielmiessler/SecLists), MIT.
