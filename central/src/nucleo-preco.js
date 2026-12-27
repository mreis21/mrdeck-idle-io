// Precificador: quanto vale um Pokémon com esta ficha, mesmo sem nenhuma venda igual.
// 1) um modelo do mercado inteiro diz quanto valem o nível, a nota, o P5, o refino, o shiny e os TMs, mais o valor da própria espécie;
// 2) as vendas parecidas da espécie corrigem esse valor. Quanto mais vendas parecidas, menos o modelo pesa.
// Medido em vendas reais, cada uma prevista só com as anteriores (dezembro de 2026). Erro típico em coins: 18% até o nível 700, 42% acima, 66% em P5; em gemas é maior.
const N = require('./nucleo-mercado');

const NOS = [100, 200, 350, 500, 700, 1000, 1400, 2000, 2800, 4000].map(Math.log);
const L20 = Math.log(20);
const L100 = Math.log(100);
const K = { nota: 0.25, nivel: 0.35, refino: 3, dias: 4, modelo: 0.5, outroShiny: 0.02, outroTm: 0.3, outroP5: 0.02, vizinhoP5: 0.1 };
const L700 = Math.log(700);
const L2000 = Math.log(2000);
// Lugar dos IVs: enquanto não há vendas com IV suficientes, 10% de força vale 5% de preço; depois disso, quem manda são as vendas.
const IV_PADRAO = 0.5;
const IV_FIRMEZA = 3;
// A planilha de preços do jogo não diz se o Pokémon tinha Z-Move, TM AoE ou refino. Enquanto faltarem vendas que digam, vale o que
// foi medido em ~50 mil vendas com a ficha inteira (dezembro de 2026): por quanto cada um multiplica o preço, em logaritmo.
const TM_MEDIDO = { gold: { z: 0, a: 0.6, r: 0.03, r8: 0 }, orb: { z: 0, a: 0.61, r: 0.013, r8: -0.09 } };
const TM_FIRMEZA = 25;

function tracos(x) {
  const l = Math.log(Math.max(20, x.l));
  const n = Math.min(7, x.n);
  const p5 = x.p >= 5 ? 1 : 0;
  const r = Math.min(20, x.r);
  return [1, l - L20, ...NOS.map((k) => Math.max(0, l - k)), n - 3.5, Math.max(0, n - 4), Math.max(0, n - 4.5), Math.max(0, n - 5.5), x.s * (n - 4.5), x.s * Math.max(0, n - 5.5),
    p5, Math.max(0, Math.min(4, x.p) - 1), x.s, x.z, x.a, r, Math.max(0, r - 8), x.s * (l - L100), p5 * (l - L100),
    p5 * (x.n - 4.4), p5 * Math.max(0, x.n - 4.8), p5 * Math.max(0, l - L700), p5 * Math.max(0, l - L2000), x.i || 0];
}

const PZ = 1 + 1 + NOS.length + 6 + 3; // onde começa o Z-Move na lista de traços

function resolver(A, c) {
  const n = c.length;
  const M = A.map((l, i) => [...l, c[i]]);
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let j = i + 1; j < n; j++) if (Math.abs(M[j][i]) > Math.abs(M[p][i])) p = j;
    [M[i], M[p]] = [M[p], M[i]];
    if (Math.abs(M[i][i]) < 1e-12) return null;
    for (let j = i + 1; j < n; j++) { const q = M[j][i] / M[i][i]; if (q) for (let k = i; k <= n; k++) M[j][k] -= q * M[i][k]; }
  }
  const x = new Array(n).fill(0);
  for (let i = n - 1; i >= 0; i--) { let s = M[i][n]; for (let k = i + 1; k < n; k++) s -= M[i][k] * x[k]; x[i] = s / M[i][i]; }
  return x;
}

