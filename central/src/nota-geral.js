// A nota geral de um Pokémon, a mesma do site do ranking: soma o que faz ele ser especial, e não tem teto.
// Os pesos ficam no meio do caminho entre quanto cada coisa muda a força na conta do jogo e quanto os jogadores pagam por ela. Medido em
// 24.205 vendas de dezembro de 2026: do nível 1.000 para cima, a ordem dela acompanha o preço em 0,91 (a nota de antes, feita só do poder, em 0,84);
// entre os shiny e P5, em 0,76 (antes, 0,55). Ela conta o nível de hoje; "poder" continua sendo o número do próprio jogo.
const { especieDe, STATS } = require('./motor-pvp');
const { ivsQueUsa, ladoZ } = require('./nucleo-ivs');
const J = require('./nota-jogo');

const PONTOS = { nivel: 12, pot: [0, 2, 4, 8, 24], shiny: 30, juntos: 8, qualidade: 15, ivs: 15, especie: 10 };
const LN = Math.log(8556.6 / 408);
const MITICO = 110; const LENDA = 100; // a partir de 110; acima de 100
const TODOS = Object.fromEntries(STATS.map((k) => [k, 16]));
const guardadas = new Map();
// A espécie nascendo mediana (IVs 16, qualidade 1,3): a força dela dá os pontos dela
function doBicho(e) {
  let y = guardadas.get(e); if (y) return y; if (!especieDe(e)) return null;
  const forca = J.poderDe({ speciesId: e, level: 1e6, quality: 1.3, potencia: 1, ivs: TODOS }) / 1e7;
  y = { soma: 408 * Math.exp(LN * forca), pontos: Math.max(0, PONTOS.especie + (PONTOS.nivel / Math.LN2) * Math.log((forca + 0.36) / 0.69)) };
  guardadas.set(e, y); return y;
}
const doNivel = (n) => PONTOS.nivel * Math.log2(1 + n / 1000);
const daEspecie = (e) => doBicho(e)?.pontos ?? 0;
// O melhor nascimento possível com essa potência: qualidade 1,8 e tudo 32. Serve para saber até onde quem ainda não foi lido pode chegar.
const melhorNascimento = (p, shiny) => PONTOS.pot[p - 1] + (shiny ? PONTOS.shiny : 0) + (shiny && p >= 5 ? PONTOS.juntos : 0) + PONTOS.qualidade + PONTOS.ivs;
// Quais IVs contam mais: os que ele usa, já com o Z-Move e com o que ele vai virar
const zDe = (f) => (f.tmElemental ? ladoZ(especieDe(f.speciesId), STATS.map((k) => Number(f.ivs[k])), STATS.map((k) => Number(f.refino?.[k]) || 0)) : null);
const pesosDe = (f) => ivsQueUsa(especieDe(f.speciesId).id, zDe(f)).pesos;
function partes(f) {
  const y = doBicho(f?.speciesId); const n = Number(f?.level); if (!y || !(n >= 1)) return null;
  const l = { nivel: doNivel(n), especie: y.pontos };
  if (!f.ivs || !STATS.every((k) => Number(f.ivs[k]) >= 1) || !(Number(f.quality) > 0)) { // o jogo não mostrou os IVs: a força dele diz quanto nasceu bem
    const w = J.poderDe(f); return w ? { ...l, nascimento: Math.max(0, 15 + 30 * Math.log((408 * Math.exp((LN * w) / (10 * n))) / y.soma)) } : null;
  }
  const p = Math.min(5, Math.max(1, Math.round(Number(f.potencia) || 1))); const pesos = pesosDe(f); const lugar = pesos.reduce((t, w, i) => t + w * Number(f.ivs[STATS[i]]), 0) / pesos.reduce((t, w) => t + w, 0);
  return { ...l, potencia: PONTOS.pot[p - 1], shiny: f.shiny ? PONTOS.shiny : 0, juntos: f.shiny && p >= 5 ? PONTOS.juntos : 0, qualidade: PONTOS.qualidade * Math.min(1, Math.max(0, Number(f.quality) - 0.8)), ivs: (PONTOS.ivs * (lugar - 1)) / 31 };
}
function notaGeral(f) { const o = partes(f); return o ? Object.values(o).reduce((t, v) => t + v, 0) : null; }
// Os pontos inteiros de cada parte, arredondados de um jeito que a soma dê a nota mostrada
function inteiros(f) {
  const o = partes(f); if (!o) return null; const l = Object.entries(o).map(([k, v]) => [k, Math.floor(v), v - Math.floor(v)]); let falta = Math.max(1, Math.round(notaGeral(f))) - l.reduce((t, x) => t + x[1], 0);
  for (const x of [...l].sort((a, b) => b[2] - a[2])) if (falta > 0) { x[1]++; falta--; } return Object.fromEntries(l.map((x) => [x[0], x[1]]));
}
module.exports = { zDe, PONTOS, MITICO, LENDA, partes, notaGeral, inteiros, doNivel, daEspecie, melhorNascimento };
