// node forca.js <partidas.json> <saída.json> [parte] [partes]: a força de cada espécie no PvP e na hunt, com nível, potência, IVs e qualidade iguais para todas.
// PvP: cada uma entra em dois times fixos e luta contra os times do Ranqueado; a chance de ganhar vira "quantas vezes mais forte" pela
// curva medida em espécies de exemplo. Hunt: a média do dano contra os selvagens de Sinnoh e Unova.
const fs = require('fs'); const { carregar } = require('./carregar'); const Campo = require('./campo');
const [, , arq, saida, parte = 0, partes = 1] = process.argv; const c = carregar({ campo: Campo.ler(arq) }); const S = c.SimTime; const { U } = S;
const I = [16, 16, 16, 16, 16, 16]; const L = 2800; const f = (e, n = L, p = 5) => ({ e, n, p, q: 1.3, i: I });
const TIMES = [[192, 219, 411, 124].map((e) => f(e)), [6, 9, 248, 460].map((e) => f(e))]; const alvoEu = f(423);
const B = TIMES.map((t, k) => { const meu = [...t, alvoEu]; const b = S.banco({ meu, semente: 5 + k }); const u = S.unidades(meu); return S.escalar(b, S.calibrar(u, b, 0.5)); });
const chance = (x, n = 160) => TIMES.reduce((s, t, k) => s + S.placar(S.unidades([...t, x]), B[k], n / 2, 3000), 0) / n;
const logit = (p) => { const q = Math.min(0.985, Math.max(0.015, p)); return Math.log(q / (1 - q)); };
const lend = (e) => { const s = U.statsOf(S.entrada({ ...f(e.id), p: 1, q: 1, i: [1, 1, 1, 1, 1, 1], n: 100 }), 100); return s && s.hp / (e.b[0] + 2) > 3 ? 4 : 1; };
const es = [...U.SPECIES.values()].filter((e) => (e.m ?? []).length);
// a inclinação da curva: quanto a chance muda quando o mesmo Pokémon fica mais forte
if (partes === 1 || Number(parte) === 0) {
  let sx = 0; let sy = 0; let sxx = 0; let sxy = 0; let n = 0; for (const e of [423, 248, 6, 124, 445, 76, 229, 474]) { const l = [1800, 2300, 2800, 3500, 4400].map((v) => [Math.log(v / L), logit(chance(f(e, v), 160))]); const mx = S.media(l.map((x) => x[0])); const my = S.media(l.map((x) => x[1])); for (const [x, y] of l) { sx += 0; sxx += (x - mx) ** 2; sxy += (x - mx) * (y - my); n++; } }
  fs.writeFileSync(`${saida}.curva`, JSON.stringify({ b: sxy / sxx })); console.log('inclinação', (sxy / sxx).toFixed(2));
}
const r = {}; let k = 0; for (const [i, e] of es.entries()) { if (i % Number(partes) !== Number(parte)) continue; const l = lend(e); r[e.id] = [logit(chance({ ...f(e.id), ...(l === 4 ? { p: 2 } : {}) })), l]; if (++k % 100 === 0) console.log(parte, k); }
fs.writeFileSync(`${saida}.${parte}`, JSON.stringify(r)); console.log('parte', parte, 'pronta', k);
