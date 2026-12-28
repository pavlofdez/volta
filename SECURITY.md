# Seguridad

## Avisar de un fallo

Usa **Report a vulnerability**, en la pestaña [Security](https://github.com/pavlofdez/volta/security) del repositorio. El
aviso es privado. Cuenta qué pasa, cómo repetirlo y qué versión usas. No abras una incidencia pública.

Es un proyecto personal: se responde en cuanto se puede, sin plazo garantizado. Solo se corrige la última versión.

## Qué debes saber si alojas un servidor

- **Publica solo el puerto de la API**, siempre con HTTPS. La administración no va cifrada: entra por SSH, como explica
  [`server/README.md`](server/README.md).
- **`CLIENT_IP_HEADER` solo es de fiar detrás de Cloudflare.** Con otro proxy, déjala en `''`.
- **Los datos y las copias no se guardan cifrados.** Protege la carpeta `data` y el lugar donde guardes las copias.
- **Invita solo a gente de confianza.** El servidor limita lo que guarda cada persona, pero no está pensado para cuentas
  abiertas a cualquiera.
- **Pon un límite de peticiones** a `/api/login` en Cloudflare o en tu proxy. El servidor tiene el suyo, pero un ataque
  desde muchas redes a la vez puede impedir entrar un rato desde conexiones nuevas.
