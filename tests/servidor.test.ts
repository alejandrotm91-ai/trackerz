import test from 'node:test';
import assert from 'node:assert/strict';
import app from '../src/worker/index';
import { d1 } from './ayuda';

// Claves inventadas: solo existen en estas pruebas
function servidor() {
  const db = d1();
  const env: any = { DB: db, SESSION_SECRET: 'secreto-de-prueba-secreto-de-prueba', ADMIN_PASSWORD: 'clave-a', APP_PASSWORD: 'clave-v' };
  const espera: Promise<unknown>[] = [];
  const ctx: any = { waitUntil: (p: Promise<unknown>) => espera.push(p), passThroughOnException() {} };
  const pedir = (ruta: string, cookie = '', o: RequestInit = {}) =>
    app.request(ruta, { ...o, headers: { ...(o.headers as any), ...(cookie ? { cookie } : {}) } }, env, ctx) as Promise<Response>;
  const entrar = async (username: string, password: string) => {
    const r = await pedir('/api/auth/login', '', { method: 'POST', body: JSON.stringify({ username, password }) });
    return { r, cuerpo: await r.json() as any, cookie: (r.headers.get('set-cookie') || '').split(';')[0] };
  };
  const put = (ruta: string, cookie: string, body: string) => pedir(ruta, cookie, { method: 'PUT', body });
  const post = (ruta: string, cookie: string, body = '{}') => pedir(ruta, cookie, { method: 'POST', body });
  return { db, env, pedir, entrar, put, post, espera };
}
const estado = async (p: Promise<Response>) => (await p).status;

test('Entrada: roles, usuario en minúsculas y claves incorrectas', async () => {
  const s = servidor();
  const v = await s.entrar(' VISITOR ', 'clave-v');
  assert.deepEqual(v.cuerpo, { username: 'visitor', role: 'viewer' });
  assert.deepEqual(await (await s.pedir('/api/auth/me', v.cookie)).json(), v.cuerpo);
  assert.equal((await s.entrar('visitor', 'clave-a')).r.status, 401);
  assert.equal((await s.entrar('otra', 'clave-v')).r.status, 401);
  assert.equal(await estado(s.pedir('/api/cloud/master/active')), 401);
  assert.equal(await estado(s.put('/api/docs/x', v.cookie, '{}')), 403);
});

test('Entrada: tope de intentos', async () => {
  const s = servidor();
  for (let i = 0; i < 10; i++) assert.equal((await s.entrar('visitor', 'mala')).r.status, 401);
  assert.equal((await s.entrar('visitor', 'clave-v')).r.status, 429);
  assert.equal((await s.entrar('admin', 'clave-a')).r.status, 200);
});

test('Sesión: salir anula la cookie copiada sin cerrar las demás', async () => {
  const s = servidor();
  const [uno, dos] = [await s.entrar('visitor', 'clave-v'), await s.entrar('visitor', 'clave-v')];
  assert.equal(await estado(s.post('/api/auth/logout', uno.cookie)), 200);
  assert.equal(await estado(s.pedir('/api/auth/me', uno.cookie)), 401);
  assert.equal(await estado(s.pedir('/api/cloud/master/versiones', uno.cookie)), 401);
  assert.equal(await estado(s.pedir('/api/auth/me', dos.cookie)), 200);
  const a = await s.entrar('admin', 'clave-a');
  const fila = s.db.sql.prepare("SELECT key FROM kv_docs WHERE key LIKE 'sesion_%'").get() as any;
  assert.equal(await estado(s.pedir(`/api/docs/${fila.key}`, a.cookie)), 400);
  // Vencida la cookie, la anotación se borra al entrar
  s.db.sql.exec("UPDATE kv_docs SET updated_at = '2020-01-01T00:00:00.000Z' WHERE key LIKE 'sesion_%'");
  await s.entrar('admin', 'clave-a');
  await Promise.all(s.espera);
  assert.equal(s.db.sql.prepare("SELECT key FROM kv_docs WHERE key LIKE 'sesion_%'").get(), undefined);
});

test('Sesión: cambiar la contraseña cierra las sesiones de ese usuario y no las del otro', async () => {
  const s = servidor();
  const a = await s.entrar('admin', 'clave-a'), v = await s.entrar('visitor', 'clave-v');
  s.env.APP_PASSWORD = 'clave-nueva';
  assert.equal(await estado(s.pedir('/api/auth/me', v.cookie)), 401);
  assert.equal(await estado(s.pedir('/api/auth/me', a.cookie)), 200);
});

