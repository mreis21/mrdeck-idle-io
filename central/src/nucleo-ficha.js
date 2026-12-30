// Leitura da ficha de um Pokémon: para que serve a espécie (ataque físico ou especial) e se os IVs caíram nos lugares certos.
// A conta: com os MESMOS seis números de IV, existem até 720 jeitos de distribuí-los. O programa calcula a força (dano x resistência)
// de todos e diz em que posição o arranjo de verdade ficou: 100 = o melhor possível, 0 = o pior. O que cada um usa vem de nucleo-ivs.js.
const { carregar, entrada, especieDe, STATS } = require('./motor-pvp');
const { medir, usoDaFicha, ivsQueUsa, ladoZ, vira, cor, desconto } = require('./nucleo-ivs');

const PERMUTACOES = (() => {
  const out = [];
  const rec = (resto, atual) => { if (!resto.length) out.push(atual); else resto.forEach((x, i) => rec([...resto.slice(0, i), ...resto.slice(i + 1)], [...atual, x])); };
  rec([0, 1, 2, 3, 4, 5], []);
  return out;
})();

// Força de um arranjo de IVs: raiz de (dano contra um alvo comum do mesmo nível) x (HP x defesas). fis e spe: dano de cada lado em um minuto.
// z: o lado do Z-Move ('F' ou 'E'), se a conta for com ele
function forca(e, esp, ivs, alvo, z = null) {
  const s = carregar().U.statsOf({ ...e, especie: esp.id, ivs }, e.nivel); if (!s) return null;
  const m = medir(esp, ivs[5], s, z, !!e.zInicial); const k = ((2 * e.nivel) / 5 + 2) / 50 / alvo;
  return { f: Math.sqrt(m.dano * k * m.aguenta), fis: m.fis * k, spe: m.spe * k };
}
// Quem ainda evolui é medido pelo que vai virar, porque os IVs vão junto. Se há mais de um caminho, vale o que aproveita melhor estes IVs.
const guardaFim = new Map();
const finsDe = (id) => { let l = guardaFim.get(id); if (!l) { l = vira(id); guardaFim.set(id, l.length ? l : [id]); l = guardaFim.get(id); } return l; };
function comoFica(e, z) {
  const l = finsDe(especieDe(e.especie).id); if (l.length === 1) return especieDe(l[0]);
  return l.map((id) => { const esp = especieDe(id); const f = (ivs) => forca(e, esp, ivs, 1500, z)?.f ?? 0; return [f(e.ivs) / f([16, 16, 16, 16, 16, 16]), esp]; }).sort((a, b) => b[0] - a[0])[0][1];
}

// Quanto o LUGAR dos IVs ajuda, sem contar quanto eles somam: a força deste arranjo contra a média de rodar os mesmos seis números por todos os lugares.
// 0 = neutro; 0,10 = 10% mais forte que a média; quase sempre entre -0,14 e 0,14.
function arranjo(ficha) {
  const e = entrada(ficha); if (!e || !especieDe(e.especie)) return null; const esp = comoFica(e, null); // sem o Z-Move, que o preço já conta à parte
  const f = (ivs) => Math.log(forca(e, esp, ivs, 1000)?.f ?? NaN);
  let s = 0;
  for (let i = 0; i < 6; i++) s += f([0, 1, 2, 3, 4, 5].map((j) => e.ivs[(i + j) % 6]));
  const r = f(e.ivs) - s / 6;
  return Number.isFinite(r) ? Math.max(-0.4, Math.min(0.4, r)) : null;
}

const memo = new Map();
function avaliarIvs(ficha) {
  const e = entrada(ficha);
  if (!e) return null;
  const chave = [e.especie, e.nivel, e.qualidade, e.potencia, e.shiny, e.refino.join('.'), e.ivs.join('.'), e.zmove ? 1 : 0, e.zInicial].join('|');
  if (memo.has(chave)) return memo.get(chave);
  const z = e.zmove ? ladoZ(especieDe(e.especie), e.ivs, e.refino) : null; const esp = comoFica(e, z); const usa = usoDaFicha(e);
  const ref = carregar().U.statsOf({ ...e, especie: esp.id, ivs: [16, 16, 16, 16, 16, 16] }, e.nivel);
  const alvo = Math.max(1, (ref.def + ref.spDef) / 2);
  const real = forca(e, esp, e.ivs, alvo, z);
  if (!real) return null;
  const vistos = new Map();
  for (const p of PERMUTACOES) {
    const ivs = p.map((i) => e.ivs[i]);
    const k = ivs.join('.');
    if (!vistos.has(k)) vistos.set(k, forca(e, esp, ivs, alvo, z));
  }
  const lista = [...vistos.values()];
  const ideal = [...vistos].reduce((a, b) => (b[1].f > a[1].f ? b : a))[0].split('.').map(Number);
  const max = Math.max(...lista.map((v) => v.f));
  const colocacao = (de) => (lista.length > 1 ? Math.round((100 * lista.filter((v) => de(v) < de(real) * (1 - 1e-9)).length) / (lista.length - 1)) : 100);
  const pontos = colocacao((v) => v.f);
  const pontosDano = colocacao((v) => v.fis + v.spe);
  const especial = real.spe > real.fis;
  const principal = especial ? 'spAtk' : 'atk';
  const outro = especial ? 'atk' : 'spAtk';
  const iv = Object.fromEntries(STATS.map((k, i) => [k, e.ivs[i]]));
  const parte = (especial ? real.spe : real.fis) / (real.spe + real.fis);
  const r = {
    pontos, // geral: dano e resistência (vale para PvP)
    pontosDano, // só o dano (vale para caçar)
    nota: pontos >= 80 ? 'certos' : pontos >= 50 ? 'bons' : pontos >= 25 ? 'regulares' : 'trocados',
    ataque: especial ? 'especial' : 'fisico',
    parteAtaque: Math.round(parte * 100),
    ivAtaque: iv[principal],
    ivOutroAtaque: iv[outro],
    perda: Math.round((1 - real.f / max) * 100), // quanto de força falta para o melhor arranjo dos mesmos IVs
    ideal: Object.fromEntries(STATS.map((k, i) => [k, ideal[i]])), // onde cada número renderia mais
    ganho: Object.fromEntries(STATS.map((k, i) => [k, Math.round((forca(e, esp, e.ivs.map((v, j) => (j === i ? 32 : v)), alvo, z).f / real.f - 1) * 1000) / 10])), // % de força se este IV fosse 32
    total: e.ivs.reduce((s, v) => s + v, 0),
    uso: Object.fromEntries(STATS.map((k, i) => [k, usa.uso[i]])), // 2 ele usa, 1 ajuda pouco, 0 não usa
    cores: Object.fromEntries(STATS.map((k, i) => [k, cor(e.ivs[i], usa.uso[i])])), // topo e alto brilham; "nada" é número alto onde ele não usa
    vira: usa.vira.length ? { nome: esp.n, todas: usa.vira } : null,
  };
  if (memo.size > 5000) memo.clear();
  memo.set(chave, r);
  return r;
}

module.exports = { pesosDosIvs: (e) => { const u = ivsQueUsa(e); return u && { pesos: u.pesos, especial: u.especial >= 0.5 }; }, avaliarIvs, arranjo, forca, desconto };
