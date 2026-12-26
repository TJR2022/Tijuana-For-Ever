// Filtro de groserías. La lista está en groserias.json: agrega o quita palabras ahí
const NUMEROS = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', '@': 'a', $: 's' };
// Sin acentos, con números convertidos a letras y sin letras repetidas (puuutooo = puto)
const base = (p) => p.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/[013457@$]/g, (c) => NUMEROS[c]).replace(/(.)\1+/g, '$1');
const lista = new Set(require('./groserias.json').map(base));

// Solo palabras completas, para no tapar "computadora" o "disputa"
const censurar = (texto) => texto.replace(/[\p{L}\p{M}\p{N}@$]+/gu, (p) => (lista.has(base(p)) ? '*'.repeat([...p].length) : p));
const nickGrosero = (nick) => nick.split(/[^\p{L}\p{M}\p{N}@$]+|_/u).some((p) => lista.has(base(p)) || lista.has(base(p.replace(/\d+$/, ''))));
module.exports = { censurar, nickGrosero };