test('Planes: se conservan los tres últimos y se puede volver a uno', async () => {
  const s = servidor();
  const { cookie } = await s.entrar('admin', 'clave-a');
  const v = await s.entrar('visitor', 'clave-v');
  const publicar = async (kind: string, id: string) => {
    assert.equal(await estado(s.put(`/api/cloud/${kind}/${id}/datos/0`, cookie, JSON.stringify([id]))), 200);
    assert.equal(await estado(s.post(`/api/cloud/${kind}/${id}/commit`, cookie, JSON.stringify({ nombre: id }))), 200);
    await new Promise(r => setTimeout(r, 3));
  };
  await publicar('personal', 'otro');
  await s.put('/api/cloud/master/huerfano/datos/0', cookie, '[1]'); // subida que nunca se confirmó
  for (const id of ['p1', 'p2', 'p3', 'p4']) await publicar('master', id);
  const versiones = async () => (await (await s.pedir('/api/cloud/master/versiones', cookie)).json() as any[]).map(x => x.id);
  assert.deepEqual(await versiones(), ['p4', 'p3', 'p2']);
  const trozos = (s.db.sql.prepare("SELECT plan_id FROM cloud_chunks WHERE kind = 'master' ORDER BY plan_id").all() as any[]).map(x => x.plan_id);
  assert.deepEqual(trozos, ['p2', 'p3', 'p4']);
  assert.equal(await estado(s.pedir('/api/cloud/personal/active', v.cookie)), 200);
  // Volver a p2
  assert.equal(await estado(s.post('/api/cloud/master/p2/restaurar', v.cookie)), 403);
  assert.equal(await estado(s.post('/api/cloud/master/p1/restaurar', cookie)), 404);
  assert.equal(await estado(s.post('/api/cloud/master/p2/restaurar', cookie)), 200);
  assert.equal((await (await s.pedir('/api/cloud/master/active', v.cookie)).json() as any).id, 'p2');
  assert.deepEqual(await (await s.pedir('/api/cloud/master/p2/datos', v.cookie)).json(), [['p2']]);
});

test('Envíos: lo que no es JSON se rechaza y no deja nada guardado', async () => {
  const s = servidor();
  const { cookie } = await s.entrar('admin', 'clave-a');
  for (const malo of ['hola', '{"a":', '1],[2', '[1,2']) {
    assert.equal(await estado(s.put('/api/cloud/master/p/datos/0', cookie, malo)), 400);
    assert.equal(await estado(s.put('/api/docs/doc', cookie, malo)), 400);
    assert.equal(await estado(s.post('/api/cloud/master/p/commit', cookie, malo)), 400);
  }
  assert.equal(await estado(s.post('/api/cloud/master/p/commit', cookie, '[1]')), 400); // los metadatos son un objeto
  assert.equal((s.db.sql.prepare('SELECT (SELECT count(*) FROM cloud_plans) + (SELECT count(*) FROM cloud_chunks) AS n').get() as any).n, 0);
  assert.equal(await estado(s.put('/api/docs/doc', cookie, '{"ñ":"₃"}')), 200);
  assert.equal(await (await s.pedir('/api/docs/doc', cookie)).text(), '{"ñ":"₃"}');
});

test('Notas de campo: las crea cualquiera, las borra su autor o el admin y las atiende el admin', async () => {
  const s = servidor();
  const a = await s.entrar('admin', 'clave-a'), v = await s.entrar('visitor', 'clave-v');
  const nota = { clave: 'X1', estado: 'Completed', cantidad: 2 };
  const crear = async (c: string) => await (await s.post('/api/notas-campo', c, JSON.stringify(nota))).json() as any;
  const deA = await crear(a.cookie), deV = await crear(v.cookie);
  await s.put('/api/prefs/algo', v.cookie, '{}'); // otra fila de la misma tabla: no sale en la lista
  assert.equal((await (await s.pedir('/api/notas-campo', v.cookie)).json() as any[]).length, 2);
  assert.equal(await estado(s.pedir(`/api/notas-campo/${deA.id}`, v.cookie, { method: 'DELETE' })), 403);
  assert.equal(await estado(s.pedir(`/api/notas-campo/${deV.id}`, v.cookie, { method: 'PATCH', body: '{"atendida":true}' })), 403);
  assert.equal(await estado(s.pedir(`/api/notas-campo/${deV.id}`, v.cookie, { method: 'DELETE' })), 200);
});

test('Errores internos: el detalle solo lo ve el admin', async () => {
  const s = servidor();
  const a = await s.entrar('admin', 'clave-a'), v = await s.entrar('visitor', 'clave-v');
  s.db.sql.exec('DROP TABLE gestiona_docs');
  const error = async (c: string) => { const r = await s.pedir('/api/gestiona', c); return [r.status, ((await r.json()) as any).error]; };
  const callar = console.error; console.error = () => {};
  try {
    assert.match((await error(a.cookie))[1], /gestiona_docs/);
    const [st, m] = await error(v.cookie);
    assert.equal(st, 500); assert.doesNotMatch(m, /gestiona_docs/);
  } finally { console.error = callar; }
});
