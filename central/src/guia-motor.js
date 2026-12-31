// As contas do guia de comps do site (site-time/nucleo.js e comps.js), em cima do mesmo motor de luta que o programa já usa
const { carregar } = require('./motor-pvp');
const { U, T, M } = carregar();
Object.assign(globalThis, { SimUnits: U, PokeIdleTabuleiro: T, PokeIdleMotor: M, SIM_FORCA: require('../site-time/forca-especies.json'), SIM_CAMPO: { pool: [], times: [] } });
require('../site-time/nucleo'); require('../site-time/comps');
const K = globalThis.SimComps;

const elos = new Map(); // elo -> { uso, reais, L, campos }
const deElo = (k) => { const x = elos.get(k); if (!x) throw new Error('elo sem adversários'); return x; };
const campoDe = (k) => { const x = deElo(k); return (m) => x.campos.get(m) ?? x.campos.set(m, K.campo({ uso: x.uso, reais: x.reais, L: Math.round(x.L * m), quantos: 80, semente: 21 })).get(m); };
// Cada pedido é um pedaço curto da conta, para o programa poder parar no meio
function guia({ op, k, uso, reais, L, time: t, c, e, semente }) {
  if (op === 'campo') { elos.clear(); elos.set(k, { uso, reais, L, campos: new Map() }); return true; }
  const x = deElo(k); if (op === 'folga') return K.folga(t, c, x.L, campoDe(k)); if (op === 'rende') return K.rende(e, x.L, campoDe(k), 160, k === 'topo');
  if (op === 'posicao') return K.posicoes(t, campoDe(k)(1), x.L, { passos: 40, n: 100, semente });
  if (op === 'papeis') { const d = K.papeis(t, c, campoDe(k)(1), x.L, 160); const dano = d.l.map((y) => y.dano); const cont = d.contra.filter((y) => y.n >= 8).sort((a, b) => b.v - a.v); const p = (v) => Math.round(100 * v);
    return { n: K.nomear(t, dano), z: t.map(K.tipoZ), pp: t.map(K.papel), d: d.l.map((y) => [p(y.dano), p(y.levou), Math.round(100 * y.abates) / 100, p(y.cai)]), b: cont.slice(0, 5).map((y) => [y.e, p(y.v)]), m: cont.slice(-5).reverse().map((y) => [y.e, p(y.v)]) }; }
  if (op === 'filaZ') return K.ordemDoZ(t, c, campoDe(k)(1), x.L, 120).map((v) => Math.round(100 * v));
  throw new Error('conta desconhecida');
}
module.exports = { guia, K };
