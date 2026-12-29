// Preço dos raros: shiny e P5. Eles são poucos e o modelo do mercado inteiro errava feio neles (um P5 shiny saía por centenas de gemas).
// Aqui cada um tem a própria conta, feita só com as vendas do grupo: nível, nota, potência, qualidade, soma e lugar dos IVs, refino, Z-Move,
// TM em área, força da espécie, Mega e última evolução, mais o quanto o mercado paga pela família e pela espécie.
// Medido em 1.188 vendas de dezembro de 2026, cada bloco previsto só com as vendas anteriores a ele: o erro típico do shiny caiu de 37% para 26%
// (P3 e P4: de 60% para 42%) e o do P5 em gemas, de 50% para 42%. Sem ter visto nenhum P5 shiny vendido, deu 213 mil gemas para um que saiu por mais de 400 mil;
// a conta de antes dava 338 gemas. Em nota acima de 7, onde quase não há venda, os anúncios abertos servem de limite. P5 em coins continua na conta do mercado inteiro, que ali errou menos.
const { especieDe } = require('./motor-pvp');
const { ehMega } = require('./nota-jogo');
const { comumDe } = require('./figuras');
const EVO = require('./evolucoes.json');

const DIA = 864e5;
const LN = Math.log;
const POS = (x) => Math.max(0, x);
const PAI = new Map(); for (const [a, l] of Object.entries(EVO)) for (const [b] of l) PAI.set(Number(b), Number(a));
const IVS_MEDIO = 99;
const MIN_VENDAS = { shiny: 120, p5: 120 };
const PESO_TETO = 0.7; // um anúncio aberto só ensina quando está abaixo da conta: ninguém paga mais do que está sendo pedido
const TROCA = -1.6; // pedido por menos de um quinto do que vale é troca combinada ou isca, não preço
const RIDGE = 0.5; const FIRMEZA = 1.5; const MEIA_VIDA = 10;
const K = { nota: 0.35, nivel: 0.6, potencia: 2, outraEvolucao: 0.35, outraMoeda: 0.6, dias: 10, modelo: 1, propria: 3, diasPropria: 20 };

const guardadas = new Map();
// A família pela primeira evolução (Megas e versões especiais contam na espécie comum delas), a última evolução e a força da espécie
function infoDe(e) {
  let i = guardadas.get(e); if (i) return i;
  const comum = comumDe(e); let raiz = comum; for (let n = 0; PAI.has(raiz) && n < 4; n++) raiz = PAI.get(raiz);
  const b = especieDe(e)?.b ?? [];
  i = { raiz, final: EVO[comum]?.length ? 0 : 1, mega: ehMega(e) ? 1 : 0, b: ((b.slice(0, 6).reduce((s, x) => s + x, 0) || 500) - 500) / 100 };
  guardadas.set(e, i); return i;
}
const somaIvs = (x) => x.t ?? (x.iv ? (x.t = x.iv.split('.').reduce((s, y) => s + Number(y), 0)) : IVS_MEDIO);
function comeco(x) { const l = LN(Math.max(20, x.l)); const r = Math.min(20, x.r || 0); return [l, [1, l - LN(20), x.z, x.a, r, POS(r - 8), x.i || 0]]; }
const TRACOS = {
  shiny(x) {
    const [l, c] = comeco(x); const f = infoDe(x.e); const n = x.n - 6;
    for (const k of [100, 300, 1000, 3000]) c.push(POS(l - LN(k)));
    c.push(n, POS(n - 0.5), POS(n - 1), x.p - 1, POS(x.p - 2), POS(x.p - 4), x.q - 1.3, POS(x.q - 1.5), f.b, f.mega, f.final * (l - LN(100)), Math.min(1.2, n) * (l - LN(300)), (somaIvs(x) - 100) / 50); // acima da nota 7,2 quase não há venda: o peso do nível para de crescer
    return c;
  },
  p5(x) {
    const [l, c] = comeco(x); const f = infoDe(x.e); const n = x.n - 4.4;
    for (const k of [100, 300, 700, 1500, 3000]) c.push(POS(l - LN(k)));
    c.push(n, POS(n - 0.4), POS(n - 0.8), f.b, f.mega, f.final * (l - LN(100)), n * (l - LN(300)), x.q - 1.3, (somaIvs(x) - 100) / 50, x.m === 'orb' ? 1 : 0);
    return c;
  },
};
const grupoDe = (x) => (x.s ? 'shiny' : x.p >= 5 ? 'p5' : null);

