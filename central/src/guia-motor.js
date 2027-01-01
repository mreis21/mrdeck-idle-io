// As contas do guia de comps do site (site-time/nucleo.js, comps.js e elenco.js), em cima do mesmo motor de luta que o programa já usa
const { carregar } = require('./motor-pvp');
const { U, T, M } = carregar();
Object.assign(globalThis, { SimUnits: U, PokeIdleTabuleiro: T, PokeIdleMotor: M, SIM_FORCA: require('../site-time/forca-especies.json'), SIM_CAMPO: { pool: [], times: [] } });
require('../site-time/nucleo'); require('../site-time/comps'); require('../site-time/elenco');
const K = globalThis.SimComps; const E = globalThis.SimElenco; const S = globalThis.SimTime;

const ADVERSARIOS = 240; const elos = new Map(); // elo -> { uso, reais, L, campos }
const deElo = (k) => { const x = elos.get(k); if (!x) throw new Error('elo sem adversários'); return x; };
const campoDe = (k) => { const x = deElo(k); return (m) => x.campos.get(m) ?? x.campos.set(m, K.campo({ uso: x.uso, reais: x.reais, L: Math.round(x.L * m), quantos: ADVERSARIOS, semente: x.semente })).get(m); };
let times = []; let esc = null; let todos = []; let porChave = new Map(); let pools = new Map(); let contadas = 0;
const gente = (l) => l.map((k) => porChave.get(k)).filter(Boolean);
// Cada pedido é um pedaço curto da conta, para o programa poder parar no meio
function guia({ op, k, uso, reais, L, time: t, c, e, semente = 21, n, times: novos, cols, teto, nivel, evitar, de, passos, chaves, peso = 1, l, z, nick, ini = 0 }) {
  if (op === 'campo') { elos.clear(); elos.set(k, { uso, reais, L, semente, campos: new Map() }); return true; }
  if (op === 'lutas') { const r = K.lutas() - contadas; contadas = K.lutas(); return r; }
  // os times do servidor
  if (op === 'escada') { times = novos; esc = E.escada(times); return esc.quantos; }
  if (op === 'elenco') { todos = E.elenco(cols); porChave = new Map(todos.map((x) => [x.k, x])); pools = new Map(); return todos.length; }
  if (op === 'busca') { const pool = pools.get(teto) ?? pools.set(teto, E.bons(todos, teto)).get(teto); const ja = de ? gente(de).filter((x) => x.n <= teto + 5) : null; const r = E.buscar(pool, esc, { de: ja?.length === 5 ? ja : null, evitar, passos, semente, nivel, n: 100 }); return r ? { t: r.t.map((x) => x.k), b: r.t.map((x) => x.b), nivel: r.nivel, a: E.ate(E.unidades(r.t), esc, 160, { de: r.nivel, ini: 9000 }).x } : null; }
  if (op === 'populares') return E.populares(times, todos, teto, 4).map((x) => ({ t: x.map((y) => y.k), a: E.ate(E.unidades(x), esc, 120, { de: teto }).x }));
  if (op === 'casasT') return E.posicionar(gente(chaves), esc, nivel, { semente, passos: Math.round(30 * peso), confere: Math.round(300 * peso) });
  if (op === 'ateT') return E.ate(E.unidades(gente(chaves), c), esc, n, { de, ini });
  if (op === 'linhas') return E.linhas(gente(chaves));
  if (op === 'ateR') return E.ate(E.deVerdade(l, z, nick, todos).u, esc, n, { de });
  // as comps por elo
  const x = deElo(k); if (op === 'folga') { const a = K.lutas(); const r = K.folga(t, c, x.L, campoDe(k), n ?? 160); return { ...r, n: K.lutas() - a }; } if (op === 'rende') return K.rende(e, x.L, campoDe(k), 160, k === 'topo');
  if (op === 'posicao') return K.posicoes(t, campoDe(k)(1), x.L, { passos: 40, n: 100, semente });
  if (op === 'papeis') { const d = K.papeis(t, c, campoDe(k)(1), x.L, 160); const dano = d.l.map((y) => y.dano); const cont = d.contra.filter((y) => y.n >= 8).sort((a, b) => b.v - a.v); const p = (v) => Math.round(100 * v);
    return { n: K.nomear(t, dano), z: t.map(K.tipoZ), pp: t.map(K.papel), d: d.l.map((y) => [p(y.dano), p(y.levou), Math.round(100 * y.abates) / 100, p(y.cai)]), b: cont.slice(0, 5).map((y) => [y.e, p(y.v)]), m: cont.slice(-5).reverse().map((y) => [y.e, p(y.v)]) }; }
  if (op === 'filaZ') return K.ordemDoZ(t, c, campoDe(k)(1), x.L, 120).map((v) => Math.round(100 * v));
  throw new Error('conta desconhecida');
}
module.exports = { guia, K, E, S };
