// Quais IVs cada Pokémon usa de verdade. Segue o combate da Pokepédia (wiki do jogo), golpe a golpe:
//   ele solta sempre o golpe pronto que dá mais dano; enquanto todos recarregam, bate de Investida, que é sempre física (Ataque);
//   na hunt há um intervalo entre golpes que o IV de Velocidade encurta (0,9 s até 0,58 s) e tempo andando entre um selvagem e outro;
//   no PvP o relógio anda de 0,25 em 0,25 s: o intervalo é 1 s, ou 0,75 s com 15 ou mais de Velocidade, e a Investida vai de 2 s para 1,75 s com 25 ou mais.
// Daí sai quanto do dano é físico e quanto é especial, e quanto a força muda quando cada IV vai de 1 a 32. Conferido em lutas no motor do PvP.
const { especieDe, nomeDe, STATS } = require('./motor-pvp');
const { caminhos } = require('./nota-jogo');

const MEIO = [16, 16, 16, 16, 16, 16];
const PVP = [8000, 14000, 20000, 28000, 40000]; // quanto tempo um Pokémon costuma ficar de pé no PvP
const CACA = 180000;
const LUTA = 4000; const ANDA = 2000; // na hunt: 4 s batendo, 2 s indo até o próximo
const EXPO = [0.95, 0.8, 0.8, 0.8, 0.8, 0.95];

const desconto = (baseSpd, ivSpd) => (Math.min(7, baseSpd <= 120 ? baseSpd / 20 : 6 + (baseSpd - 120) / 40) * Math.min(32, Math.max(1, ivSpd))) / 32 / 100;

// O poder que ele solta até cada tempo, separado em físico e especial (o bônus de mesmo tipo já entra). z: lado do Z-Move, 'F' ou 'E'
const guardados = new Map();
function golpes(esp, ivSpd, z, meio) {
  const chave = `${esp.id}|${ivSpd}|${z ?? ''}|${meio ? 1 : 0}`; const tem = guardados.get(chave); if (tem) return tem;
  const d = 1 - desconto(esp.b[5], ivSpd); const [atk, spa] = [esp.b[1] + 32, esp.b[3] + 32];
  const roda = (caca) => {
    const l = (esp.m || []).map(([, tipo, cat, poder, cd]) => ({ f: cat !== 1, p: poder * (esp.t.includes(tipo) ? 1.5 : 1), cd: cd * d, em: 0 }));
    if (z) l.push({ f: z === 'F', p: (caca ? 2800 : 1800) * 1.5 * (meio ? 0.5 : 1), cd: 60000 * d, em: 0 });
    l.sort((a, b) => b.p * (b.f ? atk : spa) - a.p * (a.f ? atk : spa));
    const espera = caca ? Math.max(400, 900 - 10 * ivSpd) : ivSpd >= 15 ? 750 : 1000; const investida = caca ? 2000 - 10 * ivSpd : ivSpd >= 25 ? 1750 : 2000;
    const marcas = caca ? [CACA] : PVP; const out = []; let fis = 0; let spe = 0; let inv = 0; let t = 0;
    while (out.length < marcas.length) {
      if (caca && t % (LUTA + ANDA) >= LUTA) t = (Math.floor(t / (LUTA + ANDA)) + 1) * (LUTA + ANDA); // andando: a recarga corre, o golpe não sai
      while (out.length < marcas.length && t >= marcas[out.length]) out.push([(fis * 60000) / marcas[out.length], (spe * 60000) / marcas[out.length]]);
      const g = l.find((x) => x.em <= t);
      if (g) { g.em = t + g.cd; if (g.f) fis += g.p; else spe += g.p; t += espera; } else if (t >= inv) { inv = t + investida; fis += 45; t += espera; } else { let m = inv; for (const x of l) if (x.em < m) m = x.em; t = caca ? m : Math.ceil(m / 250) * 250; }
    }
    return out;
  };
  const r = { pvp: roda(false), caca: roda(true)[0] }; if (guardados.size > 60000) guardados.clear(); guardados.set(chave, r); return r;
}

// Dano (em poder × ataque, por minuto) e força, com os stats já prontos. A força vale metade PvP, metade hunt; a resistência conta metade dos golpes físicos e metade especiais
function medir(esp, ivSpd, s, z = null, meio = false) {
  const g = golpes(esp, ivSpd, z, meio); let log = 0; let fis = 0; let spe = 0; const n = g.pvp.length;
  for (const [f, e] of g.pvp) { log += Math.log(f * s.atk + e * s.spAtk) / n / 2; fis += (f * s.atk) / n / 2; spe += (e * s.spAtk) / n / 2; }
  const [f, e] = g.caca; log += Math.log(f * s.atk + e * s.spAtk) / 2; fis += (f * s.atk) / 2; spe += (e * s.spAtk) / 2;
  return { dano: Math.exp(log), fis, spe, aguenta: s.hp / (0.5 / Math.max(1, s.def) + 0.5 / Math.max(1, s.spDef)) };
}
const stats = (esp, ivs, refino) => Object.fromEntries(STATS.map((k, i) => [k, (esp.b[i] + (refino?.[i] ?? 0) + 2 * ivs[i]) * 1.4 ** EXPO[i]]));

