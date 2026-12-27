// Carrusel de anuncios. Se configura en banners.json (no hace falta tocar este archivo)
let relojBanner;
async function cargarBanners() {
  let config, rentados = { planes: {}, anuncios: [] };
  try { config = await (await fetch('banners.json', { cache: 'no-store' })).json(); }
  catch { return console.warn('No pude leer banners.json: revisa comas y comillas'); }

  try { rentados = await (await fetch('/api/anuncios', { cache: 'no-store' })).json(); } catch {}
  const precios = Object.values(rentados.planes).map((p) => `${p.nombre} $${p.precio}`).join(' · ');
  // Se limpia lo anterior para poder refrescar sin recargar la página
  clearInterval(relojBanner);
  document.querySelectorAll('#carrusel .anuncio, #puntos button').forEach((x) => x.remove());
  document.querySelector('#carrusel .titulo').classList.add('activa');

  const seguro = (url) => /^(https?:\/\/|mailto:|tel:)/i.test(url || '');
  const hoy = new Date().toLocaleDateString('en-CA');   // AAAA-MM-DD
  const vigentes = [...rentados.anuncios, ...(config.anuncios || [])].filter((a) => !a.hasta || a.hasta >= hoy);

  vigentes.forEach((a) => {
    const enlace = a.contacto ? config.contacto : a.enlace;
    const lamina = el(seguro(enlace) ? 'a' : 'button', { className: 'lamina anuncio' });
    if (seguro(enlace)) Object.assign(lamina, { href: enlace, target: '_blank', rel: 'noopener sponsored' });
    else {
      lamina.type = 'button';
      if (a.contacto) lamina.onclick = () => aviso('Para anunciarte, manda un privado al administrador 👑');
    }
    if (a.imagen) lamina.append(el('img', { src: a.imagen, alt: a.titulo || 'Anuncio' }));
    else lamina.append(el('strong', { textContent: a.titulo || '' }), el('span', { textContent: a.contacto && precios ? `${precios} MXN. Toca aquí` : a.texto || '' }));
    lamina.append(el('small', { textContent: 'Anuncio' }));
    if (a.id) {
      lamina.dataset.id = a.id;
      lamina.addEventListener('click', () => socket.emit('banner', { id: a.id, tipo: 'clic' }));
    }
    document.querySelector('#carrusel').insertBefore(lamina, document.querySelector('#puntos'));
  });

  const laminas = [...document.querySelectorAll('#carrusel .lamina')];
  if (laminas.length < 2) return;
  let actual = 0, pausa = false;
  const puntos = laminas.map((_, i) => el('button', { type: 'button', title: 'Ver ' + (i + 1), onclick: () => mostrar(i) }));
  document.querySelector('#puntos').append(...puntos);
  function mostrar(i) {
    actual = i;
    const id = laminas[i].dataset.id;
    if (id && !document.querySelector('#chat').hidden && !document.hidden) socket.emit('banner', { id, tipo: 'vista' });
    laminas.forEach((l, k) => l.classList.toggle('activa', k === i));
    puntos.forEach((p, k) => p.classList.toggle('activa', k === i));
  }
  const caja = document.querySelector('#carrusel');
  caja.onmouseenter = () => (pausa = true);
  caja.onmouseleave = () => (pausa = false);
  relojBanner = setInterval(() => !pausa && !document.hidden && mostrar((actual + 1) % laminas.length), Math.max(3, config.segundos || 6) * 1000);
  mostrar(0);
}
cargarBanners();
socket.on('anuncios', cargarBanners);
