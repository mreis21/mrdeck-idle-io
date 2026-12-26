// Monitor do mercado: o que move o preço (nível, nota, P5, refino), preços por faixa de nível, e o pulso de itens e espécies.
const N = require('./nucleo-mercado');

const FAIXAS = [[50, 150], [150, 350], [350, 700], [700, 1200], [1200, 2000], [2000, 3500], [3500, Infinity]];
const nomeFaixa = ([a, b]) => (b === Infinity ? `${a.toLocaleString('pt-BR')} ou mais` : `${a.toLocaleString('pt-BR')} a ${(b - 1).toLocaleString('pt-BR')}`);
const quantil = (a, q) => (a.length ? a[Math.min(a.length - 1, Math.floor(q * a.length))] : null);
const ordenar = (a) => [...a].sort((x, y) => x - y);

// Resolve A·x = b (poucas incógnitas) e devolve também a inversa, para a margem de erro
function resolver(A, b) {
  const n = b.length;
  const M = A.map((l, i) => [...l, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)), b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let i = c + 1; i < n; i++) if (Math.abs(M[i][c]) > Math.abs(M[p][c])) p = i;
    if (Math.abs(M[p][c]) < 1e-9) return null;
    [M[c], M[p]] = [M[p], M[c]];
    const d = M[c][c];
    for (let j = c; j < M[c].length; j++) M[c][j] /= d;
    for (let i = 0; i < n; i++) if (i !== c) { const f = M[i][c]; if (f) for (let j = c; j < M[i].length; j++) M[i][j] -= f * M[c][j]; }
  }
  return { x: M.map((l) => l[2 * n]), inv: M.map((l) => l.slice(n, 2 * n)) };
}

// Quanto cada característica pesa no preço, comparando só Pokémon da MESMA espécie (e do mesmo grupo: shiny, TM).
// O preço é medido em proporção: "dobrar o nível multiplica o preço por X". Preços fora da curva são cortados e a conta refeita.
const FATORES = [
  ['nivel', (v) => Math.log2(Math.max(1, v.l))],
  ['nota', (v) => Math.min(v.n, 5) * 10], // por 0,1 de nota
  ['p5', (v) => (v.p >= 5 ? 1 : 0)],
  ['refino', (v) => Math.min(v.r, 20)],
];
function pesos(vendas, moeda, { especie = null, minimo = 60 } = {}) {
  let linhas = vendas.filter((v) => v.m === moeda && v.v > 1 && !v.s && !v.z && !v.a && (especie === null || v.e === especie));
  let r = null;
  for (let volta = 0; volta < 3; volta++) {
    if (linhas.length < minimo) return null;
    const grupos = new Map();
    for (const v of linhas) { const a = grupos.get(v.e) ?? []; a.push(v); grupos.set(v.e, a); }
    const X = [];
    const Y = [];
    const origem = [];
    for (const a of grupos.values()) {
      if (a.length < 4) continue;
      const xs = a.map((v) => FATORES.map(([, f]) => f(v)));
      const ys = a.map((v) => Math.log(v.v));
      const mx = FATORES.map((_, k) => xs.reduce((s, x) => s + x[k], 0) / a.length);
      const my = ys.reduce((s, y) => s + y, 0) / a.length;
      a.forEach((v, i) => { X.push(xs[i].map((x, k) => x - mx[k])); Y.push(ys[i] - my); origem.push(v); });
    }
    const usados = FATORES.map((_, k) => k).filter((k) => X.reduce((s, x) => s + x[k] * x[k], 0) > 1e-6 && X.filter((x) => Math.abs(x[k]) > 1e-9).length >= 15);
    if (X.length < minimo || !usados.length) return null;
    const A = usados.map((i) => usados.map((j) => X.reduce((s, x) => s + x[i] * x[j], 0) + (i === j ? 1e-6 : 0)));
    const b = usados.map((i) => X.reduce((s, x, t) => s + x[i] * Y[t], 0));
    const sol = resolver(A, b);
    if (!sol) return null;
    const erro = Y.map((y, t) => y - usados.reduce((s, k, i) => s + sol.x[i] * X[t][k], 0));
    const gl = Math.max(1, X.length - usados.length - grupos.size);
    const s2 = erro.reduce((s, e) => s + e * e, 0) / gl;
    r = { n: X.length, especies: grupos.size, desvio: Math.sqrt(s2), fatores: {} };
    usados.forEach((k, i) => {
      const ep = Math.sqrt(s2 * sol.inv[i][i]);
      const c = sol.x[i];
      r.fatores[FATORES[k][0]] = { vezes: Math.exp(c), min: Math.exp(c - 1.96 * ep), max: Math.exp(c + 1.96 * ep), firme: Math.abs(c) > 1.96 * ep };
    });
    const lim = 2.5 * r.desvio;
    const boas = new Set(origem.filter((_, t) => Math.abs(erro[t]) <= lim));
    if (boas.size === linhas.length || volta === 2) break;
    linhas = linhas.filter((v) => boas.has(v));
  }
  return r;
}

