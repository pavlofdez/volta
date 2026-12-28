// Configuración por variables de entorno (ver docker-compose.yml).
import fs from 'node:fs';
import path from 'node:path';

const port = (name: string, fallback: number): number => {
  const value = Number(process.env[name] || fallback);
  if (!Number.isInteger(value) || value < 1 || value > 65535) {
    throw new Error(`${name} no es un puerto válido`);
  }
  return value;
};

export const config = {
  dataDir: process.env.DATA_DIR || './data',
  port: port('PORT', 8080),
  adminPort: port('ADMIN_PORT', 8081),
  /** Cabecera en la que el proxy pone la dirección real de quien se conecta. */
  clientIpHeader: process.env.CLIENT_IP_HEADER || null,
};

export function databaseFile(): string {
  try {
    fs.mkdirSync(config.dataDir, { recursive: true });
    fs.accessSync(config.dataDir, fs.constants.W_OK);
  } catch {
    throw new Error(
      `No se puede escribir en la carpeta de datos (${config.dataDir}). Comprueba que pertenece al usuario del contenedor (por defecto, el 1000).`,
    );
  }
  return path.join(config.dataDir, 'volta.db');
}
