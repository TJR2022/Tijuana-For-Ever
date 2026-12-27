// Anuncios rentados: se suben desde el panel VIP.
// Con GITHUB_TOKEN se guardan en la rama "anuncios" de tu repositorio y sobreviven reinicios.
const fs = require('fs');
const path = require('path');

const PLANES = { semana: { nombre: 'Semana', precio: 35, dias: 7 }, mes: { nombre: 'Mes', precio: 135, dias: 30 } };
const TOKEN = process.env.GITHUB_TOKEN || '';
const REPO = process.env.GITHUB_REPO || 'TJR2022/Tijuana-For-Ever';
const API = process.env.GITHUB_API || 'https://api.github.com';
const RAMA = 'anuncios';
const LOCAL = process.env.DATOS || path.join(__dirname, 'datos');

let lista = [];
let cifras = { visitas: {}, banners: {} };
let pendiente = false;
let listo = false;
const imagenes = new Map();   // id -> Buffer

async function gh(ruta, opciones = {}) {
  const r = await fetch(`${API}/repos/${REPO}${ruta}`, {
    ...opciones,
    headers: { authorization: `Bearer ${TOKEN}`, accept: 'application/vnd.github+json', 'user-agent': 'sala-tijuana' },
    signal: AbortSignal.timeout(15000),
  });
  if (r.status === 404 && !opciones.method) return null;
  if (!r.ok) throw new Error(`GitHub respondió ${r.status}`);
  return r.json();
}

async function crearRama() {
  if (await gh(`/git/ref/heads/${RAMA}`)) return;
  const repo = await gh('');
  if (!repo) throw new Error('No encuentro el repositorio (revisa el token)');
  const base = await gh(`/git/ref/heads/${repo.default_branch}`);
  await gh('/git/refs', { method: 'POST', body: JSON.stringify({ ref: `refs/heads/${RAMA}`, sha: base.object.sha }) });
}

const leerRemoto = (archivo) => gh(`/contents/datos/${archivo}?ref=${RAMA}`);

async function guardar(archivo, contenido) {
  if (!TOKEN) {
    fs.mkdirSync(LOCAL, { recursive: true });
    return fs.writeFileSync(path.join(LOCAL, archivo), contenido);
  }
  const previo = await leerRemoto(archivo);
  await gh(`/contents/datos/${archivo}`, {
    method: 'PUT',
    body: JSON.stringify({ message: `Anuncios: ${archivo}`, content: contenido.toString('base64'), sha: previo?.sha, branch: RAMA }),
  });
}

async function leer(archivo) {
  if (!TOKEN) {
    const f = path.join(LOCAL, archivo);
    return fs.existsSync(f) ? fs.readFileSync(f) : null;
  }
  const r = await leerRemoto(archivo);
  return r ? Buffer.from(r.content, 'base64') : null;
}

async function cargar() {
  if (listo) return;
  if (TOKEN) await crearRama();
  const json = await leer('anuncios.json');
  const guardados = json ? JSON.parse(json) : [];
  for (const a of guardados) {
    const img = await leer(`${a.id}.jpg`);
    if (img) imagenes.set(a.id, img);
  }
  lista = guardados;
  const previas = await leer('estadisticas.json');
  if (previas) cifras = JSON.parse(previas);
  listo = true;
}

// Los cambios se hacen de uno en uno para que no se pisen entre sí
let cola = Promise.resolve();
const enOrden = (tarea) => {
  const p = cola.then(async () => { await cargar(); return tarea(); });
  cola = p.catch(() => {});
  return p;
};
const guardarLista = (nueva) => guardar('anuncios.json', Buffer.from(JSON.stringify(nueva, null, 2)));
const fecha = (dias) => new Date(Date.now() + dias * 86400000).toLocaleDateString('en-CA', { timeZone: 'America/Tijuana' });

const agregar = ({ datos, titulo, enlace, plan }) => enOrden(async () => {
  if (lista.length >= 20) throw new Error('Hay 20 anuncios: quita alguno primero');
  const id = `a${Date.now()}`;
  const a = { id, titulo, enlace, plan, precio: PLANES[plan].precio, hasta: fecha(PLANES[plan].dias - 1), imagen: `/anuncios/${id}.jpg` };
  await guardar(`${id}.jpg`, datos);
  await guardarLista([...lista, a]);
  imagenes.set(id, datos);
  lista.push(a);
});

const quitar = (id) => enOrden(async () => {
  const nueva = lista.filter((a) => a.id !== id);
  await guardarLista(nueva);
  lista = nueva;
  imagenes.delete(id);
});

// Estadísticas: se acumulan en memoria y se guardan cada 10 minutos
const hoy = () => fecha(0);
const visita = () => enOrden(() => {
  cifras.visitas[hoy()] = (cifras.visitas[hoy()] || 0) + 1;
  Object.keys(cifras.visitas).sort().slice(0, -60).forEach((d) => delete cifras.visitas[d]);
  pendiente = true;
});
const contar = (id, tipo) => enOrden(() => {
  if (!lista.some((a) => a.id === id)) return;
  const b = (cifras.banners[id] ||= { vistas: 0, clics: 0 });
  b[tipo]++;
  pendiente = true;
});
const guardarCifras = () => enOrden(async () => {
  if (!pendiente) return;
  await guardar('estadisticas.json', Buffer.from(JSON.stringify(cifras)));
  pendiente = false;
});
function resumen() {
  const suma = (dias) => Array.from({ length: dias }, (_, i) => cifras.visitas[fecha(-i)] || 0).reduce((x, y) => x + y, 0);
  return { hoy: suma(1), semana: suma(7), mes: suma(30) };
}

module.exports = {
  visita, contar, guardarCifras, resumen,
  PLANES, agregar, quitar,
  todos: () => lista.map((a) => ({ ...a, ...(cifras.banners[a.id] || { vistas: 0, clics: 0 }), vencido: a.hasta < fecha(0) })),
  vigentes: () => lista.filter((a) => a.hasta >= fecha(0)),
  imagen: (id) => imagenes.get(id),
  permanente: () => !!TOKEN,
  iniciar: () => enOrden(() => {}),
};