// Preço do meio em cada faixa de nível de uma espécie (Pokémon comum: sem shiny, sem TM, sem P5)
function faixasDaEspecie(vendas, moeda) {
  const v = vendas.filter((x) => x.m === moeda && !x.s && !x.z && !x.a && x.p < 5);
  return FAIXAS.map((f) => {
    const p = ordenar(v.filter((x) => x.l >= f[0] && x.l < f[1]).map((x) => x.v));
    return { faixa: nomeFaixa(f), de: f[0], n: p.length, meio: quantil(p, 0.5), baixo: quantil(p, 0.25), alto: quantil(p, 0.75) };
  });
}

// A mesma pergunta para o mercado todo: em relação ao preço da faixa mais baixa DA MESMA espécie, quanto cada faixa custa
function faixasGerais(porEspecie, moeda) {
  const razoes = FAIXAS.map(() => []);
  for (const vendas of porEspecie.values()) {
    const f = faixasDaEspecie(vendas, moeda);
    if (f[0].n < 5) continue;
    f.forEach((x, i) => { if (x.n >= 2) razoes[i].push(x.meio / f[0].meio); });
  }
  return FAIXAS.map((f, i) => { const r = ordenar(razoes[i]); return { faixa: nomeFaixa(f), de: f[0], especies: r.length, vezes: quantil(r, 0.5) }; });
}

// Movimento por espécie: vendas nas últimas 24 h e preço do meio agora contra o das 24 h anteriores
function especies(porEspecie, agora, moeda) {
  const out = [];
  for (const [e, vendas] of porEspecie) {
    const v = vendas.filter((x) => x.m === moeda && !x.s && !x.z && !x.a && x.p < 5 && agora - x.em < 2 * N.DIA_MS);
    const hoje = v.filter((x) => agora - x.em < N.DIA_MS);
    if (hoje.length < 3) continue;
    const comum = (a) => ordenar(a.filter((x) => x.l < 150).map((x) => x.v)); // compara nível igual com nível igual
    const h = comum(hoje);
    const o = comum(v.filter((x) => agora - x.em >= N.DIA_MS));
    out.push({ e, vendas: hoje.length, meio: quantil(h, 0.5) ?? quantil(ordenar(hoje.map((x) => x.v)), 0.5), maior: Math.max(...hoje.map((x) => x.v)), variacao: h.length >= 5 && o.length >= 5 ? quantil(h, 0.5) / quantil(o, 0.5) - 1 : null });
  }
  return out.sort((a, b) => b.vendas - a.vendas);
}

// Um item agora: menor preço à venda contra o que as pessoas pagaram, nas duas moedas, e o caminho do preço
function itens({ pisos, nomes, vendas, historico = {}, agora }) {
  const out = [];
  const comPiso = new Set([...pisos.keys()].map((id) => nomes.get(id)));
  const soVendas = [...new Set(vendas.map((v) => v.nome))].filter((n) => !comPiso.has(n)).map((n) => [n, { anuncios: null, unidades: null }]); // vendido há pouco, mas sem o preço de agora
  for (const [id, r] of [...pisos, ...soVendas]) {
    const nome = nomes.get(id) ?? (typeof id === 'string' ? id : null);
    if (!nome) continue;
    const m = {};
    for (const moeda of ['gold', 'orb']) {
      const piso = moeda === 'gold' ? r.minGold : r.minOrb;
      const est = N.estimarItem(nome, vendas, moeda, agora);
      const dia = vendas.filter((v) => v.nome === nome && v.m === moeda && agora - v.em < N.DIA_MS).reduce((s, v) => s + v.q, 0);
      const h = historico[id] ?? [];
      const k = moeda === 'gold' ? 1 : 2;
      const antigo = h.find((p) => agora - p[0] <= 25 * 3600e3 && agora - p[0] >= 20 * 3600e3 && p[k] > 0);
      m[moeda] = { piso: piso ?? null, justo: est.justo, confianca: est.confianca, vendidosDia: dia, relacao: piso > 0 && est.justo ? piso / est.justo - 1 : null,
        dia: antigo && piso > 0 ? piso / antigo[k] - 1 : null, linha: h.slice(-48).map((p) => p[k]).filter((x) => x > 0) };
    }
    out.push({ id, nome, anuncios: r.anuncios, unidades: r.unidades, ...m });
  }
  return out.sort((a, b) => (b.gold.vendidosDia + b.orb.vendidosDia) - (a.gold.vendidosDia + a.orb.vendidosDia) || b.anuncios - a.anuncios);
}
module.exports = { FAIXAS, pesos, faixasDaEspecie, faixasGerais, especies, itens, resolver };
