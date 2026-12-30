'use strict';
const $ = (s, r = document) => r.querySelector(s);
// Monta elementos. Texto vindo do jogo (nomes de jogadores) entra sempre como texto, nunca como HTML.
function h(tag, attrs, ...filhos) {
  const [nome, ...cls] = tag.split('.');
  const el = document.createElement(nome || 'div');
  if (cls.length) el.className = cls.join(' ');
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className += ` ${v}`;
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...filhos.flat(Infinity).filter((x) => x !== null && x !== undefined && x !== false).map((x) => (x instanceof Node ? x : String(x))));
  return el;
}
const I = (n) => Math.round(n).toLocaleString('pt-BR');
function curto(v) {
  if (v === null || v === undefined) return '–';
  const a = Math.abs(v);
  const f = (d, s, c) => `${(v / d).toLocaleString('pt-BR', { maximumFractionDigits: c })} ${s}`;
  return a >= 1e9 ? f(1e9, 'bi', 2) : a >= 1e6 ? f(1e6, 'mi', 1) : a >= 1e4 ? f(1e3, 'mil', 0) : I(v);
}
const din = (v, m) => (v === null || v === undefined ? h('span.fraco', null, '–') : h(m === 'orb' ? 'span.gema' : 'span.moeda', { title: I(v) }, m === 'orb' ? `${I(v)} gemas` : `${curto(v)} coins`));
const pct = (v) => `${Math.round(v * 100)}%`;
const quando = (t) => { const s = (Date.now() - t) / 1000; return s < 60 ? 'agora' : s < 3600 ? `há ${Math.floor(s / 60)} min` : s < 86400 ? `há ${Math.floor(s / 3600)} h` : `há ${Math.floor(s / 86400)} d`; };
window.__erros = [];
window.addEventListener('error', (e) => window.__erros.push(e.message));
window.addEventListener('unhandledrejection', (e) => window.__erros.push(String(e.reason?.stack ?? e.reason)));
let E = null; // último estado
let listaEspecies = null;

