# Servidor de Volta

Servidor opcional para la app Volta: guarda los lugares y viajes de cada persona y los sincroniza entre
sus móviles. Es un solo contenedor y los datos son un archivo SQLite.

## Instalación

Hace falta Docker con Compose. Desde esta carpeta:

```bash
mkdir data
docker compose up -d --build
docker compose logs volta
```

En los registros sale la invitación para crear la primera cuenta, que será la del administrador. La carpeta
`data` tiene que pertenecer al usuario que indica `user` en `docker-compose.yml` (por defecto, el 1000).

| Puerto | Para qué       | Quién debe poder llegar                 |
| ------ | -------------- | --------------------------------------- |
| 8080   | API de la app  | Solo el túnel, que la publica con HTTPS |
| 8081   | Administración | Solo el propio servidor, por SSH        |

### Usar otros puertos

Si el 8080 o el 8081 están ocupados, crea un archivo `.env` junto a `docker-compose.yml` con los que quieras:

```bash
VOLTA_PORT=8090
VOLTA_ADMIN_PORT=8091
```

Al actualizar se conserva. Usa después esos números en lugar del 8080 y el 8081, en el túnel y en el comando de SSH:
`-L 127.0.0.1:8081:127.0.0.1:8091`.

### Con Cloudflare Tunnel

`docker-compose.yml` viene preparado para `cloudflared` instalado en el mismo servidor:

1. En el túnel, dirige el dominio (por ejemplo, `volta.tudominio.com`) a `http://127.0.0.1:8080`. Con la IP del
   servidor en la red de casa no funciona: el puerto solo se abre en el propio servidor.
2. En la app, usa siempre `https://volta.tudominio.com`, también en casa.

`CLIENT_IP_HEADER: 'CF-Connecting-IP'` indica al servidor la dirección de cada persona. Sin eso, todas las visitas
parecen venir del túnel y comparten el límite de intentos fallidos. Si abres el 8080 a otras redes o usas otro
proxy, déjalo en `''`: cualquiera podría falsificar esa cabecera.

No pongas Cloudflare Access delante de este dominio: la app no sabe pasar por su página de entrada.

## Administración

La página no va cifrada, así que solo se abre en el propio servidor. Para entrar desde otro equipo, crea un
túnel SSH y déjalo abierto mientras la uses:

```bash
ssh -N -L 127.0.0.1:8081:127.0.0.1:8081 usuario@ip-del-servidor
```

Después abre `http://localhost:8081` en ese equipo y entra con una cuenta de administrador: puedes invitar,
poner otra contraseña y borrar usuarios. También con órdenes, desde el servidor:

```bash
docker compose exec volta node src/cli.ts invite Ana
docker compose exec volta node src/cli.ts reset-password ana
docker compose exec volta node src/cli.ts backup
```

## Actualizar

Haz antes una copia (ver «Copia de seguridad»): si cambia la versión de los datos, el servidor anterior no podrá
abrirlos. Después, trae el código nuevo y ejecuta `docker compose up -d --build`. La carpeta `data` y el archivo `.env`
no se tocan.

## Copia de seguridad

`backup` deja una copia completa en `data/volta-AAAA-MM-DD.db`, aunque el servidor esté en marcha. No copies
`volta.db` directamente mientras funciona: puede salir incompleta. Para restaurar, con el servidor parado,
borra `volta.db`, `volta.db-wal` y `volta.db-shm`, y deja la copia con el nombre `volta.db`.

## Privacidad

Cada persona solo puede leer lo suyo. Las contraseñas no se pueden leer, pero quien administra la máquina sí
puede abrir el archivo y ver los lugares y viajes de todos.

## Desarrollo

```bash
npm install
npm start           # con los datos en ./data
npm test
npm run typecheck
```

Node ejecuta los `.ts` sin compilar. Las versiones de los datos se controlan en `src/db.ts`.