// Ajusta o modelo às vendas de uma moeda. Preços fora da curva (trocas combinadas, por exemplo) pesam menos.
function ajustar(vendas, moeda, agora = Date.now(), tm = TM_MEDIDO[moeda]) {
  const vs = vendas.filter((v) => v.m === moeda && v.v > 1 && v.em <= agora);
  if (vs.length < 300) return null;
  const X = vs.map(tracos);
  const y = vs.map((v) => Math.log(v.v));
  const k = X[0].length;
  const idade = vs.map((v) => Math.pow(0.5, (agora - v.em) / N.DIA_MS / 10));
  const grupos = new Map();
  vs.forEach((v, i) => { const a = grupos.get(v.e); if (a) a.push(i); else grupos.set(v.e, [i]); });
  const especie = new Map();
  let b = null;
  let res = y;
  let escala = 1;
  const prever = (i) => { let p = especie.get(vs[i].e) ?? 0; for (let a = 0; a < k; a++) p += X[i][a] * b[a]; return p; };
  for (let volta = 0; volta < 6; volta++) {
    const w = idade.map((q, i) => q * (b ? Math.min(1, 1.2 * escala / Math.max(1e-6, Math.abs(res[i]))) : 1));
    const A = Array.from({ length: k }, () => new Array(k).fill(0));
    const c = new Array(k).fill(0);
    for (let i = 0; i < vs.length; i++) {
      const x = X[i];
      const yi = y[i] - (especie.get(vs[i].e) ?? 0);
      for (let a = 0; a < k; a++) { if (!x[a]) continue; const t = w[i] * x[a]; c[a] += t * yi; for (let d = 0; d <= a; d++) A[a][d] += t * x[d]; }
    }
    for (let a = 0; a < k; a++) { A[a][a] += a ? 2 : 1e-6; for (let d = 0; d < a; d++) A[d][a] = A[a][d]; }
    if (tm) for (const [i, v] of [[PZ, tm.z], [PZ + 1, tm.a], [PZ + 2, tm.r], [PZ + 3, tm.r8]]) { A[i][i] += TM_FIRMEZA; c[i] += (TM_FIRMEZA + 2) * v; }
    A[k - 1][k - 1] += IV_FIRMEZA; c[k - 1] += (IV_FIRMEZA + 2) * IV_PADRAO;
    const novo = resolver(A, c);
    if (!novo) return null;
    b = novo;
    for (const [e, is] of grupos) {
      let s = 0;
      let q = 0;
      for (const i of is) { let p = 0; for (let a = 0; a < k; a++) p += X[i][a] * b[a]; s += w[i] * (y[i] - p); q += w[i]; }
      especie.set(e, s / (q + 2));
    }
    res = vs.map((_, i) => y[i] - prever(i));
    const abs = res.map(Math.abs).sort((p, q) => p - q);
    escala = Math.max(0.05, 1.48 * abs[abs.length >> 1]);
  }
  return { moeda, b, especie, escala, n: vs.length, comIv: vs.filter((v) => v.i).length, p5: vs.filter((v) => v.p >= 5 && !v.s) };
}

const base = (m, x) => { const t = tracos(x); let p = m.especie.get(x.e) ?? 0; for (let a = 0; a < t.length; a++) p += t[a] * m.b[a]; return p; };

function quantil(pares, q) {
  const total = pares.reduce((s, x) => s + x[1], 0);
  let soma = 0;
  for (const [v, w] of pares) { soma += w; if (soma >= q * total) return v; }
  return pares[pares.length - 1][0];
}

// Largura mínima da faixa de preço, para cada lado (em logaritmo): a que segurou perto de 60% das vendas reais no teste de dezembro de 2026
function folga(alvo, moeda, soma) {
  const p5 = alvo.p >= 5 && !alvo.s;
  if (moeda === 'gold') return p5 ? 0.6 : alvo.l > 700 ? 0.36 : 0.18;
  return p5 ? 0.75 : alvo.s ? 0.4 : alvo.l > 700 ? (soma >= 6 ? 0.45 : 0.85) : soma >= 6 ? 0.2 : 1.1;
}

