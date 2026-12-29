// Os times de treino do PvP: é contra eles que as posições do seu time são testadas. Com partidas suas guardadas, boa parte são os times
// que você enfrentou (espécie e nível; o resto da ficha o tracker não mostra e é sorteado). Os outros são montados com Pokémon comuns no Ranqueado.
const { carregar, unidades } = require('./motor-pvp');
const CAMPO = require('./campo-notas');

// Onde cada papel costuma começar, casa a casa, da 1ª fileira para trás
const CASAS = {
  tank: [4, 19, 25, 28, 9, 1, 0, 2, 2, 2, 7, 2, 0, 0, 0, 0, 0, 3, 0, 1, 1, 0, 2, 0, 0, 0, 2, 0, 1, 0],
  fighter: [13, 36, 56, 43, 22, 5, 1, 4, 11, 14, 12, 7, 1, 0, 2, 1, 4, 3, 5, 2, 3, 0, 3, 1, 2, 2, 2, 1, 1, 7],
  dps: [1, 6, 9, 7, 2, 3, 1, 1, 0, 2, 6, 1, 3, 0, 0, 2, 2, 3, 2, 1, 0, 0, 0, 0, 2, 0, 2, 0, 0, 1],
  ranged: [6, 10, 11, 12, 5, 2, 4, 7, 13, 53, 30, 13, 9, 5, 5, 3, 17, 59, 35, 11, 6, 4, 12, 29, 10, 13, 4, 13, 6, 3],
};
// O nível de cada um em relação à média do time: ninguém tem os cinco iguais
const NIVEIS = [0.48, 0.57, 0.64, 0.68, 0.72, 0.77, 0.81, 0.84, 0.88, 0.92, 0.96, 1.01, 1.06, 1.13, 1.18, 1.25, 1.34, 1.42, 1.57, 1.79];
const POOL = CAMPO.map(([especie, potencia, qualidade, shiny, ivs, z, fisico, aoe]) => ({ uid: null, especie, potencia, qualidade, shiny: !!shiny, ivs: ivs.split('.').map(Number), refino: [0, 0, 0, 0, 0, 0], zmove: z || null, zInicial: false, fisico: !!fisico, aoe: !!aoe }));

const sorteio = (semente) => { let s = semente >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; };
const papelDe = (e) => { const { T, U } = carregar(); return T.papel(U.baseStats(e)); };
// Uma casa livre, sorteada pelo costume do papel
function casaDe(e, usadas, rnd) {
  const w = CASAS[papelDe(e)] ?? CASAS.fighter; let t = 0;
  for (let i = 0; i < 30; i++) if (!usadas.has(i)) t += w[i] + 0.2;
  let x = rnd() * t;
  for (let i = 0; i < 30; i++) { if (usadas.has(i)) continue; x -= w[i] + 0.2; if (x <= 0) return i; }
  return [...Array(30).keys()].find((i) => !usadas.has(i));
}
const casasPeloPapel = (entradas, rnd) => { const u = new Set(); return entradas.map((e) => { const k = casaDe(e, u, rnd); u.add(k); return k; }); };

// Um adversário das suas partidas: a espécie e o nível são os dele; IVs, qualidade e Z-Move vêm de um Pokémon parecido do campo
function deVerdade([especie, nivel, shiny], rnd) {
  const { U } = carregar(); const iguais = POOL.filter((x) => x.especie === especie); const de = iguais.length ? iguais : POOL; const m = de[Math.floor(rnd() * de.length)]; const b = U.baseStats({ ...m, especie });
  return { ...m, especie, nivel, shiny: !!shiny, ...(iguais.length ? {} : { zmove: null, aoe: false, fisico: b.atk >= b.spAtk }) };
}
// `quantos` times no nível médio dado. A mesma semente dá sempre os mesmos times, para uma conta poder ser comparada com a outra.
// `reais`: times das suas partidas. Cada semente usa uma parte diferente deles, para a prova não repetir o que serviu na procura.
function times(nivel, quantos, semente = 1, reais = []) {
  const { T, U } = carregar(); const rnd = sorteio(semente * 2654435761);
  const meus = reais.length >= 10 ? reais.filter((_, i) => i % 2 === semente % 2) : []; const nReais = Math.min(Math.round(quantos * 0.75), meus.length * 6);
  return Array.from({ length: quantos }, (_, i) => {
    if (i < nReais) { const l = meus[i % meus.length].map((x) => deVerdade(x, rnd)); return { entradas: l, casas: [casasPeloPapel(l, rnd)], copias: 1, real: true }; }
    const l = [];
    while (l.length < 5) { const e = POOL[Math.floor(rnd() * POOL.length)]; if (!l.some((x) => x.especie === e.especie)) l.push({ ...e, nivel: Math.max(1, Math.round(nivel * NIVEIS[Math.floor(rnd() * NIVEIS.length)])) }); }
    const casas = i % 4 ? casasPeloPapel(l, rnd) : T.posicionar(l.map(() => null), l.map((e) => U.baseStats(e)));
    return { entradas: l, casas: [casas], copias: 1 };
  });
}
const nivelMedio = (entradas) => Math.max(1, Math.round(entradas.reduce((s, e) => s + e.nivel, 0) / Math.max(1, entradas.length)));

module.exports = { times, nivelMedio, casasPeloPapel, papelDe, sorteio, unidades };