function resolver(A, c) {
  const n = c.length; const M = A.map((l, i) => [...l, c[i]]);
  for (let i = 0; i < n; i++) {
    let p = i; for (let j = i + 1; j < n; j++) if (Math.abs(M[j][i]) > Math.abs(M[p][i])) p = j;
    [M[i], M[p]] = [M[p], M[i]]; if (Math.abs(M[i][i]) < 1e-12) return null;
    for (let j = i + 1; j < n; j++) { const q = M[j][i] / M[i][i]; if (q) for (let k = i; k <= n; k++) M[j][k] -= q * M[i][k]; }
  }
  const x = new Array(n).fill(0);
  for (let i = n - 1; i >= 0; i--) { let s = M[i][n]; for (let k = i + 1; k < n; k++) s -= M[i][k] * x[k]; x[i] = s / M[i][i]; }
  return x;
}

function ajustarGrupo(todas, grupo, agora, anuncios) {
  const serve = (v) => grupoDe(v) === grupo && v.v > 1 && v.em <= agora && (grupo === 'p5' || v.m === 'orb'); const vendidos = todas.filter(serve); const nv = vendidos.length;
  if (nv < MIN_VENDAS[grupo]) return null; const vs = vendidos.concat(anuncios.filter(serve));
  const X = vs.map(TRACOS[grupo]); const y = vs.map((v) => LN(v.v)); const k = X[0].length; const N = vs.length;
  const idade = vs.map((v, i) => (i < nv ? 1 : PESO_TETO) * 0.5 ** ((agora - v.em) / DIA / MEIA_VIDA)); const raizes = vs.map((v) => infoDe(v.e).raiz);
  // P5 shiny quase não existe (3 no servidor em dezembro de 2026): cada venda deles conta por inteiro, em vez de ser tratada como preço fora da curva
  const unico = vs.map((v, i) => i < nv && v.s && v.p >= 5);
  let b = null; let res = null; let escala = 1; let ef = new Array(N).fill(0); let familia; let especie;
  for (let volta = 0; volta < 8; volta++) {
    const w = idade.map((q, i) => (i >= nv && !(res && res[i] < 0 && res[i] > TROCA) ? 0 : unico[i] ? 2 * q : q) * (res && !unico[i] ? Math.min(1, (1.2 * escala) / Math.max(1e-6, Math.abs(res[i]))) : 1));
    const A = Array.from({ length: k }, () => new Array(k).fill(0)); const c = new Array(k).fill(0);
    for (let i = 0; i < N; i++) { const x = X[i]; const yi = y[i] - ef[i]; for (let a = 0; a < k; a++) { if (!x[a]) continue; const t = w[i] * x[a]; c[a] += t * yi; for (let d = 0; d <= a; d++) A[a][d] += t * x[d]; } }
    for (let a = 0; a < k; a++) { A[a][a] += a ? RIDGE : 1e-6; for (let d = 0; d < a; d++) A[d][a] = A[a][d]; }
    const novo = resolver(A, c); if (!novo) return null; b = novo;
    const sobra = X.map((x, i) => y[i] - x.reduce((s, t, a) => s + t * b[a], 0));
    const media = (chaves, valores) => { const m = new Map(); chaves.forEach((q, i) => { const g = m.get(q) ?? [0, 0]; g[0] += w[i] * valores[i]; g[1] += w[i]; m.set(q, g); }); return new Map([...m].map(([q, [s, p]]) => [q, s / (p + FIRMEZA)])); };
    familia = media(raizes, sobra); const s2 = sobra.map((s, i) => s - familia.get(raizes[i]));
    especie = media(vs.map((v) => v.e), s2); ef = vs.map((v, i) => familia.get(raizes[i]) + especie.get(v.e));
    res = sobra.map((s, i) => s - ef[i]); const abs = res.slice(0, nv).map(Math.abs).sort((p, q) => p - q); escala = Math.max(0.05, 1.48 * abs[abs.length >> 1]);
  }
  const daFamilia = new Map(); vendidos.forEach((v, i) => { const l = daFamilia.get(raizes[i]); if (l) l.push([v, res[i]]); else daFamilia.set(raizes[i], [[v, res[i]]]); });
  const notas = vendidos.map((v) => v.n).sort((p, q) => p - q);
  return { grupo, b, familia, especie, escala, n: nv, tetos: res.filter((x, i) => i >= nv && x < 0).length, comIv: vendidos.filter((v) => v.i).length, daFamilia, notaMax: notas[Math.floor(nv * 0.99)], pMax: Math.max(...vendidos.map((v) => v.p)) };
}
const ajustar = (todas, agora = Date.now(), anuncios = []) => ({ shiny: ajustarGrupo(todas, 'shiny', agora, anuncios), p5: ajustarGrupo(todas, 'p5', agora, anuncios) });
const base = (m, x) => TRACOS[m.grupo](x).reduce((s, t, a) => s + t * m.b[a], (m.familia.get(infoDe(x.e).raiz) ?? 0) + (m.especie.get(x.e) ?? 0));