// O lado do Z-Move: o dono troca de graça na ficha, então vale o ataque maior deste Pokémon
const ladoZ = (esp, ivs, refino) => (esp.b[1] + (refino?.[1] ?? 0) + 2 * ivs[1] >= esp.b[3] + (refino?.[3] ?? 0) + 2 * ivs[3] ? 'F' : 'E');

// pesos: quanto cada IV muda a força, 100 = o que mais muda. uso: 2 usa, 1 ajuda pouco, 0 não usa. especial: parte do dano que sai do Ataque Especial (0 a 1)
const feitos = new Map();
function usoDosIvs(especie, z = null, meio = false) {
  const esp = especieDe(especie); if (!esp) return null; const chave = `${esp.id}|${z ?? ''}|${meio ? 1 : 0}`; const tem = feitos.get(chave); if (tem) return tem;
  const f = (ivs) => { const m = medir(esp, ivs[5], stats(esp, ivs), z, meio); return Math.log(m.dano * m.aguenta); };
  const ganho = MEIO.map((_, i) => f(MEIO.map((v, j) => (j === i ? 32 : v))) - f(MEIO.map((v, j) => (j === i ? 1 : v)))); const maior = Math.max(...ganho); const pesos = ganho.map((x) => Math.round((100 * x) / maior));
  const m = medir(esp, 16, stats(esp, MEIO), z, meio); const especial = m.spe / (m.fis + m.spe); const ataque = (p) => (p >= 0.3 ? 2 : p >= 0.15 ? 1 : 0); const corpo = (p) => (p >= 35 ? 2 : 1);
  const r = { pesos, uso: [corpo(pesos[0]), ataque(1 - especial), corpo(pesos[2]), ataque(especial), corpo(pesos[4]), 1], especial, lado: especial > 0.7 ? 'especial' : especial < 0.3 ? 'fisico' : 'misto' };
  feitos.set(chave, r); return r;
}
// Evoluir não muda os IVs. Quem ainda evolui vale pelo que vai virar: um Magikarp de Ataque 32 é um Gyarados de Ataque 32.
const vira = (especie) => [...new Set(caminhos(especie).map((c) => c[c.length - 1]))];
const prontos = new Map();
function ivsQueUsa(especie, z = null, meio = false) {
  const chave = `${especie}|${z ?? ''}|${meio ? 1 : 0}`; const tem = prontos.get(chave); if (tem) return tem; const fins = vira(especie); let r;
  if (!fins.length) { const u = usoDosIvs(especie, z, meio); if (!u) return null; r = { ...u, vira: [] }; } else {
    const us = fins.map((e) => usoDosIvs(e, z, meio)); const med = (f) => us.reduce((t, u) => t + f(u), 0) / us.length; const cru = STATS.map((_, i) => med((u) => u.pesos[i])); const maior = Math.max(...cru); const especial = med((u) => u.especial);
    r = { pesos: cru.map((x) => Math.round((100 * x) / maior)), uso: STATS.map((_, i) => Math.max(...us.map((u) => u.uso[i]))), especial, lado: us.every((u) => u.lado === us[0].lado) ? us[0].lado : 'depende', vira: fins.map((e, i) => [nomeDe(e), us[i].lado]) };
  }
  prontos.set(chave, r); return r;
}
const usoDaFicha = (e) => { const esp = especieDe(e.especie); return esp ? ivsQueUsa(esp.id, e.zmove ? ladoZ(esp, e.ivs, e.refino) : null, !!e.zInicial) : null; };

// Como cada IV aparece: topo (31 ou 32) e alto (27 a 30) brilham, mas só onde ele usa. Um número alto num ataque que ele não usa não ajuda.
const TOPO = 31; const ALTO = 27;
const cor = (iv, uso) => (uso === 0 ? 'nada' : uso === 1 ? 'pouco' : iv >= TOPO ? 'topo' : iv >= ALTO ? 'alto' : iv >= 19 ? 'bom' : iv <= 10 ? 'ruim' : 'meio');

module.exports = { usoDosIvs, ivsQueUsa, usoDaFicha, vira, ladoZ, medir, cor, desconto, TOPO, ALTO };
