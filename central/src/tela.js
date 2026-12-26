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
  el.append(...filhos.flat(3).filter((x) => x !== null && x !== undefined && x !== false).map((x) => (x instanceof Node ? x : String(x))));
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
let sub = 'resumo';
let contaHist = 0;
let medida = 'lucro';
let diasHist = 30;
let listaEspecies = null;
let nivel = null; // preço por nível do Pokémon escolhido
let moedaMon = 'gold';
let reforcos = null;
let formaReforco = { modo: 'tudo', maxGold: '200', maxOrb: '50', potenciaMin: '1', soShiny: false, soP5: false, soPassiva: false, tipo: '', nivelMin: '1000', dias: '7', casa: 'medido' };
let contaPvp = null;
let pesquisa = null;
const testes = new Map();

// Conversa com o motor (pelo BookIdle): cada pedido leva um número e espera a resposta com o mesmo número
const app = window.chrome.webview;
// cores do tema escolhido no BookIdle
function pintar(cores) {
  const css = document.documentElement.style;
  for (const [k, v] of cores) if (/^[a-z0-9-]+$/.test(k) && /^[0-9A-F]{6}$/.test(v)) css.setProperty(`--${k}`, `#${v}`);
  const a = new Map(cores).get('acento');
  if (/^[0-9A-F]{6}$/.test(a ?? '')) { // o roxo do tema: mais escuro atrás do texto branco dos botões, mais claro nas barras
    css.setProperty('--botao', `color-mix(in srgb, #${a} 78%, #000)`); css.setProperty('--botao2', `color-mix(in srgb, #${a} 55%, #000)`); css.setProperty('--acento', `color-mix(in srgb, #${a} 65%, #fff)`);
  }
}
pintar([...new URLSearchParams(location.search)]);
const [PAG0, SUB0] = location.hash.slice(1).split('/');
const PAGINA = PAG0 === 'pvp' ? 'pvp' : 'mercado';
document.body.classList.toggle('pvp', PAGINA === 'pvp');
const ABAS = PAGINA === 'pvp'
  ? [['time', 'Meu time'], ['cartas', 'Cartas'], ['forca', 'Força'], ['zmove', 'Z-Move'], ['rivais', 'Adversários'], ['reforcos', 'Reforços'], ['comparar', 'Comparar']]
  : [['resumo', 'Resumo'], ['compras', 'Melhores compras'], ['precificador', 'Precificador'], ['monitor', 'Monitor'], ['nivel', 'Nível e preço'], ['pesquisa', 'Procurar'], ['meus', 'Meus Pokémon'], ['vendas', 'Anúncios'], ['limites', 'Limites']];
sub = ABAS[0][0];
try { const g = localStorage.getItem(`sub-${PAGINA}`); if (ABAS.some(([id]) => id === g)) sub = g; } catch { /* sem memória da última aba */ }
if (ABAS.some(([id]) => id === SUB0)) sub = SUB0;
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
  relogioRecado = setTimeout(() => { el.textContent = ''; }, 15000);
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

// ---- Topo ----
function irPara(id) { sub = id; try { localStorage.setItem(`sub-${PAGINA}`, id); } catch { /* não lembra */ } desenhar(true); sinal(); }
function topo() {
  $('#abas').replaceChildren(...ABAS.map(([id, nome]) => h('button', { 'aria-current': sub === id ? 'page' : null, onclick: () => irPara(id) }, nome)));
  $('#parar').hidden = !E?.automatico;
}
$('#parar').onclick = async () => { await acao('parar'); recado('Compra, venda e ajuste automáticos desligados.'); };

// ---- Mercado ----
const CONF = { alta: ['bom', 'preço bem conhecido'], media: ['', 'preço razoável'], baixa: ['ruim', 'preço incerto'], nenhuma: ['ruim', 'sem vendas'] };
const selo = (c) => h('span.selo', { class: CONF[c]?.[0] ?? '' }, CONF[c]?.[1] ?? c);
const IVS = { hp: 'HP', atk: 'Atq', def: 'Def', spAtk: 'AtqEsp', spDef: 'DefEsp', speed: 'Vel' };
function celIvs(f, iv) {
  if (!iv) return h('td', null, '–');
  const cor = iv.pontosDano >= 70 ? 'bom' : iv.pontosDano < 35 ? 'ruim' : '';
  const [um, dois] = iv.ataque === 'especial' ? ['Atq. especial', 'Ataque'] : ['Ataque', 'Atq. especial'];
  const usa = iv.parteAtaque >= 75 ? `usa ${um}: ${iv.ivAtaque} de 32` : `usa ${um} (${iv.ivAtaque}) e ${dois} (${iv.ivOutroAtaque})`;
  return h('td', { title: `Com os mesmos IVs, este arranjo dá mais dano que ${iv.pontosDano}% dos arranjos possíveis e é melhor no geral que ${iv.pontos}% deles.` },
    h('span', { class: cor }, `${iv.pontosDano >= 70 ? 'IVs nos lugares certos' : iv.pontosDano < 35 ? 'IVs fora do lugar' : 'IVs razoáveis'}`), h('small', null, `dano ${iv.pontosDano}/100, geral ${iv.pontos}/100`), h('small', null, usa), h('small', null, Object.entries(IVS).map(([k, n]) => `${n} ${f.ivs[k]}`).join('  ')));
}
const descr = (f) => (f ? h('small', null, [`Nv ${I(f.level)}`, `nota ${Number(f.nota).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}`, `P${f.potencia}`, f.shiny ? 'shiny' : '', f.tmElemental ? 'Z-Move' : '', f.tmAoe ? 'área' : ''].filter(Boolean).join('  ')) : null);

function tabelaOfertas(lista, vazio) {
  if (!lista.length) return h('.vazio', null, vazio);
  return h('.rola', null, h('table', null, h('thead', null, h('tr', null, h('th', null, 'Oferta'), h('th.n', null, 'Preço'), h('th.n', null, 'Preço justo'), h('th.n', null, 'Lucro se revender'), h('th', null, 'IVs'), h('th', null, ''))),
    h('tbody', null, lista.map((a) => {
      const t = testes.get(a.id);
      const espera = a.compravelEm ? Math.ceil((a.compravelEm - Date.now()) / 1000) : 0;
      return h('tr', null,
        h('td', null, comBoneco(a.ficha?.speciesId, a.ficha?.shiny, h('span', null, `${a.qtd > 1 ? `${I(a.qtd)}x ` : ''}${a.nome} `, seloNota(a.ficha)), descr(a.ficha), h('small', null, `de ${a.vendedor}`))),
        h('td.n', null, din(a.preco * a.qtd, a.moeda), a.qtd > 1 ? h('small', null, `${curto(a.preco)} cada`) : null, a.analise.desconto !== null && a.analise.desconto > 0 ? h('small.bom', null, `${Math.round(a.analise.desconto)}% abaixo`) : null),
        a.analise.vender === 'orb' && a.estGemas ? h('td.n', null, din(a.estGemas.justo * a.qtd, 'orb'), h('small', null, `${a.estGemas.n} vendas em gemas`), selo(a.estGemas.confianca))
          : h('td.n', null, din(a.est.justo === null ? null : a.est.justo * a.qtd, a.moeda), h('small', null, `${a.est.n} vendas`), selo(a.est.confianca)),
        h('td.n', null, a.analise.lucro === null ? '–' : h('span', { class: a.analise.lucro > 0 ? 'bom' : 'ruim' }, `${curto(a.analise.lucro)} (${Math.round(a.analise.margem)}%)`), h('small', null, a.analise.ok ? 'já sem a taxa' : a.analise.motivo), a.analise.vender === 'orb' ? h('small.gema', null, `vendendo por gemas: ${I(a.analise.receberGemas)} no bolso`) : null),
        celIvs(a.ficha, a.ivs),
        h('td', null, ['achado', 'pesquisa', 'fora dos limites'].includes(a.estado) ? botao(espera > 2 ? `Comprar em ${espera}s` : 'Comprar', () => comprar(a)) : h('span.selo', { class: a.estado === 'comprado' ? 'bom' : '' }, a.estado),
          a.obs && ['fora dos limites', 'com o Sniper'].includes(a.estado) ? h('small', null, a.obs) : null,
          a.ficha && a.ficha.level >= 100 ? h('div', null, botao('Testar no meu PvP', async () => { const id = contaPvp ?? E.contas.find((c) => c.conectada)?.id; recado('Testando no seu time. Leva alguns segundos.'); const r = await acao('pvpTestar', { id, oferta: a.id }); if (r) { testes.set(a.id, r); desenhar(); } }, '.liso')) : null,
          t ? h('small', { class: t.melhor.media > t.melhor.margem ? 'bom' : '' }, `${t.melhor.media > t.melhor.margem ? `Melhora: ${pct(t.atual)} para ${pct(t.melhor.chance)}${t.melhor.sai ? `, no lugar de ${t.melhor.sai}` : ''}` : 'Não melhora seu time'}${t.abaixoDoNivel ? ' (abaixo do nível mínimo do PvP)' : ''}`) : null));
    }))));
}
async function comprar(a, uso) {
  const ok = await perguntar('Comprar agora?', [`${a.qtd > 1 ? `${I(a.qtd)}x ` : ''}${a.nome} por ${a.moeda === 'orb' ? `${I(a.preco * a.qtd)} gemas` : `${I(a.preco * a.qtd)} coins`}.`, a.analise.vender === 'orb' && a.estGemas ? `Rende mais revendendo em gemas: preço justo de ${I(a.estGemas.justo * a.qtd)} gemas pelas vendas parecidas.` : a.est.justo ? `Preço justo pelas vendas parecidas: ${a.moeda === 'orb' ? `${I(a.est.justo * a.qtd)} gemas` : `${curto(a.est.justo * a.qtd)} coins`}.` : 'Não há vendas parecidas para comparar.', 'A compra sai da conta com mais saldo entre as liberadas, dentro dos seus limites.', uso === 'time' ? 'Ele fica guardado para o seu time: a Central não põe à venda.' : null].filter(Boolean), 'Comprar');
  if (!ok) return;
  const r = await acao('comprar', { id: a.id, uso });
  if (r) recado(r.ok ? `Comprou ${a.nome}.` : `Não comprou: ${r.motivo}`, r.ok ? 'compra' : 'atencao');
}

function mercado() {
  const m = E.mercado;
  if (!m) return h('.vazio', null, 'Abrindo…');
  return h('.larg', null,
    ['resumo', 'compras', 'vendas', 'limites'].includes(sub) && Object.entries(m.pausas).map(([id, motivo]) => h('.aviso.ruim', null, h('.linha.entre', null, h('span', null, `${nomeConta(id)} parada: ${motivo}`), h('button', { onclick: () => acao('retomar', { id }) }, 'Já resolvi, continuar')))),
    ({ resumo: abaResumo, compras: abaCompras, precificador: abaPrecificador, monitor: abaMonitor, nivel: abaNivel, pesquisa: abaPesquisa, meus: abaMeus, vendas: abaVendas, limites: abaLimites })[sub]());
}
function abaCompras() {
  const m = E.mercado;
  const c = E.cfg.mercado;
  const chave = (k, texto, on) => h('label.chave', null, h('input', { type: 'checkbox', checked: c[k], onchange: (e) => on(e.target) }), h('span', null, texto));
  const boas = m.achados.filter((a) => a.analise.ok || a.estado !== 'achado');
  const outras = m.achados.filter((a) => !boas.includes(a));
  return h('div', null,
    h('.linha.entre', null, h('div', null, h('h1', null, 'Melhores compras'), h('.fraco', null, `${m.situacao[0].toUpperCase()}${m.situacao.slice(1)}. ${I(m.vendasGuardadas)} vendas guardadas${m.naFila ? `, pesquisando ${m.naFila} Pokémon` : ''}.`)),
      h('.linha', null, chave('compraAuto', 'Comprar sozinho', ligarCompra), chave('vendaAuto', 'Vender sozinho', ligarVenda))),
    h('.numeros', null,
      h('.cartao', null, h('.fraco', null, 'Gasto hoje'), h('b', null, din(m.gastos.gold, 'gold')), h('b', null, din(m.gastos.orb, 'orb')), h('.fraco', null, `limite ${curto(c.lim.gold.porDia)} coins e ${I(c.lim.orb.porDia)} gemas`)),
      h('.cartao', null, h('.fraco', null, 'Lucro das últimas 24 horas'), h('b', null, din(m.lucro.hoje.gold, 'gold')), h('b', null, din(m.lucro.hoje.orb, 'orb')), h('.fraco', null, `${m.lucro.vendidas} vendas da Central ao todo`)),
      h('.cartao', null, h('.fraco', null, 'Câmbio do momento'), h('b', null, m.cambio ? `1 gema = ${curto(m.cambio)} coins` : 'juntando dados'), h('.fraco', null, 'pelos itens vendidos nas duas moedas'))),
    h('h2', null, 'Para revender'), h('p.fraco', null, 'Ofertas novas com lucro depois da taxa, pelas vendas parecidas de verdade.'), tabelaOfertas(boas, 'Nenhuma boa compra neste momento. A Central olha cada oferta nova o tempo todo e avisa quando achar.'),
    outras.length ? h('div', null, h('h2', null, 'Baratos, mas sem lucro garantido'), h('p.fraco', null, 'Estão abaixo do preço justo. Servem para usar, não para revender.'), tabelaOfertas(outras.slice(0, 30), '')) : null);
}

