// A nota (0 a 10) e o poder (⚔) do próprio jogo, calculados aqui para qualquer forma de um Pokémon.
// A conta é a da Pokepédia, "Nota, Poder e Calculadora": força de nascimento = soma dos seis stats de nascença,
//   (base + 2 × IV) × qualidade^expoente × potência × shiny, numa escala de proporção que vai de MENOR a MAIOR.
//   nota = 10 × (força − pior da espécie) ÷ (melhor da espécie − pior);  poder = nível × 10 × força.
// MENOR e MAIOR não estão escritos na Pokepédia: foram medidos em 18.731 vendas de verdade, com diferença de até 0,01 na nota.
const { especieDe, nomeDe, STATS } = require('./motor-pvp');
const { lendario } = require('./pvp-zmove');

const EXPO = [0.95, 0.8, 0.8, 0.8, 0.8, 0.95];
const POTENCIA = [1, 1.05, 1.1, 1.25, 2];
const MENOR = 408;
const MAIOR = 8556.6;
const APTO = { nivel: 50, nota: 3.5 }; // o mínimo do jogo para anunciar um Pokémon comum
const PISO_EVOLUCAO = 0.1; // evoluir sobe a nota pelo menos isto

const limite = (x) => Math.min(1, Math.max(0, x));
const escala = (soma) => Math.log(soma / MENOR) / Math.log(MAIOR / MENOR);
const soma = (base, ivs, q, mult) => base.reduce((s, b, i) => s + (b + 2 * ivs[i]) * q ** EXPO[i], 0) * mult;
const TODOS = (v) => [v, v, v, v, v, v];

function dados(f, especie = f?.speciesId) {
  const e = especieDe(especie);
  if (!e || !f?.ivs || !STATS.every((k) => Number(f.ivs[k]) >= 1) || !(Number(f.quality) > 0)) return null;
  const base = e.b.slice(0, 6).map((b, i) => b + (Number(f.refino?.[STATS[i]]) || 0));
  const mult = (POTENCIA[Math.min(5, Math.max(1, Math.round(Number(f.potencia) || 1))) - 1]) * (f.shiny ? 3 : 1);
  return { base, mult, s: soma(base, STATS.map((k) => Number(f.ivs[k])), Number(f.quality), mult) };
}
// A nota desta ficha se ela fosse da espécie dada (ou da própria)
function notaDe(f, especie) {
  const d = dados(f, especie);
  if (!d) return null;
  const pior = limite(escala(soma(d.base, TODOS(1), 0.8, 1)));
  const melhor = limite(escala(soma(d.base, TODOS(32), 1.8, 6)));
  return 10 * limite((limite(escala(d.s)) - pior) / (melhor - pior));
}
function poderDe(f) {
  if (Number(f?.poder) > 0) return Number(f.poder);
  const d = dados(f);
  return d ? Math.round(Number(f.level) * 10 * Math.max(0, escala(d.s * (lendario(f.speciesId) ? 4 : 1)))) : null;
}
// O máximo de força que uma espécie alcança com essa potência: tudo 32, qualidade 1,8 e muito refino (o maior visto no jogo é 35). Serve de teto:
// quem o jogo ainda não mostrou não pode passar de nível × 10 × isto.
function forcaMax(especie, potencia, shiny) {
  const e = especieDe(especie); if (!e) return 0;
  const mult = POTENCIA[potencia - 1] * (shiny ? 3 : 1) * (lendario(e.id) ? 4 : 1);
  return Math.max(0, escala(soma([e.b[0] + 45, ...e.b.slice(1, 6)], TODOS(32), 1.8, mult)));
}
// A nota que o jogo mandou; se ele não mandou, a nossa conta
const notaCerta = (f) => (Number(f?.nota) > 0 ? Number(f.nota) : notaDe(f));

const ehMega = (id) => /^Mega /.test(especieDe(id)?.n ?? '') || (Number(id) >= 3000 && Number(id) < 4000);
// Todos os caminhos de evolução, sem Mega: [[Charmeleon, Charizard]]
function caminhos(especie, vistos = new Set()) {
  const e = especieDe(especie);
  if (!e || vistos.has(e.id)) return [];
  const v = new Set(vistos).add(e.id);
  const prox = (e.evo ?? []).map(especieDe).filter((x) => x && !ehMega(x.id) && !v.has(x.id));
  return prox.flatMap((x) => { const r = caminhos(x.id, v); return r.length ? r.map((c) => [x.id, ...c]) : [[x.id]]; });
}
// A família inteira: quem vem antes e quem vem depois
let antes = null;
function familia(especie) {
  const { carregar } = require('./motor-pvp');
  if (!antes) { antes = new Map(); for (const e of carregar().U.SPECIES.values()) for (const x of e.evo ?? []) if (!ehMega(x)) (antes.get(x) ?? antes.set(x, []).get(x)).push(e.id); }
  const dentro = new Set();
  const fila = [especieDe(especie)?.id].filter(Boolean);
  while (fila.length) { const id = fila.pop(); if (dentro.has(id) || ehMega(id)) continue; dentro.add(id); fila.push(...(antes.get(id) ?? []), ...(especieDe(id)?.evo ?? [])); }
  const ordem = (id) => { let n = 0; let x = id; while ((antes.get(x) ?? [])[0] && n < 4) { x = antes.get(x)[0]; n++; } return n; };
  return [...dentro].sort((a, b) => ordem(a) - ordem(b) || a - b);
}
// A melhor nota que este nascimento alcança evoluindo, e por qual caminho
function potencial(f) {
  const hoje = notaCerta(f);
  if (hoje === null) return null;
  let m = { nota: hoje, especie: Number(f.speciesId), caminho: [] };
  for (const c of caminhos(f.speciesId)) {
    const fim = c[c.length - 1];
    const n = Math.min(10, Math.max(notaDe(f, fim) ?? 0, hoje + PISO_EVOLUCAO * c.length));
    if (n > m.nota) m = { nota: n, especie: fim, caminho: c };
  }
  return { ...m, nome: nomeDe(m.especie) };
}

module.exports = { quadruplo: lendario, forcaMax, notaDe, notaCerta, poderDe, potencial, caminhos, familia, ehMega, APTO, PISO_EVOLUCAO };
