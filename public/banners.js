// Carrusel de anuncios. Se configura en banners.json (no hace falta tocar este archivo)
(async () => {
  let config;
  try { config = await (await fetch('banners.json', { cache: 'no-store' })).json(); }
  catch { return console.warn('No pude leer banners.json: revisa comas y comillas'); }

  const seguro = (url) => /^(https?:\/\/|mailto:|tel:)/i.test(url || '');
  const hoy = new Date().toLocaleDateString('en-CA');   // AAAA-MM-DD
  const vigentes = (config.anuncios || []).filter((a) => !a.hasta || a.hasta >= hoy);

  vigentes.forEach((a) => {
    const enlace = a.contacto ? config.contacto : a.enlace;
    const lamina = el(seguro(enlace) ? 'a' : 'button', { className: 'lamina anuncio' });
    if (seguro(enlace)) Object.assign(lamina, { href: enlace, target: '_blank', rel: 'noopener sponsored' });
    else {
      lamina.type = 'button';
      if (a.contacto) lamina.onclick = () => aviso('Para anunciarte, manda un privado al administrador 👑');
    }
    if (a.imagen) lamina.append(el('img', { src: a.imagen, alt: a.titulo || 'Anuncio' }));
    else lamina.append(el('strong', { textContent: a.titulo || '' }), el('span', { textContent: a.texto || '' }));
    lamina.append(el('small', { textContent: 'Anuncio' }));
    document.querySelector('#carrusel').insertBefore(lamina, document.querySelector('#puntos'));
  });

  const laminas = [...document.querySelectorAll('#carrusel .lamina')];
  if (laminas.length < 2) return;
  let actual = 0, pausa = false;
  const puntos = laminas.map((_, i) => el('button', { type: 'button', title: 'Ver ' + (i + 1), onclick: () => mostrar(i) }));
  document.querySelector('#puntos').append(...puntos);
  function mostrar(i) {
    actual = i;
    laminas.forEach((l, k) => l.classList.toggle('activa', k === i));
    puntos.forEach((p, k) => p.classList.toggle('activa', k === i));
  }
  const caja = document.querySelector('#carrusel');
  caja.onmouseenter = () => (pausa = true);
  caja.onmouseleave = () => (pausa = false);
  setInterval(() => !pausa && !document.hidden && mostrar((actual + 1) % laminas.length), Math.max(3, config.segundos || 6) * 1000);
  mostrar(0);
})();
