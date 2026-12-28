// Página de administración. Va en otro puerto para no publicarla en internet. No enseña los lugares,
// los viajes ni las amistades de nadie.
import { type Context, Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { csrf } from 'hono/csrf';
import { createMiddleware } from 'hono/factory';
import { html } from 'hono/html';
import { secureHeaders } from 'hono/secure-headers';

import { AccountError, type User, type VerifiedUser } from './accounts.ts';
import { checkLogin, createDoor, type Services } from './api.ts';

const COOKIE = 'volta_admin';
const MESSAGES: Record<string, string> = {
  wrong_credentials: 'El usuario o la contraseña no son correctos.',
  not_admin: 'Esa cuenta no es de administrador.',
  too_many_attempts: 'Demasiados intentos. Espera 15 minutos.',
  busy: 'El servidor está ocupado. Inténtalo dentro de un momento.',
  last_admin: 'No se puede borrar al único administrador.',
};

const STYLE = `
  :root { color-scheme: light dark; font: 16px/1.5 system-ui, sans-serif; }
  body { max-width: 46rem; margin: 0 auto; padding: 1.5rem 1rem 3rem; }
  h1 { font-size: 1.5rem; } h2 { margin-top: 2.5rem; font-size: 1.15rem; }
  table { width: 100%; border-collapse: collapse; }
  th, td { padding: .6rem .4rem; text-align: left; border-bottom: 1px solid #8884; }
  td:last-child { text-align: right; }
  form { display: inline; } .stack { display: grid; gap: .8rem; max-width: 22rem; }
  .bar { display: flex; flex-wrap: wrap; gap: .8rem; align-items: center; }
  input, button { font: inherit; padding: .5rem .7rem; border-radius: .5rem; border: 1px solid #8888; }
  input[type=text], input[type=password] { width: 100%; box-sizing: border-box; }
  .bar input[type=text] { width: 14rem; } button { cursor: pointer; }
  .notice { padding: .9rem 1rem; border-radius: .5rem; background: #2f80ed22; overflow-wrap: anywhere; }
  .error { background: #e8505b22; } code { font-size: 1.1rem; user-select: all; }
  .muted { opacity: .75; } summary { cursor: pointer; }
`;

const page = (title: string, content: unknown) =>
  html`<!doctype html>
    <html lang="es">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>${title}</title>
        <link rel="stylesheet" href="/style.css" />
      </head>
      <body>
        <h1>${title}</h1>
        ${content}
      </body>
    </html>`;

const formatDate = (time: number) => new Date(time).toISOString().slice(0, 10);

type Env = { Variables: { admin: User } };

export function createAdmin(services: Services) {
  const { accounts, clientIp, now } = services;
  const door = createDoor(now);
  const app = new Hono<Env>();
  app.use(
    secureHeaders({
      contentSecurityPolicy: {
        defaultSrc: ["'none'"],
        styleSrc: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
        baseUri: ["'none'"],
      },
    }),
  );
  app.use(csrf());
  app.use(bodyLimit({ maxSize: 10_000 }));
  app.use(async (c, next) => {
    await next();
    c.header('Cache-Control', 'no-store');
  });

  const loginPage = (error?: string) =>
    page(
      'Volta: administración',
      html`${error && html`<p class="notice error" role="alert">${MESSAGES[error] ?? error}</p>`}
        <form method="post" action="/login" class="stack">
          <label
            >Usuario
            <input
              type="text"
              name="username"
              autocomplete="username"
              autocapitalize="none"
              required
              autofocus
          /></label>
          <label
            >Contraseña
            <input type="password" name="password" autocomplete="current-password" required
          /></label>
          <button>Entrar</button>
        </form>`,
    );

  const homePage = (admin: User, notice?: unknown) => {
    const users = accounts.listUsers();
    const invitations = accounts.listInvitations();
    return page(
      'Volta: administración',
      html`${notice}
        <h2>Invitar a alguien</h2>
        <form method="post" action="/invitations" class="bar">
          <input
            type="text"
            name="note"
            maxlength="100"
            placeholder="Para quién es"
            aria-label="Para quién es"
          />
          <label><input type="checkbox" name="admin" value="1" /> Administrador</label>
          <button>Crear invitación</button>
        </form>
        ${
          invitations.length > 0 &&
          html`<h2>Invitaciones sin usar</h2>
            <table>
              <tr>
                <th>Para</th>
                <th>Caduca</th>
                <th></th>
              </tr>
              ${invitations.map(
                (i) =>
                  html`<tr>
                    <td>${i.note || 'Sin nombre'}${i.is_admin ? ' (administrador)' : ''}</td>
                    <td>${formatDate(i.expires_at)}</td>
                    <td>
                      <form method="post" action="/invitations/${i.code_hash}/delete">
                        <button>Anular</button>
                      </form>
                    </td>
                  </tr>`,
              )}
            </table>`
        }
        <h2>Usuarios</h2>
        <table>
          <tr>
            <th>Usuario</th>
            <th>Último uso</th>
            <th></th>
          </tr>
          ${users.map(
            (u) =>
              html`<tr>
                <td>${u.username}${u.is_admin ? ' (administrador)' : ''}</td>
                <td>${u.last_used_at ? formatDate(u.last_used_at) : 'Sin sesión abierta'}</td>
                <td>
                  ${
                    u.id === admin.id
                      ? html`<span class="muted">Tú</span>`
                      : html`<details>
                          <summary>Gestionar</summary>
                          <form method="post" action="/users/${u.id}/password">
                            <button>Nueva contraseña</button>
                          </form>
                          <form method="post" action="/users/${u.id}/delete">
                            <button>Borrar usuario y sus datos</button>
                          </form>
                        </details>`
                  }
                </td>
              </tr>`,
          )}
        </table>
        <h2>Sesión</h2>
        <form method="post" action="/logout">
          <button>Cerrar sesión de ${admin.username}</button>
        </form>`,
    );
  };

  app.onError((error, c) => {
    if (error instanceof AccountError) {
      return c.html(
        page(
          'Volta: administración',
          html`<p class="notice error" role="alert">${MESSAGES[error.code] ?? error.code}</p>
            <p><a href="/">Volver</a></p>`,
        ),
        error.status,
      );
    }
    if ('getResponse' in error) return (error as { getResponse: () => Response }).getResponse();
    console.error(error);
    return c.text('Error interno. Mira los registros del servidor.', 500);
  });

  app.get('/style.css', (c) => c.body(STYLE, 200, { 'Content-Type': 'text/css; charset=utf-8' }));

  app.post('/login', async (c) => {
    const form = await c.req.formData();
    const [username, password] = [String(form.get('username')), String(form.get('password'))];
    let user: VerifiedUser | null;
    let token = '';
    try {
      user = await checkLogin(services, door, clientIp(c), username, password);
      if (user?.isAdmin) token = accounts.createSession(user, 'admin');
    } catch (error) {
      if (error instanceof AccountError) return c.html(loginPage(error.code), error.status);
      throw error;
    }
    if (!user) return c.html(loginPage('too_many_attempts'), 429);
    if (!user.isAdmin) return c.html(loginPage('not_admin'), 403);
    setCookie(c, COOKIE, token, {
      httpOnly: true,
      sameSite: 'Strict',
      path: '/',
    });
    return c.redirect('/', 303);
  });

  const requireAdmin = createMiddleware<Env>(async (c, next) => {
    const token = getCookie(c, COOKIE);
    const user = token ? accounts.userOfSession(token, 'admin') : null;
    if (!user?.isAdmin) {
      return c.req.method === 'GET' ? c.html(loginPage()) : c.redirect('/', 303);
    }
    c.set('admin', user);
    await next();
  });
  app.use(requireAdmin);

  app.get('/', (c) => c.html(homePage(c.get('admin'))));

  app.post('/logout', (c) => {
    accounts.deleteSession(getCookie(c, COOKIE)!);
    deleteCookie(c, COOKIE, { path: '/' });
    return c.redirect('/', 303);
  });

  app.post('/invitations', async (c) => {
    const form = await c.req.formData();
    const code = accounts.createInvitation({
      note: String(form.get('note') ?? '').trim(),
      isAdmin: form.get('admin') === '1',
    });
    return c.html(
      homePage(
        c.get('admin'),
        html`<p class="notice" role="status">
          Código de invitación: <code>${code}</code><br />Cópialo ahora, no se vuelve a mostrar.
          Sirve una vez y caduca en 7 días.
        </p>`,
      ),
    );
  });

  app.post('/invitations/:hash/delete', (c) => {
    accounts.deleteInvitation(c.req.param('hash'));
    return c.redirect('/', 303);
  });

  const targetUser = (c: Context<Env>) => {
    const target = accounts.listUsers().find((u) => u.id === c.req.param('id'));
    // Lo propio se cambia desde la app, donde se pide la contraseña
    return target && target.id !== c.get('admin').id ? target : null;
  };

  app.post('/users/:id/password', async (c) => {
    const target = targetUser(c);
    if (!target) return c.redirect('/', 303);
    const password = await accounts.resetPassword(target.id);
    return c.html(
      homePage(
        c.get('admin'),
        html`<p class="notice" role="status">
          Nueva contraseña de ${target.username}: <code>${password}</code><br />Cópiala ahora, no se
          vuelve a mostrar. Se ha cerrado su sesión en todos sus móviles.
        </p>`,
      ),
    );
  });

  app.post('/users/:id/delete', async (c) => {
    const target = targetUser(c);
    if (!target) return c.redirect('/', 303);
    const form = await c.req.formData();
    if (form.get('confirm') !== '1') {
      return c.html(
        page(
          `¿Borrar a ${target.username}?`,
          html`<p>
              Se borran su cuenta y todo lo que tiene guardado en el servidor. No se puede deshacer.
              Lo que haya en su móvil se queda.
            </p>
            <div class="bar">
              <form method="post" action="/users/${target.id}/delete">
                <input type="hidden" name="confirm" value="1" /><button>Borrar</button>
              </form>
              <a href="/">Cancelar</a>
            </div>`,
        ),
      );
    }
    accounts.deleteUser(target.id);
    return c.redirect('/', 303);
  });

  return app;
}
