// Arranca el servidor: la API en un puerto y la administración en otro.
import { serve } from '@hono/node-server';
import { getConnInfo } from '@hono/node-server/conninfo';

import { createAccounts } from './accounts.ts';
import { createAdmin } from './admin.ts';
import { createApi, type Services } from './api.ts';
import { config, databaseFile } from './config.ts';
import { openDatabase } from './db.ts';
import { createItems } from './items.ts';

const db = openDatabase(databaseFile());
const accounts = createAccounts(db);

const remoteAddress: Services['clientIp'] = (c) => getConnInfo(c).remote.address ?? 'desconocida';
const services = { accounts, items: createItems(db) };
const api = createApi({
  ...services,
  clientIp: (c) =>
    (config.clientIpHeader && c.req.header(config.clientIpHeader)) || remoteAddress(c),
});
// A la administración se entra sin pasar por el proxy, así que su cabecera no es de fiar
const admin = createAdmin({ ...services, clientIp: remoteAddress });

const servers = [
  serve({ fetch: api.fetch, port: config.port }),
  serve({ fetch: admin.fetch, port: config.adminPort }),
];
console.log(`Volta: API en el puerto ${config.port}, administración en el ${config.adminPort}`);

if (!accounts.hasAdmin()) {
  // Solo vale la última: las de arranques anteriores siguen en los registros
  for (const invitation of accounts.listInvitations()) {
    if (invitation.is_admin) accounts.deleteInvitation(invitation.code_hash);
  }
  const code = accounts.createInvitation({ note: 'Primer administrador', isAdmin: true });
  console.log(
    `\nTodavía no hay ningún administrador. Crea tu cuenta en la app con esta invitación:\n\n  ${code}\n`,
  );
}

function stop() {
  for (const server of servers) server.close();
  db.close();
  process.exit(0);
}
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
