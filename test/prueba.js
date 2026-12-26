// Prueba automática: node test/prueba.js (con el servidor corriendo)
const { io } = require('socket.io-client');
const assert = require('assert');
const URL = process.env.URL || 'http://localhost:3000';
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const gente = [];
  for (let i = 1; i <= 31; i++) {
    const s = io(URL, { transports: ['websocket'], forceNew: true });
    const u = { s, priv: [], sala: 0 };
    s.on('en-sala', (x) => (u.sala = x.n));
    s.on('privado', (m) => u.priv.push(m.texto));
    s.on('salas', (x) => (u.salas = x));
    const r = await new Promise((ok) => s.emit('registrar', { nick: 'prueba' + i, edad: 25, sexo: 'X' }, ok));
    assert(r.ok, r.error); u.yo = r.yo; gente.push(u);
  }
  await espera(300);
  assert.strictEqual(gente.filter((u) => u.sala === 1).length, 30);
  assert.strictEqual(gente[30].sala, 2);
  console.log('OK  30 en la sala 1 y el usuario 31 abre la sala 2');

  await new Promise((ok) => gente[0].s.emit('privado', { para: gente[30].yo.id, texto: 'secreto' }, ok));
  await espera(300);
  assert.deepStrictEqual(gente[30].priv, ['secreto']);
  assert(gente.slice(0, 30).every((u) => u.priv.length === 0));
  console.log('OK  el privado entre salas solo le llega al destinatario');

  const dup = io(URL, { forceNew: true });
  const r = await new Promise((ok) => dup.emit('registrar', { nick: 'PRUEBA1', edad: 30 }, ok));
  assert(r.error); const m = await new Promise((ok) => dup.emit('registrar', { nick: 'chavito', edad: 15 }, ok));
  assert(m.error);
  console.log('OK  rechaza nick repetido y menores de 18');

  const recibidos = [];
  gente[2].s.on('mensaje', (m) => (m.tipo === 'media' || m.tipo === 'sticker') && recibidos.push(m.tipo));
  const manda = (mime, datos) => new Promise((ok) => gente[1].s.emit('media', { mime, datos }, ok));
  assert((await manda('image/png', Buffer.from('<script>x</script>'))).error);
  assert((await manda('text/html', Buffer.from('<html>'))).error);
  assert((await manda('image/gif', Buffer.from('GIF89a....'))).ok);
  gente[1].s.emit('sticker', '🇲🇽'); gente[1].s.emit('sticker', '<b>no</b>');
  await espera(300);
  assert.deepStrictEqual(recibidos, ['media', 'sticker']);
  console.log('OK  archivos y stickers llegan; se rechazan tipos falsos');

  if (process.env.ADMIN_KEY) {
    const jefe = io(URL, { forceNew: true });
    let n = 0, fuera = false; jefe.on('mensaje', (m) => m.tipo === 'chat' && n++);
    const j = await new Promise((ok) => jefe.emit('registrar', { nick: '𝓙𝓪𝓲𝓶𝓮', edad: 40, clave: process.env.ADMIN_KEY, degradado: 'arcoiris' }, ok));
    assert(j.ok && j.yo.admin && j.yo.degradado === 'arcoiris');
    await espera(200);
    gente[1].s.emit('admin:expulsar', j.yo.id);
    gente[5].s.on('expulsado', () => (fuera = true));
    jefe.emit('cambiar-sala', 2); await espera(200);
    n = 0; jefe.emit('admin:rafaga', 'hola sala'); await espera(500);
    assert.strictEqual(n, 60);
    jefe.emit('admin:expulsar', gente[5].yo.id); await espera(300);
    assert(fuera && jefe.connected);
    console.log('OK  admin entra con corona, manda ×60 y expulsa; un usuario normal no puede');
    jefe.close(); await espera(200);
  }

  const { censurar, nickGrosero } = require('../filtro');
  assert.strictEqual(censurar('eres un puuutooo, p3ndejo'), 'eres un ********, *******');
  assert.strictEqual(censurar('mi computadora y la disputa'), 'mi computadora y la disputa');
  assert(nickGrosero('el_puto99') && !nickGrosero('Disputado'));
  const rep = await new Promise((ok) => gente[2].s.emit('reportar', { id: gente[3].yo.id, motivo: 'molesta' }, ok));
  assert(rep.ok);
  const html = await (await fetch(URL)).text();
  assert(html.includes('/img/compartir.jpg') && !html.includes('__URL__'));
  console.log('OK  filtro de groserías, reporte y vista previa');

  gente[30].s.close(); await espera(300);
  assert.strictEqual(gente[0].salas.length, 1);
  console.log('OK  la sala extra se cierra al quedar vacía');
  dup.close(); gente.forEach((u) => u.s.close()); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
