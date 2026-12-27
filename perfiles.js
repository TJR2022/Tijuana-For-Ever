// Perfiles de usuario. Se guardan en Supabase (tabla en supabase.sql).
// En tu computadora, sin Supabase, se guardan en datos/perfiles.json
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { promisify } = require('util');
const scrypt = promisify(crypto.scrypt);

const URL_SB = (process.env.SUPABASE_URL || '').trim().replace(/\/(rest\/v1)?\/?$/, '');
const KEY = (process.env.SUPABASE_KEY || '').trim();
const enNube = !!(URL_SB && KEY);
const disponible = enNube || !process.env.RENDER;   // en Render no hay disco permanente
const SECRETO = process.env.SESSION_SECRET || (KEY ? crypto.createHash('sha256').update(KEY).digest('hex') : crypto.randomBytes(32).toString('hex'));
const ARCHIVO = path.join(process.env.DATOS || path.join(__dirname, 'datos'), 'perfiles.json');

const clave = (nick) => String(nick).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

async function sb(consulta, metodo = 'GET', cuerpo) {
  const headers = { apikey: KEY, 'content-type': 'application/json', prefer: 'return=representation' };
  if (KEY.startsWith('eyJ')) headers.authorization = `Bearer ${KEY}`;
  const r = await fetch(`${URL_SB}/rest/v1/perfiles${consulta}`, { method: metodo, headers, body: cuerpo && JSON.stringify(cuerpo), signal: AbortSignal.timeout(10000) });
  if (r.status === 409) throw new Error('Ese nick ya está registrado.');
  if (!r.ok) {
    console.error('Supabase', r.status, await r.text());
    throw new Error('La base de datos no respondió. Intenta más tarde.');
  }
  return r.json();
}

const leerLocal = () => (fs.existsSync(ARCHIVO) ? JSON.parse(fs.readFileSync(ARCHIVO, 'utf8')) : {});
const escribirLocal = (t) => { fs.mkdirSync(path.dirname(ARCHIVO), { recursive: true }); fs.writeFileSync(ARCHIVO, JSON.stringify(t)); };
const filtro = (k) => `?clave=eq.${encodeURIComponent(k)}`;

async function buscar(k) {
  if (!disponible) return null;
  if (enNube) return (await sb(filtro(k)))[0] || null;
  const t = leerLocal();
  return Object.hasOwn(t, k) ? t[k] : null;
}
async function cambiar(k, datos) {
  if (enNube) return sb(filtro(k), 'PATCH', datos);
  const t = leerLocal();
  if (Object.hasOwn(t, k)) { Object.assign(t[k], datos); escribirLocal(t); }
}
async function borrar(k) {
  if (enNube) return sb(filtro(k), 'DELETE');
  const t = leerLocal(); delete t[k]; escribirLocal(t);
}

const cifrar = async (password, sal) => (await scrypt(password, sal, 64)).toString('hex');

async function crear(nick, password) {
  if (password.length < 8 || password.length > 100) throw new Error('La contraseña necesita de 8 a 100 caracteres.');
  const k = clave(nick);
  if (await buscar(k)) throw new Error('Ese nick ya está registrado.');
  const sal = crypto.randomBytes(16).toString('hex');
  const p = { clave: k, nick, sal, hash: await cifrar(password, sal), bio: '', ciudad: '', foto: null, suspendido: false, version: 1, creado: new Date().toISOString() };
  if (enNube) await sb('', 'POST', p);
  else { const t = leerLocal(); t[k] = p; escribirLocal(t); }
  return p;
}

async function entrar(nick, password) {
  const p = await buscar(clave(nick));
  const hash = await cifrar(password.slice(0, 100), p?.sal || 'nadie');
  if (!p || !crypto.timingSafeEqual(Buffer.from(hash), Buffer.from(p.hash))) throw new Error('Nick o contraseña incorrectos.');
  return p;
}

// Sesión recordada: texto firmado que caduca en 30 días
const firma = (t) => crypto.createHmac('sha256', SECRETO).update(t).digest('base64url');
function sesion(p) {
  const t = Buffer.from(JSON.stringify([p.clave, p.creado, Date.now() + 30 * 86400000])).toString('base64url');
  return `${t}.${firma(t)}`;
}
async function deSesion(token) {
  const [t, f] = String(token).split('.');
  if (!t || f !== firma(t)) throw new Error('Tu sesión caducó, entra con tu contraseña.');
  const [k, creado, vence] = JSON.parse(Buffer.from(t, 'base64url'));
  const p = await buscar(k);
  if (!p || vence < Date.now() || Date.parse(p.creado) !== Date.parse(creado)) throw new Error('Tu sesión caducó, entra con tu contraseña.');
  return p;
}

const urlFoto = (p) => (p.foto ? `/foto/${encodeURIComponent(p.clave)}?v=${p.version}` : null);
const ficha = (p) => ({ clave: p.clave, nick: p.nick, bio: p.bio, ciudad: p.ciudad, foto: urlFoto(p), creado: p.creado, suspendido: p.suspendido });

module.exports = { disponible, enNube, clave, buscar, cambiar, borrar, crear, entrar, sesion, deSesion, ficha, urlFoto };