// De onde sai o preço: cada característica e por quanto ela multiplica, partindo de um da mesma espécie no nível 100, P1, nota 3,5 e IVs em lugar neutro
function passos(modelo, alvo, justo) {
  const x = { e: alvo.e, l: 100, n: 3.5, p: 1, s: 0, z: 0, a: 0, r: 0, i: 0 };
  let antes = base(modelo, x);
  const out = [{ k: 'base', valor: Math.exp(antes) }];
  const anda = (k, mudar) => { Object.assign(x, mudar); const agora = base(modelo, x); out.push({ k, vezes: Math.exp(agora - antes), valor: Math.exp(agora) }); antes = agora; };
  if (alvo.s) anda('shiny', { s: 1 });
  anda('potenciaNota', { p: alvo.p, n: alvo.n });
  anda('nivel', { l: alvo.l });
  if (alvo.r) anda('refino', { r: alvo.r });
  if (alvo.z) anda('zmove', { z: alvo.z });
  if (alvo.a) anda('aoe', { a: alvo.a });
  if (alvo.i !== null && alvo.i !== undefined) anda('ivs', { i: alvo.i });
  out.push({ k: 'vendas', vezes: justo / Math.exp(antes), valor: justo });
  return out;
}

// alvo e vendas no formato de N.deFicha. Devolve { justo, logo, baixo, alto, n, confianca, exemplos }: logo = para vender rápido; baixo e alto = a faixa em que costuma sair
function precificar(modelo, alvo, vendas, agora = Date.now()) {
  if (!modelo) return { justo: null, baixo: null, alto: null, n: 0, confianca: 'nenhuma', exemplos: [] };
  const centro = base(modelo, alvo);
  const pares = [];
  const perto = [];
  let soma = 0;
  // P5 vende pouco por espécie: P5 de outras espécies, com nível e nota parecidos, ajudam um pouco
  const outras = alvo.p >= 5 && !alvo.s ? modelo.p5 : [];
  for (const [v, daCasa] of [...vendas.map((x) => [x, 1]), ...outras.map((x) => [x, 0])]) {
    if ((v.e === alvo.e) !== !!daCasa || v.m !== modelo.moeda || !(v.v > 0) || v.em > agora) continue;
    const dn = (alvo.n - v.n) / K.nota;
    const dl = (Math.log(Math.max(1, alvo.l)) - Math.log(Math.max(1, v.l))) / K.nivel;
    const dr = (alvo.r - v.r) / K.refino;
    let w = Math.exp(-(dn * dn + dl * dl + dr * dr) / 2) * Math.pow(0.5, (agora - v.em) / N.DIA_MS / K.dias);
    const igual = alvo.s === v.s && (alvo.p >= 5) === (v.p >= 5); // vendas sem o mesmo TM entram, com menos peso e o preço corrigido
    if (alvo.s !== v.s) w *= K.outroShiny;
    if (alvo.z !== v.z || alvo.a !== v.a) w *= K.outroTm;
    if ((alvo.p >= 5) !== (v.p >= 5)) w *= K.outroP5;
    if (!daCasa) w *= K.vizinhoP5;
    if (w < 0.005) continue;
    pares.push([Math.log(v.v) - base(modelo, v), w]);
    if (!daCasa) continue;
    soma += w;
    if (igual && w >= 0.02) perto.push([w, v]);
  }
  // o que o modelo pensa entra como uma venda a mais, espalhada pela incerteza dele
  for (const d of [-0.67, 0, 0.67]) pares.push([d * modelo.escala, K.modelo / 3]);
  pares.sort((a, b) => a[0] - b[0]);
  const preco = (q) => Math.max(2, Math.round(Math.exp(centro + quantil(pares, q))));
  const justo = preco(0.5);
  const baixo = Math.min(justo, preco(0.2));
  const alto = Math.max(justo, preco(0.8));
  const espalha = Math.log(alto / baixo);
  const confianca = soma >= 6 && espalha < 0.75 ? 'alta' : soma >= 1.5 && espalha < 1.25 ? 'media' : 'baixa';
  const h = folga(alvo, modelo.moeda, soma);
  return { justo, logo: baixo, baixo: Math.max(1, Math.min(baixo, Math.round(justo * Math.exp(-h)))), alto: Math.max(alto, Math.round(justo * Math.exp(h))), n: perto.length, soma, confianca, exemplos: perto.sort((a, b) => b[0] - a[0]).slice(0, 6).map((x) => x[1]) };
}

module.exports = { PZ, ajustar, precificar, passos, base, K };