// ---- Conversa com o motor ----
// Cada pedido leva um número e espera a resposta com o mesmo número. Trocar de aba do programa vai separado.
const app = window.chrome.webview;
const pendentes = new Map();
let proximo = 1;
function mandar(acaoNome, dados) {
  const pedido = proximo++;
  app.postMessage({ acao: acaoNome, dados, pedido, nova: !listaEspecies });
  return new Promise((ok) => pendentes.set(pedido, ok));
}
async function acao(nome, dados) {
  const r = await mandar(nome, dados);
  if (r?.erro) { recado(r.erro, 'erro'); return null; }
  return r?.r ?? true;
}
let relogioRecado;
function recado(texto, tipo = 'info') {
  const el = $('#recado');
  el.className = tipo;
  el.textContent = texto;
  el.title = texto;
  clearTimeout(relogioRecado);
  relogioRecado = setTimeout(() => { el.textContent = ''; }, tipo === 'erro' || tipo === 'atencao' ? 15000 : 6000);
}
// Botão que mostra que está trabalhando
function botao(texto, fn, cls = '') {
  const b = h(`button${cls}`, { onclick: async () => { b.disabled = true; try { await fn(b); } finally { b.disabled = false; } } }, texto);
  return b;
}
function perguntar(titulo, partes, sim, cls = '.forte') {
  return new Promise((ok) => {
    const d = $('#dlg');
    const fim = (v) => { d.close(); ok(v); };
    d.replaceChildren(h('h1', null, titulo), ...partes.map((p) => (p instanceof Node ? p : h('p', null, p))), h('.linha', null, h('button', { onclick: () => fim(false) }, 'Cancelar'), h(`button${cls}`, { onclick: () => fim(true) }, sim)));
    d.oncancel = () => ok(false);
    d.showModal();
  });
}
// Copia para a área de transferência, para colar no campo do jogo
async function copiar(texto, oque = 'Copiado') {
  try { await navigator.clipboard.writeText(String(texto)); } catch { const t = h('textarea', { style: 'position:fixed;opacity:0' }, String(texto)); document.body.append(t); t.select(); document.execCommand('copy'); t.remove(); }
  recado(`${oque}. Cole no jogo com Ctrl+V.`, 'pvp');
}
// O valor que vai no campo do jogo, com um botão que copia só os números
const copiavel = (v, mostra, oque) => h('button.copia', { title: 'Copiar', onclick: () => copiar(v, oque) }, mostra);
const CONF = { alta: ['bom', 'preço bem conhecido'], media: ['', 'preço razoável'], baixa: ['ruim', 'preço incerto'], nenhuma: ['ruim', 'sem vendas'] };
// "400.000", "400 mil", "1,5 mi", "400k" → número
function lerNumero(t) { const x = /^([\d.,\s]+)\s*(k|mil|mi|m|kk|bi|b)?$/i.exec(String(t ?? '').trim()); if (!x) return NaN; const vez = { k: 1e3, mil: 1e3, mi: 1e6, m: 1e6, kk: 1e6, bi: 1e9, b: 1e9 }[(x[2] ?? '').toLowerCase()] ?? 1; const n = x[1].replace(/\s/g, ''); return Math.round(Number(/[.,]\d{3}(?:\D|$)/.test(n) ? n.replace(/[.,](?=\d{3}(?:\D|$))/g, '').replace(',', '.') : n.replace(',', '.')) * vez); }
// O que está por trás do preço: a faixa, a venda dele mesmo, um igual à venda e o aviso de raro
function porqueDoPreco(p) {
  const x = p?.melhor ? p[p.melhor] : null; if (!x?.justo) return null; const m = p.melhor; const l = [];
  if (x.propria) l.push(h('li', null, x.propria.dito ? 'Ele já foi vendido por cerca de ' : 'Ele já foi vendido por ', h('b', null, dinc(x.propria.v, x.propria.m)), x.propria.dito ? ', segundo quem viu a venda.' : ` (${quando(x.propria.em)}, no nível ${I(x.propria.l)}).`));
  if (x.teto) l.push(h('li', null, 'Há um igual ou melhor no RMT por ', h('b', null, dinc(x.teto.preco, m)), `, nível ${I(x.teto.nivel)}: ninguém deve pagar mais que isso.`));
  if (x.raro) l.push(h('li', null, 'Raríssimo: quase não há venda igual para comparar, e o preço final é o que os dois combinarem.'));
  l.push(h('li', null, `Costuma ficar entre ${curto(x.baixo)} e ${dinc(x.alto, m)}`, x.n ? `, com ${I(x.n)} ${x.n === 1 ? 'venda parecida' : 'vendas parecidas'}.` : '. Sem venda parecida: vem do que o mercado paga por nível, nota, potência e família.'));
  return h('ul.porque', null, l);
}
const selo = (c) => h('span.selo', { class: CONF[c]?.[0] ?? '' }, CONF[c]?.[1] ?? c);
const IVS = { hp: 'HP', atk: 'Atq', def: 'Def', spAtk: 'AtqEsp', spDef: 'DefEsp', speed: 'Vel' };
function celIvs(f, iv) {
  if (!iv) return h('td', null, '–');
  const cor = iv.pontosDano >= 70 ? 'bom' : iv.pontosDano < 35 ? 'ruim' : '';
  const [um, dois] = iv.ataque === 'especial' ? ['Atq. especial', 'Ataque'] : ['Ataque', 'Atq. especial'];
  const usa = iv.parteAtaque >= 75 ? `usa ${um}: ${iv.ivAtaque} de 32` : `usa ${um} (${iv.ivAtaque}) e ${dois} (${iv.ivOutroAtaque})`;
  return h('td', { title: `Com os mesmos IVs, este arranjo dá mais dano que ${iv.pontosDano}% dos arranjos possíveis e é melhor no geral que ${iv.pontos}% deles.` },
    h('span', { class: cor }, `${iv.pontosDano >= 70 ? 'IVs nos lugares certos' : iv.pontosDano < 35 ? 'IVs fora do lugar' : 'IVs razoáveis'}`), h('small', null, `dano ${iv.pontosDano}/100, geral ${iv.pontos}/100`), h('small', null, usa), h('small.ivlinha', null, Object.entries(IVS).map(([k, n]) => h('span', { class: iv.cores?.[k] === 'nada' ? 'apagado' : '' }, `${n} `, h('b.ivl', { class: `iv-${iv.cores?.[k] ?? 'meio'}` }, String(f.ivs[k]))))));
}
const descr = (f) => (f ? h('small', null, [`Nv ${I(f.level)}`, `nota ${Number(f.nota).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}`, `P${f.potencia}`, f.shiny ? 'shiny' : '', f.tmElemental ? 'Z-Move' : '', f.tmAoe ? 'área' : ''].filter(Boolean).join('  ')) : null);
const varia = (v) => (v === null || v === undefined ? h('span.fraco', null, '–') : h('span', { class: v > 0.03 ? 'bom' : v < -0.03 ? 'ruim' : 'fraco' }, `${v > 0 ? '▲ +' : v < 0 ? '▼ ' : ''}${(v * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`));
let moedaMon = 'gold';
const escolhaMoeda = () => h('.linha', null, [['gold', 'Coins'], ['orb', 'Gemas']].map(([k, n]) => h(`button${moedaMon === k ? '.forte' : ''}`, { onclick: () => { moedaMon = k; desenhar(true); } }, n)));
const dinc = (v, m) => `${m === 'orb' ? I(v) : curto(v)} ${m === 'orb' ? (Math.abs(Math.round(v)) === 1 ? 'gema' : 'gemas') : 'coins'}`;
const MEDIDAS = { lucro: 'Lucro de revenda', vendido: 'Vendido', comprado: 'Comprado' };
const SERIES = [['gold', 'Coins'], ['orb', 'Gemas']];
// Um eixo só: as gemas entram em coins pelo câmbio do momento, para dar para comparar as duas
function graficoDias(dias, k, cambio) {
  const W = 1120; const H = 230; const esq = 74; const base = 26; const topoG = 12;
  const val = (d, m) => (m === 'orb' ? d.orb[k] * (cambio ?? 0) : d.gold[k]);
  const todos = dias.flatMap((d) => SERIES.map(([m]) => val(d, m)));
  const max = Math.max(0, ...todos); const min = Math.min(0, ...todos);
  if (!max && !min) return h('.vazio', null, 'Nada nesses dias.');
  const passo = (() => { const bruto = (max - min) / 4; const e = 10 ** Math.floor(Math.log10(bruto)); return [1, 2, 2.5, 5, 10].map((x) => x * e).find((x) => x >= bruto); })();
  const cima = Math.ceil(max / passo) * passo; const baixo = Math.floor(min / passo) * passo;
  const y = (x) => topoG + (1 - (x - baixo) / (cima - baixo)) * (H - topoG - base);
  const vao = (W - esq) / dias.length; const larg = Math.min(24, (vao - 8) / 2);
  const NS = 'http://www.w3.org/2000/svg';
  const el = (n, a, t) => { const e = document.createElementNS(NS, n); for (const [q, z] of Object.entries(a)) e.setAttribute(q, z); if (t !== undefined) e.textContent = t; return e; };
  const s = el('svg', { viewBox: `0 0 ${W} ${H}`, class: 'dias', role: 'img', 'aria-label': `${MEDIDAS[k]} por dia, em coins e em gemas` });
  for (let t = baixo; t <= cima + passo / 2; t += passo) { s.append(el('line', { x1: esq, x2: W, y1: y(t), y2: y(t), class: Math.abs(t) < passo / 2 ? 'zero' : 'grade' }), el('text', { x: esq - 8, y: y(t) + 4, class: 'eixo', 'text-anchor': 'end' }, curto(Math.abs(t) < passo / 1e6 ? 0 : t))); }
  const dica = h('.dica', { hidden: true });
  dias.forEach((d, i) => {
    const meio = esq + i * vao + vao / 2; const data = new Date(d.dia).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
    SERIES.forEach(([m], q) => {
      const z = val(d, m); if (!z) return;
      const x = q ? meio + 1 : meio - 1 - larg;
      const alt = Math.max(2, Math.abs(y(z) - y(0))); const c = Math.min(4, alt, larg / 2);
      const y0 = y(0); const y1 = z > 0 ? y0 - alt : y0 + alt; const v = z > 0 ? c : -c;
      s.append(el('path', { d: `M${x} ${y0}V${y1 + v}Q${x} ${y1} ${x + c} ${y1}H${x + larg - c}Q${x + larg} ${y1} ${x + larg} ${y1 + v}V${y0}Z`, class: `serie-${m}` }));
    });
    if (dias.length <= 10 || (dias.length - 1 - i) % 5 === 0) s.append(el('text', { x: meio, y: H - 8, class: 'eixo', 'text-anchor': 'middle' }, data));
    const alvo = el('rect', { x: esq + i * vao, y: 0, width: vao, height: H - base, fill: 'transparent' });
    alvo.addEventListener('mouseenter', () => { dica.hidden = false; dica.replaceChildren(h('b', null, data), ...Object.entries(MEDIDAS).map(([q, n]) => h('div', null, `${n}: ${dinc(d.gold[q], 'gold')} e ${dinc(d.orb[q], 'orb')}`)), h('div.fraco', null, `${I(d.gold.compras + d.orb.compras)} compras e ${I(d.gold.vendas + d.orb.vendas)} vendas`)); dica.style.left = `${Math.min(72, ((esq + i * vao) / W) * 100)}%`; });
    alvo.addEventListener('mouseleave', () => { dica.hidden = true; });
    s.append(alvo);
  });
  return h('.graf', null, h('.legenda', null, SERIES.map(([m, n]) => h('span', null, h(`i.serie-${m}`), n)), h('span.fraco', null, cambio ? `gemas convertidas pelo câmbio de agora: 1 gema = ${curto(cambio)} coins` : 'ainda sem câmbio: as gemas aparecem só nos números')), s, dica);
}
const grupo = (opcoes, atual, fn) => h('.grupo', { role: 'group' }, opcoes.map(([k, n]) => h('button', { 'aria-pressed': String(atual === k), onclick: () => { fn(k); desenhar(true); } }, n)));
const acharEspecie = (nome) => (listaEspecies ?? []).find(([, n]) => n.toLowerCase() === String(nome).trim().toLowerCase());
const listaDeEspecies = () => h('datalist', { id: 'especies' }, (listaEspecies ?? []).map(([, n]) => h('option', { value: n })));
const nomeConta = (id) => E.contas.find((c) => c.id === Number(id))?.nome ?? `Conta ${id}`;
const FILEIRAS = [6, 8, 8, 4, 4];
// Os bonecos: a tela abre com o lugar deles e a imagem entra quando chega, sem redesenhar nada
const bonecosProntos = new Map(); // 'id' ou 'ids' (shiny) → imagem
const bonecosPedidos = new Map();
// o desenho guardado, ou um círculo com as cores dos tipos e as duas primeiras letras
const figura = (v) => (typeof v === 'string' ? h('img', { src: v, alt: '' }) : h('span.sembo', { style: `background:linear-gradient(135deg, ${CORES_TIPO[v.t[0]] ?? '#777'} 50%, ${CORES_TIPO[v.t[1] ?? v.t[0]] ?? '#777'} 50%)` }, v.n));
const chaveBoneco = (especie, shiny) => `${especie}${shiny ? 's' : ''}`;
function boneco(especie, shiny, cls = '') {
  if (!(Number(especie) > 0)) return null;
  const k = chaveBoneco(Number(especie), shiny);
  return h(`span.boneco${shiny ? '.sh' : ''}${cls}`, { 'data-b': k, ...(shiny ? { title: 'Shiny' } : { 'aria-hidden': 'true' }) }, bonecosProntos.has(k) ? figura(bonecosProntos.get(k)) : null);
}
async function pintarBonecos() {
  const faltam = [...new Set([...document.querySelectorAll('.boneco[data-b]:empty')].map((x) => x.dataset.b))].filter((k) => Date.now() - (bonecosPedidos.get(k) ?? 0) > 60e3);
  for (let i = 0; i < faltam.length; i += 20) {
    const lote = faltam.slice(i, i + 20);
    for (const k of lote) bonecosPedidos.set(k, Date.now());
    const r = await mandar('bonecos', { l: lote.map((k) => ({ id: parseInt(k, 10), shiny: k.endsWith('s') })) });
    for (const [k, v] of Object.entries(r?.r ?? {})) {
      if (!v) continue;
      bonecosProntos.set(k, v);
      for (const el of document.querySelectorAll('.boneco[data-b]:empty')) if (el.dataset.b === k) { el.append(figura(v)); el.closest('.casa')?.classList.add('comboneco'); }
    }
  }
}
const comBoneco = (especie, shiny, ...resto) => h('.quem', null, boneco(especie, shiny), h('div', null, ...resto));
// O tabuleiro do PvP como ele é no jogo: piso de madeira na água, o adversário em cima, a fileira 1 na frente e o treinador embaixo.
// time: [{ id, nome, especie, shiny, casa }]; casas: posição a mostrar no lugar da deles; antes: marca quem mudou de casa ('antes': usa casaAntes).
// mexe: { sel, casa(k, p), soltar(id, k) }: deixa clicar nas casas e arrastar.
const COLUNA0 = [2, 1, 1, 3, 3]; // em que coluna do tabuleiro de oito cada fileira começa
const fileiraDe = (k) => { let f = 0; while (k >= FILEIRAS[f]) k -= FILEIRAS[f++]; return [f, k]; };
const ondeFica = (casa) => { const [f, k] = fileiraDe(casa); return `${f + 1}ª fileira, ${k + 1}ª casa`; };
function tabuleiro(time, casas, antes, cls = '', titulo = 'lado do adversário', mexe = null) {
  let k = 0;
  return h(`.tab.jogo${cls}`, null, titulo ? h('.ladot', null, titulo) : null, h('span.meiabola', { 'aria-hidden': 'true' }), FILEIRAS.map((n, f) => h('.f', { style: `--c0:${COLUNA0[f]}` }, h('span.nf', { 'aria-hidden': 'true' }, String(f + 1)), Array.from({ length: n }, () => {
    const casa = k++;
    const p = time.find((x) => (casas[x.id] ?? x.casa) === casa);
    const mudou = p && (antes === 'antes' ? p.casaAntes !== casa : antes && p.casa !== casa);
    const at = { class: p ? `tem ${bonecosProntos.has(chaveBoneco(p.especie, p.shiny)) ? 'comboneco' : ''} ${mudou ? 'mudou' : ''} ${mexe?.sel === p.id ? 'escolhida' : ''}` : mexe?.sel ? 'alvo' : '', title: p ? `${p.nome ?? 'Pokémon'}: ${ondeFica(casa)}` : ondeFica(casa) };
    const dentro = p ? [boneco(p.especie, p.shiny), h('span.nm', null, p.nome ?? '?')] : '';
    if (!mexe) return h('.casa', at, dentro);
    return h('button.casa', { ...at, 'aria-label': p ? `${p.nome}, ${ondeFica(casa)}` : `${ondeFica(casa)}, livre`, draggable: p ? 'true' : null, onclick: () => mexe.casa(casa, p), ondragstart: (e) => { if (p) { e.dataTransfer.setData('text/x-casa', String(p.id)); e.dataTransfer.effectAllowed = 'move'; } }, ondragover: (e) => { if (e.dataTransfer.types.includes('text/x-casa')) e.preventDefault(); }, ondrop: (e) => { const id = Number(e.dataTransfer.getData('text/x-casa')); if (id) { e.preventDefault(); mexe.soltar(id, casa); } } }, dentro);
  }))), h('span.treinador', { 'aria-hidden': 'true' }));
}
const placar = (v, n) => h('span', { class: n < 2 ? '' : v / n >= 0.6 ? 'bom' : v / n <= 0.4 ? 'ruim' : '' }, `${v} de ${n}`);
const TIPOS_PT = { NORMAL: 'Normal', FIRE: 'Fogo', WATER: 'Água', ELECTRIC: 'Elétrico', GRASS: 'Planta', ICE: 'Gelo', FIGHTING: 'Lutador', POISON: 'Veneno', GROUND: 'Terra', FLYING: 'Voador', PSYCHIC: 'Psíquico', BUG: 'Inseto', ROCK: 'Pedra', GHOST: 'Fantasma', DRAGON: 'Dragão', DARK: 'Sombrio', STEEL: 'Aço', FAIRY: 'Fada' };
const n1 = (v) => (v === null || v === undefined ? '–' : v.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }));
// Nota de 1 a 10 com barra. O traço marca 5,5: metade dos duelos ganhos
const notaBarra = (v, cls = '') => h(`.nota${cls}`, { title: `força ${n1(v)} de 10` }, h('b', { class: v >= 6.5 ? 'bom' : v < 4.5 ? 'ruim' : '' }, n1(v)), h('.trilho', null, (() => { const i = h('i'); i.style.width = `${((v - 1) / 9) * 100}%`; return i; })()));
const tempo = (horas) => (horas === null || horas === undefined ? null : horas < 1 ? 'menos de 1 hora' : horas < 48 ? `${Math.round(horas)} horas` : `${(horas / 24).toLocaleString('pt-BR', { maximumFractionDigits: horas < 240 ? 1 : 0 })} dias`);

// 27,4 mi, 27400000, 27.400.000 e 500 mil viram número
function lerPreco(t) {
  const s = String(t).trim().toLowerCase();
  const m = s.match(/^([\d.,]+)\s*(bi|mi|mil|m|k|b)?\b/);
  if (!m) return null;
  const vezes = { bi: 1e9, b: 1e9, mi: 1e6, m: 1e6, mil: 1e3, k: 1e3 }[m[2]] ?? 1;
  const v = vezes === 1 ? Number(m[1].replace(/\D/g, '')) : Number(m[1].replace(/\.(?=\d{3}\b)/g, '').replace(',', '.')) * vezes;
  return Number.isFinite(v) && v > 0 ? Math.floor(v) : null;
}
const n2n = (v) => Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const juntar = (l) => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} e ${l[l.length - 1]}`);