function quantil(pares, q) { const total = pares.reduce((s, x) => s + x[1], 0); let soma = 0; for (const [v, w] of pares) { soma += w; if (soma >= q * total) return v; } return pares[pares.length - 1][0]; }

// alvo: { e, l, n, p, q, s, z, a, r, i, t, pid }. Devolve no formato do precificador comum, em gemas ou coins
function precificar(m, alvo0, moeda, agora = Date.now()) {
  const alvo = { ...alvo0, m: moeda }; const centro = base(m, alvo); const pares = []; const perto = []; let soma = 0; let propria = null; const ll = LN(Math.max(20, alvo.l));
  for (const [v, r] of m.daFamilia.get(infoDe(alvo.e).raiz) ?? []) {
    if (v.em > agora) continue;
    const mesmo = v.e === alvo.e; const idade = (agora - v.em) / DIA;
    let w = Math.exp(-(((alvo.n - v.n) / K.nota) ** 2 + ((ll - LN(Math.max(20, v.l))) / K.nivel) ** 2 + ((alvo.p - v.p) / K.potencia) ** 2) / 2) * 0.5 ** (idade / K.dias);
    if (!mesmo) w *= K.outraEvolucao; if (v.m !== moeda) w *= K.outraMoeda;
    // a venda deste mesmo Pokémon vale mais que qualquer comparação, já corrigida pelo que ele subiu de lá para cá
    if (alvo.pid && v.pid === alvo.pid && v.m === moeda) { w = Math.max(w, K.propria * 0.5 ** (idade / K.diasPropria)); if (!propria || v.em > propria.em) propria = v; }
    if (w < 0.005) continue;
    pares.push([r, w]); soma += w; if (v.m === moeda && w >= 0.02) perto.push([w, v]);
  }
  for (const d of [-0.67, 0, 0.67]) pares.push([d * m.escala, K.modelo / 3]);
  pares.sort((a, b) => a[0] - b[0]);
  const preco = (q) => Math.max(2, Math.round(Math.exp(centro + quantil(pares, q)))); const justo = preco(0.5); const baixo = Math.min(justo, preco(0.2)); const alto = Math.max(justo, preco(0.8));
  const fora = (alvo.s && alvo.p >= 5) || alvo.p > m.pMax || alvo.n > m.notaMax + 0.2; // mais raro que tudo o que já se viu vender: a conta estica o modelo
  const espalha = LN(alto / baixo); const firme = m.grupo === 'shiny' && alvo.p <= 2;
  const confianca = propria && !fora ? 'alta' : fora ? (propria ? 'media' : 'baixa') : soma >= 6 && espalha < 0.75 ? 'alta' : firme || soma >= 1 ? 'media' : 'baixa';
  const h = propria ? 0.4 : fora ? 0.75 : m.grupo === 'p5' ? 0.6 : firme ? 0.36 : 0.58; // segura perto de 60% das vendas do teste
  return { justo, logo: baixo, baixo: Math.max(1, Math.min(baixo, Math.round(justo * Math.exp(-h)))), alto: Math.max(alto, Math.round(justo * Math.exp(h))), n: perto.length, soma, confianca, raro: fora, propria: propria && { v: propria.v, m: propria.m, em: propria.em, l: propria.l, dito: !!propria.dito }, exemplos: perto.sort((a, b) => b[0] - a[0]).slice(0, 6).map((x) => x[1]) };
}
// De onde sai o preço, passo a passo
function passos(m, alvo, moeda, justo) {
  const s = m.grupo === 'shiny'; const x = { e: alvo.e, l: 100, n: s ? 5.5 : 4.4, p: s ? 1 : 5, q: 1.3, s: s ? 1 : 0, z: 0, a: 0, r: 0, i: 0, t: IVS_MEDIO, m: moeda };
  let antes = base(m, x); const out = [{ k: 'base', valor: Math.exp(antes) }];
  const anda = (k, mudar) => { Object.assign(x, mudar); const agora = base(m, x); out.push({ k, vezes: Math.exp(agora - antes), valor: Math.exp(agora) }); antes = agora; };
  anda('potenciaNota', { p: alvo.p, n: alvo.n, q: alvo.q, t: somaIvs(alvo) }); anda('nivel', { l: alvo.l });
  if (alvo.r) anda('refino', { r: alvo.r }); if (alvo.z) anda('zmove', { z: alvo.z }); if (alvo.a) anda('aoe', { a: alvo.a }); if (alvo.i) anda('ivs', { i: alvo.i });
  out.push({ k: 'vendas', vezes: justo / Math.exp(antes), valor: justo }); return out;
}
module.exports = { ajustar, precificar, passos, base, grupoDe, infoDe, IVS_MEDIO };
