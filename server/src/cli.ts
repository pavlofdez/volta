// Órdenes para el administrador: docker compose exec volta node src/cli.ts <orden>
import path from 'node:path';

import { createAccounts } from './accounts.ts';
import { config, databaseFile } from './config.ts';
import { openDatabase } from './db.ts';

const HELP = `Órdenes:
  invite [nombre]        Crea una invitación
  invite-admin [nombre]  Crea una invitación de administrador
  reset-password <user>  Pone una contraseña nueva y cierra sus sesiones
  backup [archivo]       Copia la base de datos, también con el servidor en marcha`;

const [command, argument] = process.argv.slice(2);
const db = openDatabase(databaseFile());
const accounts = createAccounts(db);

switch (command) {
  case 'invite':
  case 'invite-admin':
    console.log(accounts.createInvitation({ note: argument, isAdmin: command === 'invite-admin' }));
    break;
  case 'reset-password': {
    const user = accounts.findUser(argument ?? '');
    if (user) {
      console.log(await accounts.resetPassword(user.id));
    } else {
      console.error('No existe ese usuario');
      process.exitCode = 1;
    }
    break;
  }
  case 'backup': {
    const name = `volta-${new Date().toISOString().slice(0, 10)}.db`;
    const file = argument ?? path.join(config.dataDir, name);
    await db.backup(file);
    console.log(file);
    break;
  }
  default:
    console.log(HELP);
    process.exitCode = command ? 1 : 0;
}
db.close();
