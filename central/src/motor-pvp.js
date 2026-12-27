// Carrega o motor de luta (briaoAle, MIT) fora do navegador, num espaço só dele, e oferece as contas que o programa usa.
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const PASTA = path.join(__dirname, 'pvp-motor');
const ARQUIVOS = ['catalogo/especies.js', 'catalogo/alcances.js', 'catalogo/passivas.js', 'catalogo/pve-power.js', 'js/motor.js', 'js/tabuleiro.js', 'js/melhor-posicao.js', 'deck/units.js'];
const STATS = ['hp', 'atk', 'def', 'spAtk', 'spDef', 'speed'];

let cache = null;
function carregar() {
  if (cache) return cache;
  const ctx = { console };
  ctx.window = ctx;
  ctx.self = ctx;
  vm.createContext(ctx);
  for (const f of ARQUIVOS) vm.runInContext(fs.readFileSync(path.join(PASTA, f), 'utf8'), ctx, { filename: f });
  cache = { U: ctx.SimUnits, T: ctx.PokeIdleTabuleiro, M: ctx.PokeIdleMotor, BP: ctx.PokeIdleMelhorPosicao };
  return cache;
}

const limite = (v, min, max) => Math.min(max, Math.max(min, v));
const n = (v, padrao) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : padrao);

// A ficha que o jogo manda -> a entrada do motor. Null se faltar algo essencial ou se a espécie for nova (fora do catálogo).
function entrada(f) {
  if (!f || typeof f !== 'object') return null;
  const { U } = carregar();
  const especie = n(f.speciesId, 0);
  if (!U.SPECIES.has(U.currentId(especie))) return null;
  const nivel = n(f.level, 0);
  if (!(nivel >= 1) || !f.ivs) return null;
  return {
    uid: n(f.id, null), especie, nivel: Math.round(nivel), shiny: !!f.shiny, potencia: limite(Math.round(n(f.potencia, 1)), 1, 5),
    qualidade: Math.round(limite(n(f.quality, 1), 0.8, 1.8) * 1000) / 1000,
    ivs: STATS.map((k) => limite(Math.round(n(f.ivs[k], 16)), 1, 32)),
    refino: STATS.map((k) => Math.max(0, Math.round(n(f.refino?.[k], 0)))),
    zmove: f.tmElemental ? String(f.tmElemental).toUpperCase() : null, zInicial: !!f.zmoveInicial, fisico: f.tmFisico === true, aoe: !!f.tmAoe, ...(f.desmoralizado ? { fraco: true } : {}),
  };
}

const especieDe = (id) => { const { U } = carregar(); return U.SPECIES.get(U.currentId(Number(id))) ?? null; };
const nomeDe = (id) => especieDe(id)?.n ?? `#${id}`;

// Um time (entradas) nas casas dadas -> as unidades que o motor usa. Sem casa, usa a posição provável pelo papel de cada um.
function unidades(time, casas) {
  const { U, T } = carregar();
  const cs = casas ?? T.posicionar(time.map(() => null), time.map((e) => U.baseStats(e)));
  return time.map((e, i) => ({ ...U.toUnit(e, cs[i]), zInicial: !!e.zInicial }));
}

// Chance de vencer (0 a 1) de `a` contra `b`, com as unidades já montadas. Metade das lutas em cada lado, como no Ranqueado.
function chance(a, b, lutas = 200, inicio = 0) {
  const { M } = carregar();
  let s = 0;
  for (let i = 0; i < lutas; i++) {
    const k = inicio + i;
    const troca = k % 2 === 1;
    const semente = (Math.imul(k, 7919) + 12345) >>> 0;
    const r = troca ? M.lutar(b, a, semente) : M.lutar(a, b, semente);
    s += r.empate ? 0.5 : r.venceuA !== troca ? 1 : 0;
  }
  return s / lutas;
}

module.exports = { carregar, entrada, especieDe, nomeDe, unidades, chance, STATS };
