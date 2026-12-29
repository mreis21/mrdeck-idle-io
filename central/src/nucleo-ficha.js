// Leitura da ficha de um Pokémon: para que serve a espécie (ataque físico ou especial) e se os IVs caíram nos lugares certos.
// A conta: com os MESMOS seis números de IV, existem até 720 jeitos de distribuí-los. O programa calcula a força (dano por
// minuto x resistência) de todos e diz em que posição o arranjo de verdade ficou: 100 = o melhor possível, 0 = o pior.
const { carregar, entrada, especieDe, STATS } = require('./motor-pvp');

const STAB = 1.5;
const JANELA_MS = 60000;

const desconto = (baseSpd, ivSpd) => (Math.min(7, baseSpd <= 120 ? baseSpd / 20 : 6 + (baseSpd - 120) / 40) * Math.min(32, Math.max(1, ivSpd))) / 32 / 100;

const PERMUTACOES = (() => {
  const out = [];
  const rec = (resto, atual) => { if (!resto.length) out.push(atual); else resto.forEach((x, i) => rec([...resto.slice(0, i), ...resto.slice(i + 1)], [...atual, x])); };
  rec([0, 1, 2, 3, 4, 5], []);
  return out;
})();

// Força de um arranjo de IVs: raiz de (dano em 1 minuto contra um alvo comum do mesmo nível) x (HP x defesas)
function forca(e, esp, ivs, alvo) {
  const { U } = carregar();
  const nivel = e.nivel;
  const s = U.statsOf({ ...e, ivs }, nivel);
  if (!s) return null;
  const golpes = (esp.m || []).filter((m) => (m[5] ?? 1) <= nivel);
  const desc = 1 - desconto(esp.b[5], ivs[5]);
  let fis = 0;
  let spe = 0;
  for (const [, tipo, cat, power, cd] of golpes) {
    const especial = cat === 1;
    const base = ((2 * nivel) / 5 + 2) * power * ((especial ? s.spAtk : s.atk) / alvo) / 50 + 2;
    const usos = 1 + JANELA_MS / (cd * desc);
    const d = base * (esp.t.includes(tipo) ? STAB : 1) * usos;
    if (especial) spe += d; else fis += d;
  }
  // Investida (física, sempre disponível) preenche os intervalos
  fis += (((2 * nivel) / 5 + 2) * 30 * (s.atk / alvo) / 50 + 2) * STAB * (JANELA_MS / (2000 - 10 * ivs[5])) * 0.6;
  return { f: Math.sqrt((fis + spe) * s.hp * ((s.def + s.spDef) / 2)), fis, spe };
}

// Quanto o LUGAR dos IVs ajuda, sem contar quanto eles somam: a força deste arranjo contra a média de rodar os mesmos seis números por todos os lugares.
// 0 = neutro; 0,10 = 10% mais forte que a média; quase sempre entre -0,14 e 0,14.
function arranjo(ficha) {
  const e = entrada(ficha);
  const esp = e && especieDe(e.especie);
  if (!esp) return null;
  const f = (ivs) => Math.log(forca(e, esp, ivs, 1000)?.f ?? NaN);
  let s = 0;
  for (let i = 0; i < 6; i++) s += f([0, 1, 2, 3, 4, 5].map((j) => e.ivs[(i + j) % 6]));
  const r = f(e.ivs) - s / 6;
  return Number.isFinite(r) ? Math.max(-0.4, Math.min(0.4, r)) : null;
}

// Quais IVs mais pesam numa espécie: quanto a força sobe se cada um for de 16 para 32, com os outros parados. 100 = o que mais pesa.
const pesosGuardados = new Map();
function pesosDosIvs(especie) {
  const esp = especieDe(especie); if (!esp) return null; if (pesosGuardados.has(esp.id)) return pesosGuardados.get(esp.id);
  const e = { especie: esp.id, nivel: 2000, qualidade: 1.4, potencia: 3, shiny: false, refino: [0, 0, 0, 0, 0, 0] }; const meio = [16, 16, 16, 16, 16, 16]; const b = forca(e, esp, meio, 1500); if (!b) return null;
  const g = meio.map((_, i) => forca(e, esp, meio.map((v, j) => (j === i ? 32 : v)), 1500).f / b.f - 1); const m = Math.max(...g);
  const r = { pesos: g.map((x) => Math.round((100 * x) / m)), especial: b.spe > b.fis }; pesosGuardados.set(esp.id, r); return r;
}

const memo = new Map();
function avaliarIvs(ficha) {
  const e = entrada(ficha);
  if (!e) return null;
  const chave = [e.especie, e.nivel, e.qualidade, e.potencia, e.shiny, e.refino.join('.'), e.ivs.join('.')].join('|');
  if (memo.has(chave)) return memo.get(chave);
  const esp = especieDe(e.especie);
  const { U } = carregar();
  const ref = U.statsOf({ ...e, ivs: [16, 16, 16, 16, 16, 16] }, e.nivel);
  const alvo = Math.max(1, (ref.def + ref.spDef) / 2);
  const real = forca(e, esp, e.ivs, alvo);
  if (!real) return null;
  const vistos = new Map();
  for (const p of PERMUTACOES) {
    const ivs = p.map((i) => e.ivs[i]);
    const k = ivs.join('.');
    if (!vistos.has(k)) vistos.set(k, forca(e, esp, ivs, alvo));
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
    ganho: Object.fromEntries(STATS.map((k, i) => [k, Math.round((forca(e, esp, e.ivs.map((v, j) => (j === i ? 32 : v)), alvo).f / real.f - 1) * 1000) / 10])), // % de força se este IV fosse 32
    total: e.ivs.reduce((s, v) => s + v, 0),
  };
  if (memo.size > 5000) memo.clear();
  memo.set(chave, r);
  return r;
}

module.exports = { pesosDosIvs, avaliarIvs, arranjo, forca, desconto };