// ---- Monitor ----
function linhaPreco(v) {
  if (!v || v.length < 3) return h('span.fraco', null, 'juntando');
  const min = Math.min(...v); const max = Math.max(...v); const y = (x) => (max === min ? 12 : 21 - ((x - min) / (max - min)) * 18); const x = (i) => 3 + (i / (v.length - 1)) * 88;
  const NS = 'http://www.w3.org/2000/svg';
  const s = document.createElementNS(NS, 'svg'); s.setAttribute('viewBox', '0 0 96 24'); s.setAttribute('class', 'linha-preco');
  const p = document.createElementNS(NS, 'path'); p.setAttribute('d', v.map((k, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(k).toFixed(1)}`).join(' '));
  const c = document.createElementNS(NS, 'circle'); c.setAttribute('cx', x(v.length - 1)); c.setAttribute('cy', y(v[v.length - 1])); c.setAttribute('r', 3);
  const t = document.createElementNS(NS, 'title'); t.textContent = `menor ${curto(min)}, maior ${curto(max)}, agora ${curto(v[v.length - 1])}`;
  s.append(t, p, c); return s;
}
const varia = (v) => (v === null || v === undefined ? h('span.fraco', null, '–') : h('span', { class: v > 0.03 ? 'bom' : v < -0.03 ? 'ruim' : 'fraco' }, `${v > 0 ? '▲ +' : v < 0 ? '▼ ' : ''}${(v * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`));
const escolhaMoeda = () => h('.linha', null, [['gold', 'Coins'], ['orb', 'Gemas']].map(([k, n]) => h(`button${moedaMon === k ? '.forte' : ''}`, { onclick: () => { moedaMon = k; desenhar(true); } }, n)));
function abaMonitor() {
  const M = E.monitor;
  if (!M) return h('.vazio', null, 'Lendo o mercado…');
  const k = moedaMon;
  const itens = M.itens.filter((i) => i[k].piso || i[k].justo);
  const esp = M.especies[k];
  return h('div', null,
    h('.linha.entre', null, h('div', null, h('h1', null, 'Monitor do mercado'), h('.fraco', null, `${I(M.vendasDia.gold + M.vendasDia.orb)} vendas de Pokémon nas últimas 24 horas que a Central viu. Dados de ${M.horas < 48 ? `${Math.max(1, Math.round(M.horas))} horas` : `${Math.round(M.horas / 24)} dias`}.`)), escolhaMoeda()),
    h('h2', null, 'Itens'), itens.length ? h('.rola', null, h('table', null, h('thead', null, h('tr', null, h('th', null, 'Item'), h('th.n', null, 'Menor preço agora'), h('th.n', null, 'Preço que vende'), h('th.n', null, 'Agora x normal'), h('th.n', null, 'Em 24 h'), h('th', null, 'Caminho do preço'), h('th.n', null, 'Vendidos em 24 h'), h('th.n', null, 'À venda'))),
      h('tbody', null, itens.map((i) => { const x = i[k]; const abaixo = x.relacao !== null && x.relacao <= -0.18 && x.confianca !== 'baixa'; const sobra = i.unidades > x.vendidosDia * 3; const barato = abaixo && !sobra; return h('tr', null, h('td', null, i.nome, barato ? h('span.selo.bom', { style: 'margin-left:8px' }, 'barato agora') : abaixo ? h('span.selo', { style: 'margin-left:8px', title: 'Há muito mais à venda do que o jogo vende por dia. Comprar para revender costuma encalhar.' }, 'muita oferta') : null), h('td.n', null, din(x.piso, k)), h('td.n', null, din(x.justo, k), x.justo ? h('div', { style: 'margin-top:3px' }, selo(x.confianca)) : null), h('td.n', null, x.relacao === null ? '–' : h('span', { class: x.relacao <= -0.1 ? 'bom' : x.relacao >= 0.15 ? 'ruim' : 'fraco' }, `${x.relacao > 0 ? '+' : ''}${Math.round(x.relacao * 100)}%`)), h('td.n', null, varia(x.dia)), h('td', null, linhaPreco(x.linha)), h('td.n', null, I(x.vendidosDia)), h('td.n', null, i.anuncios === null ? '–' : I(i.unidades), i.anuncios === null ? null : h('small', null, `${I(i.anuncios)} ${i.anuncios === 1 ? 'anúncio' : 'anúncios'}`))); })))) : h('.vazio', null, 'Lendo os itens. Leva um ou dois minutos.'),
    h('h2', null, 'Pokémon mais vendidos'), h('p.fraco', null, 'Pokémon comum: sem shiny, sem TM e sem P5. O preço do meio é o dos de nível baixo, até 149.'), esp.length ? h('.rola', null, h('table', null, h('thead', null, h('tr', null, h('th', null, 'Pokémon'), h('th.n', null, 'Vendas em 24 h'), h('th.n', null, 'Preço do meio'), h('th.n', null, 'Contra ontem'), h('th.n', null, 'Maior venda'), h('th', null, ''))),
      h('tbody', null, esp.map((x) => h('tr', null, h('td', null, x.nome), h('td.n', null, I(x.vendas)), h('td.n', null, din(x.meio, k)), h('td.n', null, varia(x.variacao)), h('td.n', null, din(x.maior, k)), h('td', null, h('button.liso', { onclick: () => verNivel(x.e) }, 'Ver por nível'))))))) : h('.vazio', null, 'Ainda não há vendas suficientes nesta moeda.'));
}

// ---- Resumo: lucro, gráfico e avisos, coins e gemas juntos ----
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
const DISPUTA = (d) => (!d?.pedidos ? 'Nenhum pedido de compra nas últimas 24 horas.'
  : `${I(d.pedidos)} ${d.pedidos === 1 ? 'pedido' : 'pedidos'} de compra em 24 h, ${I(d.ganhas)} ${d.ganhas === 1 ? 'ganho' : 'ganhos'}.${d.jogadores ? ` Em média ${d.jogadores.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} jogadores pediram a mesma oferta: o jogo sorteia entre eles.` : ''}${d.depois !== null && d.depois !== undefined ? ` Seu pedido sai ${(d.depois / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} s depois de a oferta abrir.` : ''}`);
const PONTO = { compra: 'bom', venda: 'bom', pvp: '', erro: 'ruim', atencao: 'ruim' };
function abaResumo() {
  const m = E.mercado; const H = E.historico;
  const chave = (k, texto, on) => h('label.chave', null, h('input', { type: 'checkbox', checked: E.cfg.mercado[k], onchange: (e) => on(e.target) }), h('span', null, texto));
  const topoR = h('.linha.entre', null, h('div', null, h('h1', null, 'Resumo'), h('.fraco', null, `${m.situacao[0].toUpperCase()}${m.situacao.slice(1)}.${m.olhadas ? ` ${I(m.olhadas)} olhadas nas ofertas novas no último minuto.` : ''}`)),
    h('.linha', null, chave('compraAuto', 'Comprar sozinho', ligarCompra), chave('vendaAuto', 'Vender sozinho', ligarVenda)));
  const avisos = h('.cartao.avisos', null, h('h2', null, 'Avisos de compra e venda'),
    m.avisos?.length ? h('ul', null, m.avisos.slice(0, 30).map((x) => h('li', null, h('i', { class: PONTO[x.tipo] ?? '' }), h('span.fraco', null, quando(x.em)), h('span', null, x.texto)))) : h('.vazio', null, 'Nada ainda. Quando a Central comprar ou vender, aparece aqui.'),
    h('p.fraco', null, DISPUTA(m.disputas)));
  if (!H) return h('div', null, topoR, h('.vazio', null, 'Lendo o histórico das suas contas…'), avisos);
  const NOMES = { hoje: 'ontem', semana: 'os 7 dias antes', mes: 'os 30 dias antes' };
  const emCoins = (x) => x.gold.lucro + x.orb.lucro * (m.cambio ?? 0);
  const quem = h('select', { 'aria-label': 'Conta', onchange: (e) => { contaHist = Number(e.target.value); e.target.blur(); sinal(); } }, [[0, 'Todas as contas'], ...E.contas.map((c) => [c.id, c.nome])].map(([v, n]) => h('option', { value: String(v), selected: contaHist === v }, n)));
  const cor = (v) => (v < 0 ? 'ruim' : '');
  return h('div', null, topoR,
    h('.numeros', null, H.periodos.map((p) => h('.cartao', null, h('.fraco', null, `Lucro ${p.id === 'hoje' ? 'de hoje' : p.id === 'semana' ? 'em 7 dias' : 'em 30 dias'}`),
      h('b.moeda', { class: cor(p.agora.gold.lucro) }, dinc(p.agora.gold.lucro, 'gold')), h('b.gema', { class: cor(p.agora.orb.lucro) }, dinc(p.agora.orb.lucro, 'orb')),
      m.cambio ? compara(emCoins(p.agora), emCoins(p.antes), NOMES[p.id]) : null,
      h('.par', null, h('span', null, 'Vendido'), h('span', null, `${curto(p.agora.gold.vendido)} + ${dinc(p.agora.orb.vendido, 'orb')}`), h('span', null, 'Comprado'), h('span', null, `${curto(p.agora.gold.comprado)} + ${dinc(p.agora.orb.comprado, 'orb')}`))))),
    h('.linha.entre', { style: 'margin-top:18px' }, h('h2', { style: 'margin:0' }, `${MEDIDAS[medida]} por dia`), h('.linha', null, quem, grupo(Object.entries(MEDIDAS), medida, (k) => { medida = k; }), grupo([[7, '7 dias'], [30, '30 dias']], diasHist, (k) => { diasHist = k; }))),
    graficoDias(H.dias.slice(-diasHist), medida, m.cambio),
    avisos,
    h('h2', null, 'Últimos negócios'), H.linhas.length ? h('.rola', null, h('table', null, h('thead', null, h('tr', null, h('th', null, 'Quando'), h('th', null, 'Conta'), h('th', null, 'Negócio'), h('th', null, 'O quê'), h('th.n', null, 'Valor'), h('th.n', null, 'Pagou'), h('th.n', null, 'Lucro'))),
      h('tbody', null, H.linhas.slice(0, 100).map((l) => h('tr', null, h('td', null, new Date(l.em).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })), h('td', null, nomeConta(l.conta)), h('td', null, l.lado === 'venda' ? 'Venda' : 'Compra'), h('td', null, `${l.qtd > 1 ? `${I(l.qtd)}x ` : ''}${l.nome}`, l.nivel ? h('small', null, `Nv ${I(l.nivel)}`) : null),
        h('td.n', null, din(l.valor, l.moeda), l.lado === 'venda' && l.valor !== l.bruto ? h('small', null, 'já sem a taxa') : null), h('td.n', null, l.custoCoins ? din(l.custoCoins, 'gold') : l.custo === undefined ? '–' : din(l.custo, l.moeda), l.casadas && l.casadas < l.qtd ? h('small', null, `por ${I(l.casadas)} delas`) : null), h('td.n', null, l.lucro === undefined ? h('span.fraco', null, l.lado === 'compra' ? '–' : 'não foi comprado no mercado') : h('span', { class: l.lucro >= 0 ? 'bom' : 'ruim' }, dinc(l.lucro, l.moeda))))))))
      : h('.vazio', null, H.total ? 'Nenhum negócio ainda.' : 'Lendo o histórico das suas contas. A primeira vez leva alguns minutos.'),
    h('p.fraco', { style: 'margin-top:14px' }, 'Lucro de revenda é o que entrou, já sem a taxa, menos o que você pagou pela mesma coisa no mercado. O que você capturou ou caçou e vendeu conta em Vendido, não no lucro. Comprado em coins e vendido em gemas entra no lucro em gemas, pelo câmbio do dia. As compras feitas antes de instalar o programa não aparecem: o jogo guarda só as vendas.'));
}
function compara(agora, antes, oque) {
  if (!antes) return h('.fraco', null, `sem lucro registrado ${oque === 'ontem' ? 'ontem' : `n${oque}`}`);
  const d = agora - antes;
  if (!d) return h('.fraco', null, `igual a ${oque}`);
  return h('div', { class: d > 0 ? 'bom' : 'ruim' }, `${d > 0 ? '▲' : '▼'} ${curto(Math.abs(d))} ${d > 0 ? 'a mais' : 'a menos'} que ${oque}`);
}

// ---- Precificador ----
let ficha = { nome: '', nivel: '100', nota: '', potencia: '1', refino: '0', shiny: false, tmElemental: false, tmAoe: false, qualidade: '', ivs: {} };
let colado = '';
let precificado = null;
async function precificarTexto() {
  if (!colado.trim()) { recado('Cole primeiro a ficha do Pokémon.', 'atencao'); return; }
  recado('Lendo a ficha e buscando as vendas parecidas. Leva alguns segundos.');
  const r = await acao('precificar', { texto: colado });
  if (!r) return;
  const f = r.ficha; const v = (x) => (x === null || x === undefined ? '' : String(x).replace('.', ','));
  ficha = { nome: r.nome, nivel: String(f.nivel), nota: v(f.nota), potencia: String(f.potencia ?? 1), refino: String(f.refino || 0), shiny: !!f.shiny, tmElemental: !!f.tmElemental, tmAoe: !!f.tmAoe, qualidade: v(f.qualidade), ivs: { ...f.ivs } };
  precificado = r;
  recado(`Preço de ${r.nome} pronto.`);
  desenhar(true);
}
async function precificar() {
  const e = acharEspecie(ficha.nome);
  if (!e) { recado('Escolha um Pokémon da lista.', 'atencao'); return; }
  recado('Buscando as vendas parecidas. Leva alguns segundos.');
  const num = (v) => String(v).trim().replace(/\.(?=\d{3}\b)/g, '').replace(',', '.');
  const r = await acao('precificar', { ...ficha, especie: e[0], nivel: num(ficha.nivel), nota: String(ficha.nota).trim().replace(',', '.'), refino: num(ficha.refino), qualidade: String(ficha.qualidade).trim().replace(',', '.') });
  if (r) { precificado = r; recado(`Preço de ${r.nome} pronto.`); desenhar(true); }
}
function precificarFicha(f) {
  const nome = (listaEspecies ?? []).find(([id]) => id === Number(f.speciesId))?.[1];
  if (!nome) { recado('Não conheço esse Pokémon ainda.', 'atencao'); return; }
  ficha = { nome, nivel: String(f.level), nota: Number(f.nota).toFixed(2).replace('.', ','), potencia: String(Math.min(5, Math.max(1, f.potencia || 1))), refino: String(f.refinoTotal || 0), shiny: !!f.shiny, tmElemental: !!f.tmElemental, tmAoe: !!f.tmAoe, qualidade: f.quality ? String(f.quality).replace('.', ',') : '', ivs: { ...f.ivs } };
  colado = '';
  precificado = null;
  irPara('precificador');
  precificar();
}
function cartaoPreco(r, m) {
  const x = r[m];
  const nome = m === 'gold' ? 'Em coins' : 'Em gemas';
  if (x.justo === null) return h('.cartao', null, h('.fraco', null, nome), h('b', null, '–'), h('.fraco', null, m === 'gold' && r.alvo.s ? 'shiny só é vendido em gemas' : 'ainda não há vendas suficientes'));
  return h('.cartao', null, h('.linha.entre', null, h('span.fraco', null, nome), selo(x.confianca)), h(`b.grande${m === 'gold' ? '.moeda' : '.gema'}`, { title: I(x.justo) }, dinc(x.justo, m)),
    h('div', null, `${x.n ? 'Costuma sair entre' : 'Sem venda igual: a estimativa fica entre'} ${curto(x.baixo)} e ${dinc(x.alto, m)}.`), h('.par', null, h('span', null, 'Para vender logo'), h('span', null, dinc(x.logo ?? x.baixo, m)), h('span', null, 'Você recebe, sem a taxa'), h('span', null, dinc(x.recebe, m)), h('span', null, 'Vendas parecidas'), h('span', null, I(x.n))));
}
const vezes = (x) => `x ${x.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
function contaDoPreco(r) {
  const c = r.conta;
  const a = r.alvo;
  if (!c) return null;
  const nome = { base: `${r.nome} comum`, shiny: 'Shiny', potenciaNota: `Potência P${a.p} e nota ${a.n.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}`, nivel: `Nível ${I(a.l)}`, refino: `Refino ${a.r}`, zmove: 'Z-Move', aoe: 'TM em área', ivs: 'IVs no lugar', vendas: 'Acerto pelas vendas' };
  const sub2 = { base: 'nível 100, P1, nota 3,5', potenciaNota: 'a nota já conta a qualidade e a soma dos IVs', vendas: r[c.moeda].n ? `${I(r[c.moeda].n)} ${r[c.moeda].n === 1 ? 'venda parecida' : 'vendas parecidas'} desta espécie` : 'nenhuma venda parecida desta espécie',
    ivs: c.vendasComIv >= 300 ? `medido em ${I(c.vendasComIv)} vendas` : 'ainda pela força no combate, até juntar 300 vendas com IV' };
  return h('div', null, h('h2', null, `Como cheguei no preço em ${c.moeda === 'orb' ? 'gemas' : 'coins'}`), h('.rola', null, h('table', null, h('thead', null, h('tr', null, h('th', null, 'O que conta'), h('th.n', null, 'Multiplica'), h('th.n', null, 'Preço até aqui'))),
    h('tbody', null, c.passos.map((p) => h('tr', null, h('td', null, nome[p.k], sub2[p.k] ? h('small', null, sub2[p.k]) : null), h('td.n', null, p.vezes === undefined ? '–' : h('span', { class: p.vezes > 1.02 ? 'bom' : p.vezes < 0.98 ? 'ruim' : '' }, vezes(p.vezes))), h('td.n', null, din(p.valor, c.moeda))))))));
}
function quadroIvs(r) {
  const v = r.ivs;
  if (!v) return h('p.fraco', null, 'Preencha os seis IVs, ou cole a ficha, para ver se eles estão no lugar certo.');
  const ataque = v.ataque === 'especial' ? 'spAtk' : 'atk';
  const outro = ataque === 'atk' ? 'spAtk' : 'atk';
  const forte = v.lugar > 2 ? 'bom' : v.lugar < -2 ? 'ruim' : '';
  const maior = Math.max(...Object.values(v.ganho));
  const nota = (k) => (k === ataque ? 'é o ataque que ele usa' : k === outro && v.parteAtaque >= 99 ? 'ele não usa: IV aqui não ajuda' : v.ganho[k] === maior && maior > 0 ? 'é o que mais falta' : '');
  return h('div', null, h('h2', null, 'IVs no lugar certo?'),
    h('p', null, h('b', { class: forte }, v.lugar > 2 ? 'Bem colocados. ' : v.lugar < -2 ? 'Mal colocados. ' : 'No meio-termo. '), `Com a mesma soma (${v.total} de 192), ele fica ${Math.abs(v.lugar).toLocaleString('pt-BR')}% mais ${v.lugar >= 0 ? 'forte' : 'fraco'} que a média, e ainda ${v.perda}% abaixo do melhor arranjo possível.`),
    h('.rola', null, h('table', null, h('thead', null, h('tr', null, h('th', null, 'Stat'), h('th.n', null, 'IV'), h('th.n', null, 'No melhor arranjo'), h('th.n', null, 'Se fosse 32'), h('th', null, ''))),
      h('tbody', null, Object.entries(IVS).map(([k, n]) => h('tr', null, h('td', null, n), h('td.n', null, h('span', { class: k === outro && v.parteAtaque >= 99 ? 'fraco' : v.ivs[k] >= 24 ? 'bom' : v.ivs[k] <= 8 ? 'ruim' : '' }, String(v.ivs[k]))), h('td.n', null, String(v.ideal[k])), h('td.n', null, v.ganho[k] >= 0.1 ? `+${v.ganho[k].toLocaleString('pt-BR')}% de força` : '–'), h('td.fraco', null, nota(k))))))));
}
function abaPrecificador() {
  const campo = (k, rot, extra = {}) => h('label', null, rot, h('input', { value: ficha[k], ...extra, oninput: (e) => { ficha[k] = e.target.value; }, onkeydown: (e) => { if (e.key === 'Enter') { e.target.blur(); precificar(); } } }));
  const cx = (k, rot) => h('label.chave', null, h('input', { type: 'checkbox', checked: ficha[k], onchange: (e) => { ficha[k] = e.target.checked; } }), rot);
  const r = precificado;
  const melhor = r && r.cambio && r.gold.recebe && r.orb.recebe && r.gold.confianca !== 'baixa' && r.orb.confianca !== 'baixa' ? r.orb.recebe * r.cambio / r.gold.recebe : null;
  const ex = r ? [...r.gold.exemplos, ...r.orb.exemplos].sort((a, b) => b.em - a.em) : [];
  return h('div', null, h('h1', null, 'Precificador'), h('p.fraco', null, 'Cole a ficha de um Pokémon, ou descreva ele, e veja quanto vale pelas vendas de verdade do jogo. Ele não precisa ser seu nem estar à venda.'), listaDeEspecies(),
    h('label.colar', null, 'Ficha copiada do jogo', h('textarea', { rows: 4, spellcheck: false, placeholder: 'Cole aqui (Ctrl+V). O preço sai sozinho.', oninput: (e) => { colado = e.target.value; }, onpaste: (e) => { const t = e.target; setTimeout(() => { colado = t.value; if (/n[íi]vel/i.test(colado)) precificarTexto(); }, 0); }, onfocus: (e) => e.target.select() }, colado)),
    h('.linha', { style: 'margin:10px 0 18px' }, botao('Ler ficha', precificarTexto, '.forte'), h('button', { onclick: () => irPara('meus') }, 'Escolher um dos meus')),
    h('.campos.seis', null, campo('nome', 'Pokémon', { list: 'especies', placeholder: 'Tyranitar' }), campo('nivel', 'Nível', { inputmode: 'numeric' }), campo('nota', 'Nota', { inputmode: 'decimal', placeholder: 'a mais comum' }),
      h('label', null, 'Potência', h('select', { onchange: (e) => { ficha.potencia = e.target.value; } }, [1, 2, 3, 4, 5].map((p) => h('option', { value: String(p), selected: ficha.potencia === String(p) }, `P${p}`)))), campo('refino', 'Refino', { inputmode: 'numeric' }), campo('qualidade', 'Qualidade', { inputmode: 'decimal', placeholder: 'opcional' })),
    h('.campos.ivs', null, Object.entries(IVS).map(([k, n]) => h('label', null, `IV ${n}`, h('input', { value: ficha.ivs[k] ?? '', inputmode: 'numeric', placeholder: '1 a 32', oninput: (e) => { ficha.ivs[k] = e.target.value.trim(); }, onkeydown: (e) => { if (e.key === 'Enter') { e.target.blur(); precificar(); } } })))),
    h('.linha', { style: 'margin-top:14px' }, cx('shiny', 'Shiny'), cx('tmElemental', 'TM elemental (Z-Move)'), cx('tmAoe', 'TM em área'), botao('Ver preço', precificar, '.forte')),
    r ? h('div', null, h('h2', null, `${r.nome}, Nv ${I(r.alvo.l)}, nota ${r.alvo.n.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}, P${r.alvo.p}${r.alvo.r ? `, refino ${r.alvo.r}` : ''}${r.alvo.s ? ', shiny' : ''}${r.alvo.z ? ', Z-Move' : ''}${r.alvo.a ? ', TM em área' : ''}`),
      h('.numeros', null, cartaoPreco(r, 'gold'), cartaoPreco(r, 'orb')),
      melhor ? h('p', null, melhor > 1.15 ? ['Hoje compensa mais vender em ', h('b', null, 'gemas'), `: pelo câmbio de ${curto(r.cambio)} coins, dá ${Math.round((melhor - 1) * 100)}% a mais.`] : melhor < 0.87 ? ['Hoje compensa mais vender em ', h('b', null, 'coins'), `: pelo câmbio de ${curto(r.cambio)} coins por gema, dá ${Math.round((1 / melhor - 1) * 100)}% a mais.`] : `As duas moedas dão quase o mesmo, pelo câmbio de ${curto(r.cambio)} coins por gema.`) : null,
      [r.gold, r.orb].some((x) => x.justo !== null && x.confianca === 'baixa') ? h('.aviso', null, 'Onde aparece "preço incerto", há poucas vendas parecidas ou elas variam muito. Use como ideia, não como preço fechado.') : null,
      r.ficha && r.ficha.confere === false ? h('.aviso', null, 'Os stats dessa ficha não batem com a conta do jogo. Confira se o texto veio inteiro.') : null,
      contaDoPreco(r), quadroIvs(r),
      h('h2', null, 'Vendas mais parecidas'), ex.length ? h('.rola', null, h('table', null, h('thead', null, h('tr', null, h('th', null, 'Quando'), h('th.n', null, 'Vendeu por'), h('th.n', null, 'Nível'), h('th.n', null, 'Nota'), h('th', null, 'Potência'), h('th.n', null, 'Refino'))),
        h('tbody', null, ex.map((v) => h('tr', null, h('td', null, quando(v.em)), h('td.n', null, din(v.v, v.m)), h('td.n', null, I(v.l)), h('td.n', null, v.n.toLocaleString('pt-BR', { maximumFractionDigits: 2 })), h('td', null, `P${v.p}${v.z ? ' Z-Move' : ''}${v.a ? ' área' : ''}`), h('td.n', null, v.r || '–')))))) : h('.vazio', null, 'Nenhuma venda parecida guardada. O preço vem do que o mercado paga por nível, nota e espécie.'),
      h('h2', null, 'Parecidos à venda agora, do mais barato'), r.ofertas.length ? tabelaOfertas(r.ofertas, '') : h('.vazio', null, r.semOfertas ? 'Não consegui ler as ofertas agora. Tente de novo em alguns segundos.' : 'Nenhum parecido à venda agora.')) : null);
}

// ---- Nível e preço ----
function barras(faixas, valor, rotulo) {
  const max = Math.max(...faixas.map((f) => valor(f) ?? 0), 1e-9);
  return h('.fx', null, faixas.flatMap((f) => { const v = valor(f); const i = h('i'); i.style.width = `${v ? Math.max(1, (v / max) * 62) : 0}%`; return [h('.r', null, `Nv ${f.faixa}`), h('.b', { title: rotulo(f) }, v ? i : null, h('span', { class: v ? '' : 'fraco' }, rotulo(f)))]; }));
}
function frasesDePeso(p, onde) {
  if (!p) return h('p.fraco', null, `Ainda não há vendas suficientes ${onde} para dizer.`);
  const f = p.fatores;
  const vz = (x) => x.vezes.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
  const pouco = (n) => h('li.fraco', null, `${n}: diferença pequena demais para dizer.`);
  return h('ul', null,
    f.nivel ? !f.nivel.firme ? pouco('Nível') : h('li', null, 'Na média, dobrar o nível multiplica o preço por ', h('b', null, vz(f.nivel)), ', com o resto igual.') : null,
    f.p5 ? !f.p5.firme ? pouco('Ser P5') : h('li', null, 'Ser P5 multiplica o preço por ', h('b', null, vz(f.p5)), '.') : null,
    f.nota ? !f.nota.firme ? pouco('Nota') : h('li', null, 'Cada 0,1 a mais de nota multiplica por ', h('b', null, vz(f.nota)), '.') : null,
    f.refino ? !f.refino.firme ? pouco('Refino') : h('li', null, 'Cada ponto de refino multiplica por ', h('b', null, vz(f.refino)), '.') : null,
    h('li.fraco', null, `Conta feita em ${I(p.n)} vendas${p.especies > 1 ? ` de ${p.especies} Pokémon, comparando cada um só com a própria espécie` : ''}.`));
}
async function verNivel(e) { irPara('nivel'); recado('Buscando as vendas desse Pokémon.'); const r = await acao('nivelDe', { especie: e }); if (r) { nivel = r; recado(`${I(r.n)} vendas de ${r.nome}.`); desenhar(true); } }
// Diz em uma frase a partir de que nível o preço muda, pelas faixas com pelo menos 3 Pokémon diferentes
function fraseDoNivel(g, k) {
  const fx = (g?.faixas ?? []).filter((x) => x.especies >= 3);
  if (fx.length < 2) return h('p.frase', null, 'Ainda juntando vendas para dizer quanto o nível pesa.');
  const v = (x) => x.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
  const i = fx.findIndex((x, n) => n > 0 && x.vezes >= 1.25);
  const m = k === 'gold' ? 'coins' : 'gemas';
  if (i < 0) return h('p.frase', null, `Em ${m}, o nível quase não muda o preço nas faixas com vendas suficientes (até Nv ${fx[fx.length - 1].faixa}).`);
  const topo = fx[fx.length - 1];
  return h('p.frase', null, 'Nível maior vale mais a partir do ', h('b', null, `Nv ${fx[i].faixa.split(' ')[0]}`), `: ali o mesmo Pokémon vende por ${v(fx[i].vezes)} vezes o preço do nível baixo.`, topo !== fx[i] ? ` No Nv ${topo.faixa}, por ${v(topo.vezes)} vezes.` : null, i > 1 ? ' Antes disso quase não muda.' : null);
}
function abaNivel() {
  const M = E.monitor;
  const k = moedaMon;
  const g = M?.nivel[k];
  const alvo = h('input', { list: 'especies', placeholder: 'Tyranitar', value: nivel?.nome ?? '' });
  const buscar = () => { const e = acharEspecie(alvo.value); if (e) verNivel(e[0]); else recado('Escolha um Pokémon da lista.', 'atencao'); };
  alvo.addEventListener('keydown', (e) => { if (e.key === 'Enter') buscar(); });
  const n = nivel?.[k];
  const cheias = n?.faixas.filter((x) => x.n >= 3) ?? [];
  const passo = cheias.length > 1 ? [cheias[0], cheias[cheias.length - 1]] : null;
  return h('div', null, h('.linha.entre', null, h('div', null, h('h1', null, 'Nível e preço'), h('.fraco', null, 'Quanto o nível pesa no que as pessoas pagam.')), escolhaMoeda()),
    fraseDoNivel(g, k),
    h('.dois', null,
      h('div', null, h('h2', null, 'No mercado todo'), h('p.fraco', null, 'Preço de cada faixa em relação ao mesmo Pokémon no nível mais baixo.'), g ? barras(g.faixas.filter((x) => x.especies), (x) => x.vezes, (x) => `${Math.abs(x.vezes - 1) < 0.05 ? 'mesmo preço' : `${x.vezes.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} vezes`}, em ${x.especies} Pokémon`) : h('.vazio', null, 'Juntando vendas…'), h('h2', null, 'O que pesa no preço'), frasesDePeso(g?.pesos, 'nesta moeda')),
      h('div', null, h('h2', null, 'De um Pokémon'), h('.linha', null, listaDeEspecies(), alvo, botao('Ver', async () => buscar(), '.forte')),
        nivel ? h('div', null, h('p.fraco', { style: 'margin-top:12px' }, `${nivel.nome}, ${I(nivel.n)} vendas guardadas. Preço do meio em cada faixa.`), barras(n.faixas, (x) => x.meio, (x) => (x.n ? `${curto(x.meio)}${k === 'orb' ? ' gemas' : ''}, ${x.n} ${x.n === 1 ? 'venda' : 'vendas'}` : 'sem vendas')),
          passo && passo[1].meio > passo[0].meio * 1.1 ? h('p', { style: 'margin-top:14px' }, `Quem compra no nível ${passo[0].faixa} e vende no ${passo[1].faixa} recebe `, h('b.bom', null, `${curto(passo[1].meio * (k === 'gold' ? 0.85 : 0.88) - passo[0].meio)}${k === 'orb' ? ' gemas' : ''}`), ' a mais do que pagou, já tirando a taxa.') : null,
          n.pesos ? frasesDePeso(n.pesos, '') : null, h('button', { onclick: () => { filtros.nome = nivel.nome; irPara('pesquisa'); } }, `Procurar ${nivel.nome} à venda`)) : null)));
}
const acharEspecie = (nome) => (listaEspecies ?? []).find(([, n]) => n.toLowerCase() === String(nome).trim().toLowerCase());
const listaDeEspecies = () => h('datalist', { id: 'especies' }, (listaEspecies ?? []).map(([, n]) => h('option', { value: n })));
const nomeConta = (id) => E.contas.find((c) => c.id === Number(id))?.nome ?? `Conta ${id}`;

async function ligarCompra(cx) {
  if (!cx.checked) { await acao('mercadoCfg', { compraAuto: false }); return; }
  const c = E.cfg.mercado;
  cx.checked = false;
  const quais = E.contas.filter((x) => c.contas[x.id]).map((x) => x.nome).join(', ');
  const ok = await perguntar('Deixar comprar sozinho?', ['A Central vai comprar para revender, sem perguntar, dentro destes limites:',
    h('ul', null, h('li', null, `Até ${curto(c.lim.gold.porCompra)} coins ou ${I(c.lim.orb.porCompra)} gemas por compra.`), h('li', null, `Até ${curto(c.lim.gold.porDia)} coins e ${I(c.lim.orb.porDia)} gemas por dia, somando as contas.`), h('li', null, `Sempre deixa ${curto(c.lim.gold.reserva)} coins e ${I(c.lim.orb.reserva)} gemas em cada conta.`), h('li', null, `Só compra com lucro de ${c.margemMin}% ou mais, já sem a taxa.`), h('li', null, `Contas: ${quais || 'nenhuma'}.`)),
    'Não há garantia de lucro: o Pokémon pode demorar a vender. Você muda os limites na aba Limites.'], 'Ligar');
  if (ok) await acao('mercadoCfg', { compraAuto: true });
}
async function ligarVenda(cx) {
  if (!cx.checked) { await acao('mercadoCfg', { vendaAuto: false }); return; }
  const c = E.cfg.mercado;
  cx.checked = false;
  const ok = await perguntar('Deixar vender sozinho?', ['A Central anuncia só o que ele mesmo comprou. Os seus outros Pokémon ele não toca.', `Começa no preço justo e, se não vender, baixa ${c.baixarPct}% a cada ${c.baixarHoras} horas. Nunca abaixo do que pagou mais as taxas.`, 'Cada dia de anúncio de Pokémon custa 100 mil coins, cobrados pelo jogo.'], 'Ligar');
  if (ok) await acao('mercadoCfg', { vendaAuto: true });
}

let filtros = { nome: '', moeda: '', nivelMin: '', notaMin: '', soShiny: false, soP5: false, ordem: 'desconto' };
function abaPesquisa() {
  const lista = listaDeEspecies();
  const campo = (k, rot, extra = {}) => h('label', null, rot, h('input', { value: filtros[k], ...extra, oninput: (e) => { filtros[k] = e.target.value; } }));
  const ORD = { desconto: (a) => -(a.analise.desconto ?? -999), nivel: (a) => (a.preco / Math.max(1, a.ficha.level)) * (a.moeda === 'orb' ? E.mercado.cambio ?? 8e6 : 1), lucro: (a) => -(a.analise.margem ?? -999), dano: (a) => -(a.ivs?.pontosDano ?? 0), geral: (a) => -(a.ivs?.pontos ?? 0), nota: (a) => -a.ficha.nota };
  const buscar = async () => {
    const e = acharEspecie(filtros.nome);
    if (!e) { recado('Escolha um Pokémon da lista.', 'atencao'); return; }
    recado('Procurando ofertas e vendas. Pode levar uns 20 segundos.');
    const r = await acao('pesquisar', { especie: e[0], moeda: filtros.moeda, nivelMin: filtros.nivelMin, notaMin: filtros.notaMin, soShiny: filtros.soShiny, soP5: filtros.soP5 });
    if (Array.isArray(r)) { pesquisa = r; recado(`${r.length} ofertas de ${e[1]}.`); desenhar(true); }
  };
  return h('div', null, h('h1', null, 'Procurar um Pokémon'), h('p.fraco', null, 'Escolha um Pokémon. A Central compara cada oferta com as vendas parecidas e confere se os IVs estão nos lugares que dão mais dano.'), lista,
    h('.campos', null, campo('nome', 'Pokémon', { list: 'especies', placeholder: 'Tyranitar', onkeydown: (e) => { if (e.key === 'Enter') buscar(); } }),
      h('label', null, 'Moeda', h('select', { onchange: (e) => { filtros.moeda = e.target.value; } }, [['', 'Coins e gemas'], ['gold', 'Só coins'], ['orb', 'Só gemas']].map(([v, n]) => h('option', { value: v, selected: filtros.moeda === v }, n)))),
      campo('nivelMin', 'Nível mínimo', { inputmode: 'numeric' }), campo('notaMin', 'Nota mínima', { inputmode: 'decimal', placeholder: '3.5' }),
      h('label', null, 'Mostrar primeiro', h('select', { onchange: (e) => { filtros.ordem = e.target.value; desenhar(true); } }, [['desconto', 'Mais abaixo do preço justo'], ['nivel', 'Mais nível pelo preço'], ['lucro', 'Mais lucro'], ['dano', 'IVs melhores para dano'], ['geral', 'IVs melhores no geral'], ['nota', 'Maior nota']].map(([v, n]) => h('option', { value: v, selected: filtros.ordem === v }, n))))),
    h('.linha', { style: null }, h('label.chave', null, h('input', { type: 'checkbox', checked: filtros.soShiny, onchange: (e) => { filtros.soShiny = e.target.checked; } }), 'Só shiny'), h('label.chave', null, h('input', { type: 'checkbox', checked: filtros.soP5, onchange: (e) => { filtros.soP5 = e.target.checked; } }), 'Só P5'), botao('Procurar', buscar, '.forte')),
    pesquisa ? tabelaOfertas([...pesquisa].sort((a, b) => ORD[filtros.ordem](a) - ORD[filtros.ordem](b)), 'Nenhuma oferta com esses filtros.') : null);
}

function abaMeus() {
  const cel = (e) => h('td.n', null, e.justo ? din(e.justo, e.m) : '–', h('small', null, e.n ? `${I(e.n)} ${e.n === 1 ? 'venda parecida' : 'vendas parecidas'}` : e.justo ? 'estimado, sem venda igual' : 'sem vendas'), e.justo ? selo(e.confianca) : null);
  return h('div', null, h('h1', null, 'Meus Pokémon'), h('.linha.entre', null, h('p.fraco', null, 'Quanto vale cada Pokémon que está com você, pelas vendas parecidas.'), botao('Pesquisar preços agora', async () => { recado('Pesquisando. Leva alguns segundos por Pokémon.'); await acao('avaliarMeus'); recado('Preços atualizados.'); })),
    (E.meus ?? []).map(({ conta, lista }) => h('div', null, h('h2', null, nomeConta(conta)), lista.length ? h('.rola', null, h('table', null, h('thead', null, h('tr', null, h('th', null, 'Pokémon'), h('th.n', null, 'Em coins'), h('th.n', null, 'Em gemas'), h('th', null, 'IVs'), h('th', null, ''))),
      h('tbody', null, lista.map((p) => h('tr', null, h('td', null, comBoneco(p.ficha.speciesId, p.ficha.shiny, h('span', null, p.ficha.nome, ' ', seloNota(p.ficha)), descr(p.ficha), p.noTime ? h('span.selo', null, 'no time de PvP') : null)), cel({ ...p.gold, m: 'gold' }), cel({ ...p.orb, m: 'orb' }), celIvs(p.ficha, p.ivs), h('td', null, h('button', { onclick: () => anunciar(conta, p) }, 'Anunciar'), h('div', null, h('button.liso', { onclick: () => precificarFicha(p.ficha) }, 'Ver preço')))))))) : h('.vazio', null, 'Nenhum Pokémon nesta conta.'))),
    !(E.meus ?? []).length ? h('.vazio', null, 'Nenhuma conta conectada.') : null);
}
async function anunciar(conta, p) {
  const moeda = h('select', null, h('option', { value: 'gold' }, 'Coins'), h('option', { value: 'orb' }, 'Gemas'));
  const preco = h('input', { inputmode: 'numeric' });
  const dias = h('input', { inputmode: 'numeric', value: '2' });
  const por = () => { const e = p[moeda.value]; preco.value = e.justo ? String(Math.floor(e.justo)) : ''; };
  moeda.onchange = por;
  por();
  const ok = await perguntar(`Anunciar ${p.ficha.nome}`, [p.noTime ? 'Atenção: ele está no seu time de PvP. Anunciado, ele não luta e seu time fica com um a menos.' : 'O preço sugerido é o das vendas parecidas.', h('.campos', null, h('label', null, 'Moeda', moeda), h('label', null, 'Preço', preco), h('label', null, 'Dias no ar', dias))], 'Anunciar', p.noTime ? '.perigo' : '.forte');
  if (!ok) return;
  const r = await acao('anunciar', { id: conta, pokemonId: p.ficha.id, preco: Number(preco.value.replace(/\D/g, '')), moeda: moeda.value, dias: Number(dias.value) });
  if (r) recado(r.ok ? `${p.ficha.nome} anunciado.` : `Não anunciou: ${r.motivo}`, r.ok ? 'venda' : 'erro');
}

function abaVendas() {
  const m = E.mercado;
  const EST = { comprado: 'anunciando', anunciado: 'anunciado', vendido: 'vendido', 'fora do controle': 'não acompanho mais' };
  return h('div', null, h('.linha.entre', null, h('h2', null, 'No ar agora'), botao('Atualizar', () => acao('lerAnuncios'))),
    m.anuncios.some((a) => a.linhas.length) ? h('.rola', null, h('table', null, h('thead', null, h('tr', null, h('th', null, 'Anúncio'), h('th', null, 'Conta'), h('th.n', null, 'Preço'), h('th.n', null, 'Preço justo'), h('th', null, ''))), h('tbody', null, m.anuncios.flatMap(({ conta, linhas }) => linhas.map((l) => h('tr', null,
      h('td', null, comBoneco(l.ficha?.speciesId, l.ficha?.shiny, `${l.qtd > 1 ? `${I(l.qtd)}x ` : ''}${l.nome}`, descr(l.ficha), l.noTime ? h('span.selo.ruim', null, 'faz falta no seu time de PvP') : null, l.doPrograma ? h('span.selo', null, 'da Central') : null)), h('td', null, nomeConta(conta)), h('td.n', null, din(l.preco, l.moeda)), h('td.n', null, l.est?.justo ? din(l.est.justo, l.moeda) : '–', l.est?.n ? h('div', { style: 'margin-top:3px' }, selo(l.est.confianca)) : null),
      h('td', null, h('.linha', null, h('button', { onclick: () => novoPreco(conta, l) }, 'Mudar preço'), h('button', { onclick: () => tirar(conta, l) }, 'Tirar do mercado'))))))))) : h('.vazio', null, 'Nenhum anúncio no ar.'),
    h('h2', null, 'Compras da Central'), m.posicoes.length ? h('.rola', null, h('table', null, h('thead', null, h('tr', null, h('th', null, 'O quê'), h('th', null, 'Conta'), h('th.n', null, 'Pagou'), h('th.n', null, 'Anunciado por'), h('th.n', null, 'Lucro'), h('th', null, 'Situação'))),
      h('tbody', null, m.posicoes.map((p) => h('tr', null, h('td', null, `${p.qtd > 1 ? `${I(p.qtd)}x ` : ''}${p.nome}`, h('small', null, quando(p.em))), h('td', null, nomeConta(p.conta)), h('td.n', null, din(p.custo, p.moeda)), h('td.n', null, p.preco ? din(p.preco * p.qtd, p.moedaVenda ?? p.moeda) : '–'), h('td.n', null, p.lucro === undefined || p.lucro === null ? '–' : h('span', { class: p.lucro >= 0 ? 'bom' : 'ruim' }, dinc(p.lucro, p.moedaVenda ?? p.moeda))), h('td', null, p.estado === 'comprado' && p.guardar ? 'guardado para o seu time' : p.estado === 'comprado' && !E.cfg.mercado.vendaAuto ? 'comprado; a venda sozinha está desligada' : p.estado === 'comprado' && p.tentarEm > Date.now() + 5e3 ? `anuncia às ${hora(p.tentarEm)}` : EST[p.estado] ?? p.estado, p.obs && !p.guardar && ['comprado', 'fora do controle'].includes(p.estado) ? h('small', null, p.obs) : null, p.estado === 'comprado' ? h('div', { style: 'margin-top:6px' }, botao(p.guardar ? 'Pôr à venda' : 'Guardar para mim', () => acao('guardar', { uid: p.uid, on: !p.guardar }))) : null)))))) : h('.vazio', null, 'A Central ainda não comprou nada.'),
    h('h2', null, 'O que aconteceu'), m.registro.length ? h('ul', null, m.registro.map((r) => h('li', null, h('span.fraco', null, `${quando(r.em)}: `), r.texto))) : h('.vazio', null, 'Nada ainda.'));
}
async function tirar(conta, l) {
  if (!await perguntar('Tirar do mercado?', [`${l.nome} volta para a sua conta. O jogo pede 30 minutos para anunciar de novo.`], 'Tirar do mercado')) return;
  const r = await acao('cancelar', { id: conta, anuncio: l.id });
  if (r) recado(r.ok ? `${l.nome} voltou para a conta.` : `Não consegui: ${r.motivo}`, r.ok ? 'venda' : 'erro');
}
async function novoPreco(conta, l) {
  const p = h('input', { inputmode: 'numeric', value: String(l.est?.justo ? Math.floor(l.est.justo) : l.preco) });
  if (!await perguntar(`Novo preço de ${l.nome}`, [`Hoje está por ${I(l.preco)} ${l.moeda === 'orb' ? 'gemas' : 'coins'}.`, h('.campos', null, h('label', null, `Preço em ${l.moeda === 'orb' ? 'gemas' : 'coins'}`, p))], 'Mudar preço')) return;
  const r = await acao('mudarPreco', { id: conta, anuncio: l.id, preco: Number(p.value.replace(/\D/g, '')) });
  if (r) recado(r.ok ? 'Preço mudado.' : `Não mudou: ${r.motivo}`, r.ok ? 'venda' : 'atencao');
}

function abaLimites() {
  const c = E.cfg.mercado;
  const mandar = (o) => acao('mercadoCfg', o).then(() => recado('Limite salvo.'));
  const n = (rot, v, fn) => h('label', null, rot, h('input', { inputmode: 'decimal', value: String(v), onchange: (e) => mandar(fn(Number(e.target.value.replace(',', '.').replace(/[^\d.]/g, '')))) }));
  const lim = (moeda, div) => [['porCompra', 'Máximo por compra'], ['porDia', 'Máximo por dia, somando as contas'], ['reserva', 'Sempre deixar em cada conta']].map(([k, r]) => n(r, c.lim[moeda][k] / div, (v) => ({ lim: { [moeda]: { [k]: v * div } } })));
  const cx = (rot, on, fn) => h('label.chave', null, h('input', { type: 'checkbox', checked: on, onchange: (e) => mandar(fn(e.target.checked)) }), rot);
  return h('div', null, h('h1', null, 'Limites'), h('p.fraco', null, 'Valem para tudo que a Central compra, sozinha ou pelo botão.'), h('h2', null, 'Coins (em milhões)'), h('.campos', null, lim('gold', 1e6)), h('h2', null, 'Gemas'), h('.campos', null, lim('orb', 1)),
    h('h2', null, 'Quando comprar'), h('.campos', null, n('Lucro mínimo, já sem a taxa (%)', c.margemMin, (v) => ({ margemMin: v })), h('label', null, 'Certeza sobre o preço', h('select', { onchange: (e) => mandar({ confiancaMin: e.target.value }) }, h('option', { value: 'alta', selected: c.confiancaMin === 'alta' }, 'Só preço bem conhecido (mais seguro)'), h('option', { value: 'media', selected: c.confiancaMin === 'media' }, 'Também preço razoável (mais arriscado)'))),
      n('Lucro mínimo por compra, em mil coins', (c.lucroMin?.gold ?? 0) / 1e3, (v) => ({ lucroMin: { gold: v * 1e3 } })), n('Lucro mínimo por compra, em gemas', c.lucroMin?.orb ?? 0, (v) => ({ lucroMin: { orb: v } }))),
    h('h2', null, 'Quando vender'), h('.linha', { style: 'margin-bottom:14px' }, cx('Comprou em coins: vender em gemas quando render mais', c.venderGemas !== false, (v) => ({ venderGemas: v }))), h('.campos', null, n('Dias de cada anúncio', c.diasAnuncio, (v) => ({ diasAnuncio: v })), n('Baixar o preço a cada (horas)', c.baixarHoras, (v) => ({ baixarHoras: v })), n('Baixar quanto por vez (%)', c.baixarPct, (v) => ({ baixarPct: v })), n('Lucro mínimo para aceitar vender (%)', c.margemSaida, (v) => ({ margemSaida: v }))),
    h('h2', null, 'O que olhar e em quais contas'), h('.linha', null, cx('Olhar o mercado', c.analise, (v) => ({ analise: v })), cx('Pokémon', c.pokemon, (v) => ({ pokemon: v })), cx('Itens', c.itens, (v) => ({ itens: v })), cx('Pedras (Earth Stone, Fire Stone…), que não dá para revender', !!c.pedras, (v) => ({ pedras: v }))),
    h('.linha', { style: 'margin-top:10px' }, E.contas.map((x) => cx(`${x.nome} pode comprar`, !!c.contas[x.id], (v) => ({ conta: x.id, participa: v })))),
    h('h2', null, 'Avisos'), h('p.fraco', null, 'As compras e vendas aparecem na aba Resumo e na faixa do topo do programa.'), h('label.chave', null, h('input', { type: 'checkbox', checked: E.cfg.avisos, onchange: (e) => acao('avisos', { on: e.target.checked }) }), 'Avisar também pelo Windows'));
}

// ---- PvP ----
const FILEIRAS = [6, 8, 8, 4, 4];
// Os bonecos do jogo: a tela abre com o lugar deles e a imagem entra quando chega, sem redesenhar nada
const bonecosProntos = new Map(); // 'id' ou 'ids' (shiny) → imagem
const bonecosPedidos = new Map();
const chaveBoneco = (especie, shiny) => `${especie}${shiny ? 's' : ''}`;
function boneco(especie, shiny, cls = '') {
  if (!(Number(especie) > 0)) return null;
  const k = chaveBoneco(Number(especie), shiny);
  return h(`span.boneco${shiny ? '.sh' : ''}${cls}`, { 'data-b': k, ...(shiny ? { title: 'Shiny' } : { 'aria-hidden': 'true' }) }, bonecosProntos.has(k) ? h('img', { src: bonecosProntos.get(k), alt: '' }) : null);
}
async function pintarBonecos() {
  const faltam = [...new Set([...document.querySelectorAll('.boneco:empty')].map((x) => x.dataset.b))].filter((k) => Date.now() - (bonecosPedidos.get(k) ?? 0) > 60e3);
  for (let i = 0; i < faltam.length; i += 20) {
    const lote = faltam.slice(i, i + 20);
    for (const k of lote) bonecosPedidos.set(k, Date.now());
    const r = await mandar('bonecos', { l: lote.map((k) => ({ id: parseInt(k, 10), shiny: k.endsWith('s') })) });
    for (const [k, v] of Object.entries(r?.r ?? {})) {
      if (!v) continue;
      bonecosProntos.set(k, v);
      for (const el of document.querySelectorAll('.boneco:empty')) if (el.dataset.b === k) { el.append(h('img', { src: v, alt: '' })); el.closest('.casa')?.classList.add('comboneco'); }
    }
  }
}
const comBoneco = (especie, shiny, ...resto) => h('.quem', null, boneco(especie, shiny), h('div', null, ...resto));

function tabuleiro(time, casas, antes, cls = '', titulo = 'lado do adversário') {
  let k = 0;
  return h(`.tab${cls}`, null, titulo ? h('.fraco', { style: 'text-align:center' }, titulo) : null, FILEIRAS.map((n) => h('.f', null, Array.from({ length: n }, () => {
    const casa = k++;
    const p = time.find((x) => (casas[x.id] ?? x.casa) === casa);
    return h('.casa', { class: p ? `tem ${bonecosProntos.has(chaveBoneco(p.especie, p.shiny)) ? 'comboneco' : ''} ${!p.luta ? 'preso' : antes && p.casa !== casa ? 'mudou' : ''}` : '', title: p ? `${p.nome ?? 'Pokémon'} na casa ${casa + 1}` : `casa ${casa + 1}` }, p ? [boneco(p.especie, p.shiny), h('span.nm', null, p.nome ?? '?')] : '');
  }))));
}
const CADA = [['min:10', 'a cada 10 minutos'], ['min:15', 'a cada 15 minutos'], ['min:30', 'a cada 30 minutos'], ['min:60', 'a cada hora'], ['partidas:5', 'a cada 5 partidas'], ['partidas:10', 'a cada 10 partidas'], ['partidas:20', 'a cada 20 partidas'], ['partidas:40', 'a cada 40 partidas']];
let rivalAberto = null;
let diarioAberto = false;
const placar = (v, n) => h('span', { class: n < 2 ? '' : v / n >= 0.6 ? 'bom' : v / n <= 0.4 ? 'ruim' : '' }, `${v} de ${n}`);
const hora = (t) => new Date(t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
// O ajuste automático: liga, escolhe de quanto em quanto tempo e mostra o que já fez
function blocoAuto(c) {
  const f = E.cfg.pvp;
  const cada = `${f.cada?.modo ?? 'min'}:${f.cada?.n ?? 15}`;
  const ligar = async (e) => {
    if (e.target.checked && !await perguntar('Ajustar a posição sozinho?', ['De tempos em tempos a Central refaz a conta com as partidas novas. Se achar uma posição melhor, ela sai da fila, muda a posição, confere e volta para a fila.', 'Se a posição de agora ainda for a melhor, ela não mexe em nada. Ela não troca seus Pokémon e não entra na fila se você estava fora.'], 'Ligar')) { e.target.checked = false; return; }
    acao('pvpCfg', { ajusteAuto: e.target.checked });
  };
  const opcoes = CADA.some(([v]) => v === cada) ? CADA : [[cada, `a cada ${f.cada.n} ${f.cada.modo === 'min' ? 'minutos' : 'partidas'}`], ...CADA];
  const d = c.diario ?? [];
  const mudou = d.filter((x) => x.mudou).length;
  return h('.cartao.auto', null,
    h('.linha.entre', null, h('label.chave', null, h('input', { type: 'checkbox', checked: f.ajusteAuto, onchange: ligar }), h('b', null, 'Ajustar posição sozinho')),
      h('.linha', null, h('select', { 'aria-label': 'De quanto em quanto tempo', onchange: (e) => { const [modo, n] = e.target.value.split(':'); e.target.blur(); acao('pvpCfg', { cada: { modo, n: Number(n) } }); } }, opcoes.map(([v, n]) => h('option', { value: v, selected: v === cada }, n))),
        h('select', { 'aria-label': 'Melhora mínima para mudar', onchange: (e) => { e.target.blur(); acao('pvpCfg', { ganhoMin: Number(e.target.value) }); } }, [...new Set([1, 2, 3, 4, 6, 10, f.ganhoMin])].sort((a, b) => a - b).map((n) => h('option', { value: String(n), selected: n === f.ganhoMin }, `se melhorar ${n} ${n === 1 ? 'ponto' : 'pontos'} ou mais`))))),
    h('.fraco', null, c.mexendo ? 'Mudando a posição agora…' : `${c.naFila ? 'Na fila do PvP' : 'Fora da fila neste momento'}${c.autoFila ? ', com a fila automática do jogo ligada' : ''}. ${c.verificado ? `Última conferência ${quando(c.verificado)}.` : f.ajusteAuto ? 'A primeira conferência sai em instantes.' : ''}`),
    c.desde?.partidas ? h('div', null, `Desde a última mudança (${hora(c.desde.em)}): `, placar(c.desde.vitorias, c.desde.partidas), ` vitórias (${pct(c.desde.vitorias / c.desde.partidas)}).`) : null,
    d.length ? h('details', { open: diarioAberto, ontoggle: (e) => { diarioAberto = e.target.open; } }, h('summary', null, `O que ela fez ${d.length === 1 ? 'na última conferência' : `nas últimas ${d.length} conferências`}: ${mudou ? `mudou ${mudou} ${mudou === 1 ? 'vez' : 'vezes'}` : 'manteve a posição'}`), h('ul', null, d.map((x) => h('li', null, `${hora(x.em)}: `, x.mudou ? [h('b', null, `mudou ${x.pecas.join(', ')}`), `, de ${pct(x.antes)} para ${pct(x.depois)} na simulação${x.fora ? `, ${Math.max(1, Math.round(x.fora / 1000))} s fora da fila` : ''}${x.voltou === false ? ', e ainda não voltou para a fila' : ''}.`] : x.motivo ? `tentou mudar e não deu. ${x.motivo}` : `manteve a posição${x.antes === null ? '' : ` (${pct(x.antes)})`}.`)))) : null);
}
// Histórico contra quem você mais enfrenta, e a posição que renderia mais contra cada um
function blocoRivais(c) {
  const l = c.rivais ?? [];
  if (!l.length) return h('div', null, h('h2', null, 'Quem você mais enfrenta'), h('.vazio', null, 'Ninguém repetido ainda. Aparece aqui quem você enfrentar duas vezes ou mais.'));
  const u = c.ultimo;
  const lin = (x) => {
    const aberto = rivalAberto === x.nick;
    const muda = x.melhor ? c.time.filter((t) => t.luta && Number.isInteger(x.melhor.casas[t.id]) && x.melhor.casas[t.id] !== t.casa) : [];
    return [h('tr', null, h('td', null, h('b', null, x.nick), h('small', null, `última ${quando(x.em)}`)), h('td.n', null, placar(x.vitorias, x.partidas)), h('td', null, h('.fila', null, x.time.map((t) => h('span', { title: t.nome }, boneco(t.especie, t.shiny, '.peq')))), h('small', null, x.time.map((t) => t.nome).join(', ')), nivelDoTime(c, x.time)),
      h('td.n', null, x.chance === null ? h('span.fraco', null, 'calculando') : h('span', { class: x.chance >= 0.55 ? 'bom' : x.chance <= 0.45 ? 'ruim' : '' }, pct(x.chance))),
      h('td.n', null, x.chance === null ? '–' : x.melhor ? h('b.bom', null, pct(x.melhor.chance)) : h('span.fraco', null, x.chance < 0.5 ? 'nenhuma ajuda' : 'já é a melhor')),
      h('td', null, x.melhor ? h('button', { 'aria-expanded': String(aberto), onclick: () => { rivalAberto = aberto ? null : x.nick; desenhar(true); } }, aberto ? 'Fechar' : 'Como ajustar') : null, ' ', botaoCartas(c, x.nick))),
    aberto && x.melhor ? h('tr.aberta', null, h('td', { colSpan: 6 }, h('.duas', null,
      h('div', null, h('b', null, `Time de ${x.nick}`), x.real ? tabuleiro(x.time.map((t, i) => ({ id: i, nome: t.nome, especie: t.especie, shiny: t.shiny, casa: t.casa, luta: true })), {}, false, '.mini', 'como ele começou contra você') : h('p.fraco', null, 'Ainda não vi em que casa ele começa. A conta usa a posição mais provável desse time.')),
      h('div', null, h('b', null, 'Seu time contra ele'), tabuleiro(c.time, x.melhor.casas, true, '.mini', 'quem muda de casa está marcado'))),
      h('p', null, 'Mude ', muda.map((t, i) => [i ? (i === muda.length - 1 ? ' e ' : ', ') : '', h('b', null, t.nome), ` da casa ${t.casa + 1} para a ${x.melhor.casas[t.id] + 1}`]), '.'),
      x.geral ? h('p', null, `Contra todos os outros, essa posição ${x.geral.com < x.geral.hoje - 0.01 ? 'cairia' : x.geral.com > x.geral.hoje + 0.01 ? 'subiria' : 'ficaria igual'}: ${pct(x.geral.hoje)} hoje, ${pct(x.geral.com)} com ela.`) : null)) : null,
    rivalCartas === x.nick ? h('tr.aberta', null, h('td', { colSpan: 6 }, painelRival(c, x.nick))) : null];
  };
  return h('div', null, h('h2', null, 'Quem você mais enfrenta'), h('p.fraco', null, 'O jogo só mostra o adversário quando a partida começa, então não dá para trocar a posição para um só. Quem aparece mais pesa mais na posição automática.'),
    u && u.partidas > 1 ? h('.aviso', { class: u.vitorias / u.partidas < 0.4 ? 'ruim' : '' }, `Última partida: ${u.venci ? 'ganhou de' : 'perdeu para'} `, h('b', null, u.nick), `. Contra ele, você tem ${u.vitorias} ${u.vitorias === 1 ? 'vitória' : 'vitórias'} em ${u.partidas} partidas.`) : null,
    h('.rola', null, h('table', null, h('thead', null, h('tr', null, h('th', null, 'Adversário'), h('th.n', null, 'Suas vitórias'), h('th', null, 'Time dele'), h('th.n', null, 'Chance com a posição de hoje'), h('th.n', null, 'Com a melhor contra ele'), h('th', null, ''))), h('tbody', null, l.map(lin)))));
}
const TIPOS_PT = { NORMAL: 'Normal', FIRE: 'Fogo', WATER: 'Água', ELECTRIC: 'Elétrico', GRASS: 'Planta', ICE: 'Gelo', FIGHTING: 'Lutador', POISON: 'Veneno', GROUND: 'Terra', FLYING: 'Voador', PSYCHIC: 'Psíquico', BUG: 'Inseto', ROCK: 'Pedra', GHOST: 'Fantasma', DRAGON: 'Dragão', DARK: 'Sombrio', STEEL: 'Aço', FAIRY: 'Fada' };
const n1 = (v) => (v === null || v === undefined ? '–' : v.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }));
// Nota de 1 a 10 com barra. O traço marca 5,5: metade dos duelos ganhos
const notaBarra = (v, cls = '') => h(`.nota${cls}`, { title: `força ${n1(v)} de 10` }, h('b', { class: v >= 6.5 ? 'bom' : v < 4.5 ? 'ruim' : '' }, n1(v)), h('.trilho', null, (() => { const i = h('i'); i.style.width = `${((v - 1) / 9) * 100}%`; return i; })()));
const tempo = (horas) => (horas === null || horas === undefined ? null : horas < 1 ? 'menos de 1 hora' : horas < 48 ? `${Math.round(horas)} horas` : `${(horas / 24).toLocaleString('pt-BR', { maximumFractionDigits: horas < 240 ? 1 : 0 })} dias`);

function pvp() {
  const p = E.pvp;
  if (!p) return h('.vazio', null, 'Abrindo…');
  if (!p.contas.length) return h('.larg', null, h('h1', null, 'PvP'), h('.vazio', null, 'Esperando o jogo carregar nas contas.'));
  if (!p.contas.some((c) => c.conta === contaPvp)) contaPvp = [...p.contas].sort((x, y) => y.partidas - x.partidas)[0].conta;
  const c = p.contas.find((x) => x.conta === contaPvp);
  const nomes = { bronze: 'Bronze', prata: 'Prata', ouro: 'Ouro', platina: 'Platina', diamante: 'Diamante', mestre: 'Mestre', graomestre: 'Grão Mestre', grao_mestre: 'Grão Mestre', challenger: 'Challenger' };
  const r = c.rank;
  const TIT = { time: ['Meu time', 'Seu time contra os times que você enfrentou, em lutas simuladas com as regras do jogo.'], cartas: ['Cartas', 'Seus Pokémon com nota de 0 a 100: luta, IVs, qualidade, potência, shiny e passiva.'], forca: ['Força do time', 'De 1 a 10, medida contra os Pokémon que os seus adversários usam.'], zmove: ['Z-Move', 'Qual tipo rende mais em cada Pokémon, Físico ou Especial, e em quem gastar primeiro.'], rivais: ['Adversários', 'Contra quem você ganha, contra quem perde e como ajustar.'], reforcos: ['Reforços à venda', 'Procura no mercado quem deixaria este time mais forte e testa cada um em lutas simuladas.'], comparar: ['Comparar dois Pokémon', 'Cole a ficha dos dois, do jeito que o jogo copia, ou escolha um dos seus.'] }[sub];
  return h('.larg', null,
    h('.linha.entre', null, h('div', null, h('h1', null, TIT[0]), h('.fraco', null, TIT[1])),
      h('.linha', null, r ? h('span.selo', null, `${nomes[r.tierId] ?? r.tierId ?? ''} ${r.divisaoNum ?? ''}, ${I(r.pontos)} pontos`) : null, p.contas.length > 1 ? h('select', { 'aria-label': 'Conta', onchange: (e) => { contaPvp = Number(e.target.value); reforcos = null; e.target.blur(); desenhar(true); } }, p.contas.map((x) => h('option', { value: String(x.conta), selected: x.conta === contaPvp }, nomeConta(x.conta)))) : null)),
    p.ocupado ? h('.cartao', { style: 'margin:14px 0' }, h('.linha.entre', null, h('span', null, `${p.ocupado.nome}…`), h('span.fraco', null, `${p.ocupado.pct}%`)), h('.barra', null, (() => { const i = h('i'); i.style.width = `${p.ocupado.pct}%`; return i; })())) : null,
    ({ time: abaTime, cartas: abaCartas, forca: abaForca, zmove: abaZmove, rivais: abaRivais, reforcos: abaReforcos, comparar: abaComparar })[sub](c));
}
function abaTime(c) {
  const a = c.analise;
  const presos = c.time.filter((x) => !x.luta);
  return h('div', null,
    presos.map((x) => h('.aviso.ruim', null, h('.linha.entre', null, h('div', null, h('b', null, `${x.nome ?? 'Um Pokémon do time'} não está lutando.`), h('div', null, x.anuncio ? 'Ele está anunciado no mercado, então seu time entra com um a menos.' : 'Ele está no time, mas não está nesta conta.'), a?.cheio && x.anuncio ? h('div', null, `Na simulação, com ele de volta você passa de ${pct(a.atual.chance)} para ${pct(a.cheio.chance)} de vitórias.`) : null), x.anuncio ? h('button.forte', { onclick: () => tirar(c.conta, { id: x.anuncio.id, nome: x.nome }) }, 'Tirar do mercado') : null))),
    h('.numeros', null,
      h('.cartao', null, h('.fraco', null, 'Força do time'), c.forca && !c.forca.velha ? notaBarra(c.forca.nota) : h('b', null, h('button.liso', { onclick: () => irPara('forca') }, 'Medir'))),
      h('.cartao', null, h('.fraco', null, 'Partidas guardadas'), h('b', null, I(c.partidas)), h('.fraco', null, `${I(c.vitorias)} vitórias, ${c.times} times diferentes`)),
      h('.cartao', null, h('.fraco', null, 'Vitórias na simulação'), h('b', null, a?.atual ? pct(a.atual.chance) : '–'), h('.fraco', null, a?.acerto ? `feita ${quando(a.em)}; acertou quem venceu em ${a.acerto.certos} de ${a.acerto.de}` : 'clique em Analisar')),
      c.resultados?.[2].partidas ? c.resultados.slice(0, 2).map((x) => h('.cartao', null, h('.fraco', null, x.nome), x.partidas ? [h('b', null, `${I(x.vitorias)} de ${I(x.partidas)} (${pct(x.vitorias / x.partidas)})`), h('div', { class: x.pontos > 0 ? 'bom' : x.pontos < 0 ? 'ruim' : 'fraco' }, `${x.pontos > 0 ? '+' : ''}${I(x.pontos)} pontos`)] : h('b', null, 'nenhuma partida'))) : null),
    blocoAgenda(c),
    blocoAuto(c),
    h('.linha', null, botao(a ? 'Analisar de novo' : 'Analisar meu time', async () => { recado('Analisando. Leva de 1 a 4 minutos; pode continuar usando.'); const x = await acao('pvpAnalisar', { id: c.conta }); if (x) recado('Análise pronta.', 'pvp'); }, '.forte'), botao('Ler partidas novas', () => acao('pvpLer', { id: c.conta }))),
    a && a.fase === 'coletando' ? h('.aviso', null, `Ainda juntando dados: conheço ${a.adversarios} times e preciso de ${a.minimo}. Jogue mais algumas partidas. As sugestões abaixo são só um rascunho.`) : null,
    h('.duas', null, h('div', null, h('h2', null, 'Posição de hoje'), tabuleiro(c.time, {}, false)),
      a?.posicao ? h('div', null, h('h2', null, a.posicao.melhorou ? 'Posição sugerida' : 'Sua posição já é a melhor que encontrei'), a.posicao.melhorou ? [tabuleiro(c.time, a.posicao.casas, true), h('p', null, `Vitórias na simulação: de ${pct(a.posicao.antes)} para `, h('b.bom', null, pct(a.posicao.depois)), ` (margem de ${Math.max(1, Math.round(a.posicao.margem * 100))} pontos)${a.posicao.provas ? `, testada contra ${a.posicao.provas} times que não entraram na busca ou que você enfrenta sempre` : ''}.`), botao('Usar esta posição', async () => { const x = await acao('pvpAplicar', { id: c.conta, casas: a.posicao.casas }); if (x) recado(`${x.ok ? 'Posição gravada no jogo.' : x.motivo}${x.voltou ? ' Você já está de volta na fila.' : x.voltou === false ? ' Ainda não voltei para a fila; continuo tentando.' : ''}`, x.ok ? 'pvp' : 'erro'); }, '.forte')] : null) : null),
    timeEmCartas(c),
    a?.trocas.length ? h('div', null, h('h2', null, 'Trocas com Pokémon que você já tem'), h('ul', null, a.trocas.map((t) => h('li', null, `${t.sai ? `${t.entra.nome} (Nv ${I(t.entra.nivel)}) no lugar de ${t.sai.nome}` : `Colocar ${t.entra.nome} (Nv ${I(t.entra.nivel)}) na vaga`}: vitórias em `, h('b.bom', null, pct(t.chance)), '.')))) : null,
    a ? h('p.fraco', null, `A Central guarda em que casa cada adversário começou. Já sei a posição de verdade de ${I(a.reais ?? 0)} dos ${I(a.adversarios)} times; para os outros, usa a mais provável e a mesma espelhada.`) : null);
}
function abaRivais(c) {
  const a = c.analise;
  return h('div', null, blocoProcura(c), blocoRivais(c), blocoPorNivel(c), blocoIdeal(c),
    a?.confrontos.length ? h('div', null, h('h2', null, 'Contra quem você ganha e perde'), h('.rola', null, h('table', null, h('thead', null, h('tr', null, h('th', null, 'Adversário'), h('th', null, 'Time dele'), h('th.n', null, 'Sua chance hoje'), h('th', null, 'Última partida'), h('th', null, ''))), h('tbody', null, [...a.confrontos].sort((x, y) => x.chance - y.chance).map((x) => [h('tr', null, h('td', null, x.nick, h('small', null, x.pontos ? `${I(x.pontos)} pontos` : '')), h('td', null, h('.fila', null, x.time.map((t) => h('span', { title: t.nome }, boneco(t.especie, t.shiny, '.peq')))), h('small', null, x.time.map((t) => t.nome).join(', ')), nivelDoTime(c, x.time)), h('td.n', null, h('span', { class: x.chance >= 0.55 ? 'bom' : x.chance <= 0.45 ? 'ruim' : '' }, pct(x.chance))), h('td', null, x.venci ? 'ganhou' : 'perdeu', x.meus && x.meus < 5 ? h('small', null, `você lutou com ${x.meus}`) : null), h('td', null, botaoCartas(c, x.nick))), rivalCartas === x.nick && !(c.rivais ?? []).some((y) => y.nick === x.nick) ? h('tr.aberta', null, h('td', { colSpan: 5 }, painelRival(c, x.nick))) : null]))))) : h('.vazio', null, 'Clique em Analisar meu time, na aba Meu time, para ver sua chance contra cada um.'));
}

// ---- Força ----
function abaForca(c) {
  const f = c.forca;
  const medir = botao(f ? 'Medir de novo' : 'Medir a força', async () => { recado('Medindo. Leva de 1 a 4 minutos; pode continuar usando.'); const x = await acao('pvpForca', { id: c.conta }); if (x) recado('Força medida.', 'pvp'); }, '.forte');
  if (!f) return h('div', null, h('.cartao', { style: 'margin:16px 0' }, h('p', null, 'Dá uma nota de 1 a 10 para cada Pokémon e para o time, mostra o que mais ajudaria a subir e monta o melhor time com o que você já tem na conta.'), medir));
  const t = f.melhorTime;
  const doTime = f.pokemons.filter((x) => x.noTime); const fora = f.pokemons.filter((x) => !x.noTime);
  const linhaP = (x) => h('tr', null, h('td', null, comBoneco(x.especie, x.shiny, x.nome, h('small', null, `Nv ${I(x.nivel)}  P${x.potencia}${x.shiny ? '  shiny' : ''}`))), h('td', null, notaBarra(x.nota)), h('td.n', null, x.falta === null ? '–' : `${Math.round(x.falta * 100)} pontos`));
  const usar = async () => {
    if (!await perguntar('Usar este time no PvP?', [`Entram: ${t.time.filter((x) => x.novo).map((x) => x.nome).join(', ')}. Saem: ${t.saem.map((x) => x.nome).join(', ') || 'ninguém'}.`, 'A Central sai da fila, grava o time e as posições no jogo, confere e volta para a fila.'], 'Usar este time')) return;
    const x = await acao('pvpUsarTime', { id: c.conta });
    if (x) recado(`${x.ok ? 'Time gravado no jogo.' : x.motivo}${x.voltou ? ' Você já está de volta na fila.' : ''}`, x.ok ? 'pvp' : 'erro');
  };
  return h('div', null,
    f.velha ? h('.aviso', null, 'Seu time mudou depois desta medida. Meça de novo para atualizar.') : null,
    h('.forca', null, h('.cartao', null, h('.fraco', null, 'Força do time'), notaBarra(f.nota, '.grande'), h('.fraco', null, `Ganha ${pct(f.chance)} das lutas simuladas contra ${I(f.adversarios)} times${f.fonte !== c.conta ? ` da ${nomeConta(f.fonte)}` : ''}. Medida ${quando(f.em)}.`), f.incompleto ? h('.ruim', null, 'Seu time está com menos de cinco.') : null, h('.linha', { style: 'margin-top:12px' }, medir)),
      h('.cartao', null, h('p', null, h('b', null, 'Como ler: '), '5,5 é empate, você ganha metade. 10 ganha de todos. A nota de cada Pokémon vem de duelos de um contra um com os Pokémon dos seus adversários.'), h('p', { style: 'margin:0' }, '“Falta que faz” é quantos pontos de vitória o time perde sem ele. Quem tem nota baixa e faz pouca falta é o primeiro a trocar.'))),
    h('h2', null, 'O que mais ajuda agora'),
    f.melhorias.length ? h('.rola', null, h('table', null, h('thead', null, h('tr', null, h('th', null, 'Pokémon'), h('th', null, 'O que fazer'), h('th', null, 'Força do time'), h('th.n', null, 'Vitórias'), h('th.n', null, 'Tempo na casa'))), h('tbody', null, f.melhorias.map((x) => h('tr', null, h('td', null, x.nome), h('td', null, x.z ? `${x.texto} de ${TIPOS_PT[x.z] ?? x.z}` : x.texto), h('td', null, `${n1(f.nota)} para `, h('b.bom', null, n1(x.nota))), h('td.n', null, `+${Math.max(1, Math.round(x.media * 100))} pontos`), h('td.n', null, x.tipo !== 'nivel' ? '–' : tempo(x.horas) ?? 'ainda medindo')))))) : h('.vazio', null, 'Nenhuma mudança isolada melhora o time de forma clara.'),
    h('h2', null, 'O melhor time com o que você tem'),
    !t ? h('.vazio', null, 'Não há outro Pokémon nesta conta com o nível mínimo do Ranqueado.') : t.igual ? h('.vazio', null, 'Seu time de hoje já é o melhor que dá para montar nesta conta.')
      : h('.duas', null, h('div', null, tabuleiro(t.time.map((x) => ({ id: x.id, nome: x.nome, especie: x.especie, shiny: x.shiny, casa: x.casa, luta: true })), {}, false)),
        h('div', null, h('p.frase', null, 'Força de ', h('b', null, n1(t.notaAntes)), ' para ', h('b', null, n1(t.notaDepois)), ` (${pct(t.antes)} para ${pct(t.depois)} de vitórias na simulação).`),
          h('table', null, h('tbody', null, t.time.map((x) => h('tr', null, h('td', null, comBoneco(x.especie, x.shiny, x.nome, h('small', null, `Nv ${I(x.nivel)}, casa ${x.casa + 1}`))), h('td', null, notaBarra(x.nota)), h('td', null, x.novo ? h('span.selo.bom', null, 'entra') : null))))),
          t.saem.length ? h('p', { style: 'margin-top:10px' }, `Sai: ${t.saem.map((x) => x.nome).join(', ')}.`) : null, f.velha ? null : botao('Usar este time', usar, '.forte'))),
    h('h2', null, 'Pokémon do time'), h('.rola', null, h('table', null, h('thead', null, h('tr', null, h('th', null, 'Pokémon'), h('th', null, 'Força'), h('th.n', null, 'Falta que faz'))), h('tbody', null, doTime.map(linhaP)))),
    fora.length ? h('div', null, h('h2', null, 'Outros da conta'), h('.rola', null, h('table', null, h('thead', null, h('tr', null, h('th', null, 'Pokémon'), h('th', null, 'Força'), h('th.n', null, ''))), h('tbody', null, fora.map((x) => linhaP({ ...x, falta: null })))))) : null,
    blocoTorneio(c));
}

// ---- Reforços ----
const ivsCurto = (x) => (!x.ivs ? h('td', null, '–') : h('td', { title: Object.entries(IVS).map(([k, n]) => `${n} ${x.ficha.ivs[k]}`).join(', ') }, h('span', { class: x.ivs.pontosDano >= 70 ? 'bom' : x.ivs.pontosDano < 35 ? 'ruim' : '' }, x.ivs.pontosDano >= 70 ? 'no lugar certo' : x.ivs.pontosDano < 35 ? 'fora do lugar' : 'razoáveis'), h('small', null, `dano ${x.ivs.pontosDano}, geral ${x.ivs.pontos} de 100`)));
function abaReforcos(c) {
  const F = formaReforco;
  const campo = (k, rot, extra = {}) => h('label', null, rot, h('input', { inputmode: 'numeric', value: F[k], ...extra, oninput: (e) => { F[k] = e.target.value; } }));
  const escolha = (k, rot, l) => h('label', null, rot, h('select', { onchange: (e) => { F[k] = e.target.value; e.target.blur(); desenhar(true); } }, l.map(([v, n]) => h('option', { value: v, selected: F[k] === v }, n))));
  const caixa = (k, rot) => h('label.chave', null, h('input', { type: 'checkbox', checked: F[k], onchange: (e) => { F[k] = e.target.checked; } }), rot);
  const num = (v) => Number(String(v).replace(/[^\d]/g, '')) || 0;
  const buscar = async () => {
    recado('Procurando ofertas e testando no seu time. Leva alguns minutos.');
    const r = await acao('pvpReforcos', { id: c.conta, modo: F.modo, maxGold: num(F.maxGold) * 1e6, maxOrb: num(F.maxOrb), potenciaMin: Number(F.potenciaMin), soShiny: F.soShiny, soP5: F.soP5, soPassiva: F.soPassiva, tipo: F.tipo, nivelMin: num(F.nivelMin), dias: num(F.dias), casa: F.casa });
    if (r) { reforcos = { ...r, conta: c.conta }; recado(r.testadas === 1 ? '1 oferta testada.' : `${I(r.testadas)} ofertas testadas.`, 'pvp'); desenhar(true); }
  };
  const r = reforcos?.conta === c.conta ? reforcos : null;
  const casas = [['medido', c.ritmo?.porHora ? `Ritmo medido na conta (${curto(c.ritmo.porHora)} de XP/h)` : 'Ritmo medido na conta'], ...(E.casas ?? []).map((x) => [x.id, `Casa ${x.nome} (${Math.round(x.parte * 100)}% do XP da hunt)`])];
  const potencial = F.modo !== 'pronto';
  // quando ele entra no time: já, ou depois de quanto tempo upando na casa e na hunt
  const quandoEntra = (x) => {
    const z = x.reforco;
    const lugar = z.sai ? `no lugar de ${z.sai}` : 'na vaga livre';
    if (!z.potencial) return h('td', null, h('b.bom', null, 'Entra no time agora'), h('small', null, lugar));
    const casa = tempo(z.horas); const hunt = tempo(z.hunt?.horas);
    return h('td', null, h('b.potencial', null, casa || hunt ? 'Com potencial' : 'Com potencial, tempo ainda sem medida'),
      casa ? h('div', null, h('b', null, casa), ' upando na casa') : null,
      hunt ? h('div', { title: `Começa em ${z.hunt.comeca} e termina em ${z.hunt.hunt}` }, h('b', null, hunt), ' upando na hunt') : null,
      h('small', null, `até o nível ${I(z.nivel)}${z.evolui ? `, evoluindo para ${z.evolui}` : ''}. Depois entra ${lugar}.`));
  };
  const linhaR = (x) => h('tr', null, h('td', null, comBoneco(x.ficha?.speciesId, x.ficha?.shiny, h('span', null, x.nome, ' ', seloNota(x.ficha)), descr(x.ficha), x.reforco.passiva ? h('span.selo', { title: 'Passiva dele no PvP' }, `passiva ${x.reforco.passiva}`) : null)),
    quandoEntra(x), h('td.n', null, `de ${pct(r.atual)} para `, h('b.bom', null, pct(x.reforco.chance))),
    h('td.n', null, din(x.preco, x.moeda), h('small', null, !x.est.justo || !x.est.n || x.est.confianca === 'baixa' ? 'sem vendas parecidas para comparar' : `justo: ${dinc(x.est.justo, x.moeda)}`)), ivsCurto(x), h('td', null, botao('Comprar', () => comprar(x, 'time'))));
  const tabelaR = (l) => h('.rola', null, h('table', null, h('thead', null, h('tr', null, h('th', null, 'Pokémon'), h('th', null, 'Quando entra'), h('th.n', null, 'Vitórias do time'), h('th.n', null, 'Preço'), h('th', null, 'IVs'), h('th', null, ''))), h('tbody', null, l.map(linhaR))));
  const prontos = r?.tabela.filter((x) => !x.reforco.potencial) ?? []; const futuros = r?.tabela.filter((x) => x.reforco.potencial) ?? [];
  return h('div', null,
    h('.cartao', { style: 'margin:16px 0' }, h('.campos', null,
      escolha('modo', 'O que procurar', [['tudo', 'Quem entra agora e quem tem potencial'], ['pronto', 'Só quem entra no time agora'], ['potencial', 'Só quem tem potencial']]),
      campo('maxGold', 'Até quantos milhões de coins'), campo('maxOrb', 'Até quantas gemas'),
      escolha('potenciaMin', 'Potência', [['1', 'Qualquer'], ['2', 'P2 ou mais'], ['3', 'P3 ou mais'], ['4', 'P4 ou mais'], ['5', 'Só P5']]),
      escolha('tipo', 'Tipo', [['', 'Qualquer'], ...Object.entries(TIPOS_PT)]),
      F.modo !== 'potencial' ? campo('nivelMin', 'Nível mínimo de quem entra agora') : null,
      potencial ? campo('dias', 'Até quantos dias upando na casa') : null, potencial ? escolha('casa', 'Ele vai upar em', casas) : null),
    h('.linha', { style: 'margin-top:14px' }, caixa('soPassiva', 'Só com passiva'), caixa('soP5', 'Só P5'), caixa('soShiny', 'Só shiny'), botao('Procurar reforços', buscar, '.forte')),
    potencial ? h('p.fraco', { style: 'margin:12px 0 0' }, 'Com potencial: um Pokémon novo, de nível baixo, testado como se já tivesse evoluído até a forma final e upado pelo prazo que você deu, com os mesmos IVs, potência e qualidade. O jogo só deixa usar Pokémon até 5 níveis acima do treinador. Evoluir ainda gasta pedras. O tempo na hunt é com ele em campo, na hunt que mais dá XP em cada nível.') : null),
    r ? [
      r.meus?.length ? h('p.fraco', null, `Seu time hoje: ${r.meus.map((x) => x.nome).join(', ')}.${r.ritmo?.porHora ? ` Ritmo usado para upar: ${curto(r.ritmo.porHora)} de XP por hora, ${r.ritmo.fonte === 'medido' ? 'medido num Pokémon seu que está upando' : `estimado pela casa ${r.ritmo.casa} sobre o XP da sua hunt`}.` : ''}`) : null,
      F.modo !== 'potencial' || prontos.length ? h('div', null, h('h2', null, 'Entram no time agora'), prontos.length ? tabelaR(prontos) : h('.vazio', null, 'Nenhuma oferta pronta dentro do seu preço melhora este time.')) : null,
      potencial || futuros.length ? h('div', null, h('h2', null, 'Com potencial'), futuros.length ? tabelaR(futuros) : h('.vazio', null, 'Nenhum Pokémon novo dentro do seu preço e do prazo melhoraria este time.')) : null,
    ] : null);
}

// ---- Comparar ----
const comp = { a: { texto: '', dono: '' }, b: { texto: '', dono: '' }, r: null };
function abaComparar(c) {
  const lado = (k, nome) => h('.cartao', null, h('label.colar', null, h('span', null, nome),
    h('textarea', { rows: 6, spellcheck: 'false', placeholder: 'Cole aqui a ficha copiada no jogo', oninput: (e) => { comp[k].texto = e.target.value; if (e.target.value.trim()) comp[k].dono = ''; } }, comp[k].texto)),
  h('label.colar', { style: 'margin-top:8px' }, h('span', null, 'ou um Pokémon seu'), h('select', { onchange: (e) => { comp[k].dono = e.target.value; if (e.target.value) comp[k].texto = ''; e.target.blur(); desenhar(true); } }, h('option', { value: '' }, 'escolher…'), (E.pokemons ?? []).map((p) => { const v = `${p.conta}:${p.id}`; return h('option', { value: v, selected: comp[k].dono === v }, `${p.nome} Nv ${I(p.nivel)} P${p.potencia}${p.shiny ? ' shiny' : ''} (${nomeConta(p.conta)})`); }))));
  const pega = (x) => { if (!x.dono) return { texto: x.texto }; const [conta, pokemonId] = x.dono.split(':').map(Number); return { conta, pokemonId }; };
  const ir = async () => {
    for (const [k, n] of [['a', 'primeiro'], ['b', 'segundo']]) if (!comp[k].dono && !comp[k].texto.trim()) { recado(`Falta o ${n} Pokémon.`, 'atencao'); return; }
    recado('Comparando. Leva menos de um minuto.');
    const r = await acao('comparar', { id: c.conta, a: pega(comp.a), b: pega(comp.b) });
    if (r) { comp.r = r; recado('Comparação pronta.', 'pvp'); desenhar(true); }
  };
  return h('div', null, h('.dois', { style: 'margin:16px 0' }, lado('a', 'Pokémon A'), lado('b', 'Pokémon B')), h('.linha', null, botao('Comparar', ir, '.forte'), comp.r ? h('button', { onclick: () => { comp.a = { texto: '', dono: '' }; comp.b = { texto: '', dono: '' }; comp.r = null; desenhar(true); } }, 'Limpar') : null), comp.r ? quadroComparar(comp.r) : null);
}
function quadroComparar(r) {
  const [A, B] = r.lados; const v = r.pvp;
  const linha = (rot, a, b, mostra, dica) => { const d = a === null || b === null || a === undefined || b === undefined ? 0 : a - b; const cel = (x, venceu) => h('td.n', { class: venceu ? 'venceu' : '' }, x === null || x === undefined ? '–' : mostra(x)); return h('tr', null, h('th', { scope: 'row', title: dica ?? null }, rot, dica ? h('small', null, dica) : null), cel(a, d > 0), cel(b, d < 0)); };
  const xp = (x) => x?.xp?.[0]; const ouro = (x) => x?.ouro?.[0]; const L = r.hunts?.lista ?? [];
  const pve = [xp(L[0])?.xpH ?? A.dano, xp(L[1])?.xpH ?? B.dano];
  const nomeA = A.nome === B.nome ? `${A.nome} A` : A.nome; const nomeB = A.nome === B.nome ? `${B.nome} B` : B.nome;
  const frase = (rot, a, b, texto) => h('.cartao', null, h('.fraco', null, rot), h('b', null, Math.abs(a - b) < 1e-9 ? 'Empate' : a > b ? nomeA : nomeB), h('.fraco', null, texto));
  const hunt = (x, k) => (x ? h('span', null, `${curto(x[k])}`, h('small', null, x.nome)) : '–');
  const bloco = (t, ls) => h('tbody', null, h('tr.titulo', null, h('th', { colSpan: 3 }, t)), ls);
  const S = [['hp', 'HP'], ['atk', 'Ataque'], ['def', 'Defesa'], ['spAtk', 'Ataque especial'], ['spDef', 'Defesa especial'], ['speed', 'Velocidade']];
  const vezes2 = Math.max(...pve) / Math.max(1, Math.min(...pve));
  return h('div', null,
    [A, B].flatMap((x, i) => x.avisos.length ? [h('.aviso', null, `${i ? nomeB : nomeA}: ficha ${x.avisos.join('; ')}.`)] : []),
    h('.numeros', null, frase('Mais forte no PvP', v.noTime ? v.noTime[0].chance : v.duelo, v.noTime ? v.noTime[1].chance : 1 - v.duelo, v.noTime ? `no seu time: ${pct(Math.max(v.noTime[0].chance, v.noTime[1].chance))} de vitórias contra ${pct(Math.min(v.noTime[0].chance, v.noTime[1].chance))}` : 'no duelo de um contra um'),
      frase('Melhor no PvE', pve[0], pve[1], xp(L[0]) && xp(L[1]) ? `${vezes2.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} vezes o XP por hora do outro` : `${vezes2.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} vezes o dano do outro`)),
    h('.rola', null, h('table.versus', null, h('thead', null, h('tr', null, h('th', null, ''), h('th.n', null, nomeA, descr(A.ficha)), h('th.n', null, nomeB, descr(B.ficha)))),
      bloco('PvP', [linha('Duelo um contra um', v.duelo, 1 - v.duelo, pct), v.notas ? linha('Força contra seus adversários', v.notas[0], v.notas[1], (x) => `${n1(x)} de 10`) : null, v.noTime ? linha('Vitórias do seu time com ele', v.noTime[0].chance, v.noTime[1].chance, pct, `hoje: ${pct(v.hoje)}`) : null,
        v.noTime ? h('tr', null, h('th', { scope: 'row' }, 'Melhor lugar no time'), v.noTime.map((x) => h('td.n', null, x.sai ? `no lugar de ${x.sai}` : 'na vaga', x.ganho <= x.margem ? h('small', null, 'não melhora o time') : null))) : null]),
      bloco('PvE (hunts)', [
        L.length ? h('tr', null, h('th', { scope: 'row' }, 'Melhor XP por hora'), L.map((x, i) => h('td.n', { class: (xp(x)?.xpH ?? 0) > (xp(L[1 - i])?.xpH ?? 0) ? 'venceu' : '' }, hunt(xp(x), 'xpH')))) : null,
        L.length ? h('tr', null, h('th', { scope: 'row' }, 'Melhor ouro por hora'), L.map((x, i) => h('td.n', { class: (ouro(x)?.ouroH ?? 0) > (ouro(L[1 - i])?.ouroH ?? 0) ? 'venceu' : '' }, hunt(ouro(x), 'ouroH')))) : null,
        L.some((x) => x?.outland) ? h('tr', null, h('th', { scope: 'row' }, 'Outland, abates por hora'), L.map((x, i) => h('td.n', { class: (x?.outland?.killsH ?? 0) > (L[1 - i]?.outland?.killsH ?? 0) ? 'venceu' : '' }, hunt(x?.outland, 'killsH')))) : null,
        linha('Dano por minuto', A.dano, B.dano, curto, 'contra o mesmo alvo'), linha('Quanto aguenta', A.resistencia, B.resistencia, curto, 'HP e defesas juntos')]),
      bloco('IVs e preço', [linha('IVs no lugar certo, dano', A.ivs?.pontosDano, B.ivs?.pontosDano, (x) => `${x} de 100`), linha('IVs no lugar certo, geral', A.ivs?.pontos, B.ivs?.pontos, (x) => `${x} de 100`),
        h('tr', null, h('th', { scope: 'row' }, 'Preço justo'), [A, B].map((x) => h('td.n', null, x.preco.gold.justo ? h('div', null, din(x.preco.gold.justo, 'gold')) : null, x.preco.orb.justo ? h('div', null, din(x.preco.orb.justo, 'orb')) : null, !x.preco.gold.justo && !x.preco.orb.justo ? '–' : null)))]),
      bloco('Status no nível de agora', S.map(([k, n]) => linha(n, A.stats[k], B.stats[k], (x) => I(x)))))),
    h('p.fraco', { style: 'margin-top:12px' }, r.hunts ? 'As hunts usam os bônus desta conta agora (VIP, evento, bicicleta) e só entram as liberadas para o nível do treinador.' : 'Não consegui a conta das hunts nesta conta agora, então o PvE compara só o dano e a resistência.'));
}

// ---- Desenho ----
let ultima = '';
function desenhar(forca = false) {
  if (!E) return;
  topo();
  const corpo = $('#corpo');
  const foco = document.activeElement;
  const chave = PAGINA + sub;
  // enquanto você digita ou escolhe algo, a tela não é redesenhada por baixo
  if (!forca && corpo.contains(foco) && /INPUT|SELECT|TEXTAREA/.test(foco.tagName) && foco.type !== 'checkbox' && ultima === chave) return;
  if (!forca && (corpo.querySelector('button:active') || (PAGINA !== 'pvp' && corpo.querySelector('button:disabled')))) return; // no PvP a conta demora: a barra de andamento precisa andar
  const rolagem = corpo.scrollTop;
  corpo.replaceChildren(PAGINA === 'pvp' ? pvp() : mercado());
  corpo.scrollTop = ultima === chave ? rolagem : 0;
  pintarBonecos();
  pintarNotas();
  ultima = chave;
}
app.addEventListener('message', (ev) => {
  const m = ev.data;
  if (m.canal === 'resposta') { const ok = pendentes.get(m.pedido); pendentes.delete(m.pedido); ok?.(m); }
  else if (m.canal === 'cores') pintar(Object.entries(m.cores));
  else if (m.canal === 'ir') { if (ABAS.some(([id]) => id === m.sub)) irPara(m.sub); }
  else if (m.canal === 'aviso') recado(m.dados.texto, m.dados.tipo);
  else if (m.canal === 'estado') { E = m.dados; if (E.especies) listaEspecies = E.especies; desenhar(); }
});
const sinal = () => mandar('sinal', { pagina: PAGINA, sub, conta: contaHist, visivel: document.visibilityState !== 'hidden' });
document.addEventListener('visibilitychange', sinal);
sinal();
// relógio à parte: com a janela atrás de outra, o relógio da página quase para e o programa acharia que ela travou
try { new Worker('relogio.js').onmessage = sinal; } catch { setInterval(sinal, 4000); }
setTimeout(() => { if (!E) $('#corpo').replaceChildren(h('.vazio', null, 'A Central ainda está ligando o motor. Isso se resolve sozinho em até um minuto.')); }, 12000);
