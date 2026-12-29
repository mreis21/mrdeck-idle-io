// Site do ranking do MRdeck. Tudo vem do arquivo dados.json, feito pelo programa. Nenhuma conexão com o jogo.
'use strict';
const $ = (s) => document.querySelector(s);
function h(tag, attrs, ...filhos) {
  const [nome, ...cls] = tag.split('.'); const el = document.createElement(nome || 'div'); if (cls.length) el.className = cls.join(' ');
  for (const [k, v] of Object.entries(attrs ?? {})) { if (v === null || v === undefined || v === false) continue; if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else if (k === 'class') el.className += ` ${v}`; else if (k === 'value') el.value = v; else el.setAttribute(k, v === true ? '' : v); }
  el.append(...filhos.flat(9).filter((x) => x !== null && x !== undefined && x !== false && x !== '')); return el;
}
const TIPOS = { FIRE: ['Fogo', '#e8662a'], WATER: ['Água', '#4a86e8'], GRASS: ['Planta', '#4f9e3a'], ELECTRIC: ['Elétrico', '#d9a514'], NORMAL: ['Normal', '#9a9a7a'], ICE: ['Gelo', '#4fb3bf'], FIGHTING: ['Lutador', '#b8392f'], POISON: ['Veneno', '#94409a'], GROUND: ['Terra', '#b98a3c'], FLYING: ['Voador', '#7f78d8'], PSYCHIC: ['Psíquico', '#e0487c'], BUG: ['Inseto', '#85961c'], ROCK: ['Pedra', '#93803a'], GHOST: ['Fantasma', '#64509a'], DRAGON: ['Dragão', '#5a3ae0'], DARK: ['Sombrio', '#5f4a3c'], STEEL: ['Aço', '#7c7ca6'], FAIRY: ['Fada', '#d070a0'] };
const IVS = ['HP', 'ATQ', 'DEF', 'ATE', 'DFE', 'VEL'];
const IVS_LONGO = ['HP', 'Ataque', 'Defesa', 'Ataque Especial', 'Defesa Especial', 'Velocidade'];
const LIMITE = { g: 300, t: 100, e: 30 }; // até onde o arquivo leva cada ranking inteiro
const PIX = 'mreis2122@gmail.com';
const BAIXAR = 'https://github.com/mreis21/mrdeck-idle-io#readme';
const I = (n) => Math.round(n).toLocaleString('pt-BR');
const dec = (n, c = 2) => n.toLocaleString('pt-BR', { minimumFractionDigits: c, maximumFractionDigits: c });
const curto = (n) => (n >= 1e9 ? `${(n / 1e9).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} bi` : n >= 1e6 ? `${(n / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: n < 1e7 ? 1 : 0 })} mi` : n >= 1e4 ? `${(n / 1e3).toLocaleString('pt-BR', { maximumFractionDigits: n < 1e5 ? 1 : 0 })} mil` : I(n));
const din = ([gema, v], cls = '') => h(`b.${gema ? 'gema' : 'moeda'}${cls}`, null, `${curto(v)} ${gema ? 'gemas' : 'coins'}`);
const data = (t) => new Date(t).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).replace(',', ' às');
const plural = (n, um, mais) => `${I(n)} ${n === 1 ? um : mais}`;
const limpa = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const tipoChip = (t, cls = '') => h(`span.tipo${cls}`, { style: `background:${TIPOS[t]?.[1] ?? '#777'}` }, TIPOS[t]?.[0] ?? t);
const ico = (pos, cls = '') => (pos >= 1 && pos <= 5 ? h(`span.icol.i${Math.min(pos, 4)}${cls}`, { 'aria-hidden': 'true' }) : null);

// ---- Os dados, com as posições de cada um ----
let D = null; let L = []; let CERTO = null; const porTipo = new Map(); const porEspecie = new Map(); const porDono = new Map();
function preparar(d) {
  D = d; CERTO = d.certo; const junta = (m, k, x) => { const l = m.get(k); if (l) l.push(x); else m.set(k, [x]); };
  L = d.linhas.map((x, i) => { const [nome, tipos] = d.nomes[x.e]; const y = { ...x, i: i + 1, ivs: x.i ?? null, nome, tipos }; for (const t of tipos) junta(porTipo, t, y); junta(porEspecie, x.e, y); if (x.d) junta(porDono, limpa(x.d), y); return y; });
  const marca = (l, qual, limite, certo) => l.forEach((x, i) => { (x.lug ??= []).push({ ...qual, pos: i < limite ? i + 1 : null, limite, certa: i < certo }); });
  marca(L, { curto: 'geral', onde: 'Geral', ir: '#geral' }, LIMITE.g, CERTO.g);
  for (const [t, l] of porTipo) marca(l, { curto: TIPOS[t][0], onde: `Tipo ${TIPOS[t][0]}`, tipo: t, ir: `#tipo/${t}` }, LIMITE.t, CERTO.t[t] ?? 0);
  for (const [e, l] of porEspecie) marca(l, { curto: 'da espécie', onde: l[0].nome, especie: e, ir: `#pokemon/${e}` }, LIMITE.e, CERTO.e[e] ?? 0);
}
const tops = (x) => x.lug.filter((l) => l.certa && l.pos <= 5).sort((a, b) => a.pos - b.pos);
const frase = (l) => `${l.pos}º ${l.curto === 'geral' ? 'no geral' : l.especie ? 'da espécie' : `do tipo ${l.curto}`}`;
function selo(x) { const l = tops(x)[0]; return l ? h(`span.top5.t${Math.min(l.pos, 4)}`, { title: tops(x).map(frase).join(', ') }, ico(l.pos), h('span', null, l.pos > 3 ? 'Top 5 ' : `${l.pos}º `, l.curto)) : null; }
const posTexto = (l) => (l.pos === null ? `+${l.limite}` : `${I(l.pos)}º${l.certa ? '' : '?'}`);

// ---- Cartas ----
const figura = (x) => h('span.boneco.gr', { 'aria-hidden': 'true' }, h('span.sembo', { style: `background:linear-gradient(135deg, ${TIPOS[x.tipos[0]][1]} 50%, ${TIPOS[x.tipos[1] ?? x.tipos[0]][1]} 50%)` }, x.nome.replace(/^(Mega|Gigantamax|Alolan|Galarian|Hisuian) /, '').slice(0, 2)));
function carta(x) {
  return h('.carta', { class: `${x.p ? `p${x.p}` : ''} ${x.s ? 'shiny' : ''} ${x.g > 100 ? 'lenda' : ''}` }, h('span.topo', null, h('span.lado', null, h(`b.nt${x.g > 99 ? '.tres' : ''}`, null, String(x.g)), h('small.ger', null, x.g > 100 ? 'LENDA' : 'GERAL'), x.p ? h('span.pot', null, `P${x.p}`) : null, x.s ? h('span.brilho', { title: 'Shiny' }) : null), figura(x)),
    h('span.nomec', null, x.nome), h('span.tipos', null, x.tipos.map((t) => tipoChip(t, '.mini'))),
    x.ivs ? h('span.ivsc', null, x.ivs.map((v, i) => h('span', { class: v >= 27 ? 'bom' : v <= 8 ? 'ruim' : '', title: `IV de ${IVS_LONGO[i]}: ${v} de 32` }, h('b', null, String(v)), IVS[i]))) : h('span.semiv', null, 'IVs não mostrados'),
    h('span.pe', null, h('span', null, `Nv ${I(x.n)}`), x.q ? h('span', { title: 'Qualidade' }, `Q ${dec(x.q)}`) : null));
}
// l: o lugar que esta lista mostra
function lugar(x, l, cls = '') {
  return h(`button.lugar${cls}`, { type: 'button', 'aria-label': `${posTexto(l)}, ${x.nome} de ${x.d ?? 'dono não mostrado'}. Ver detalhes`, onclick: () => abrir(x) }, carta(x),
    h('span.base', null, h('span.pos', { class: l.certa ? '' : 'talvez', title: l.certa ? null : 'Falta ler parte da lista: pode mudar' }, l.certa && l.pos <= 3 ? ico(l.pos) : null, posTexto(l)), h('span.dono', { title: x.d ?? '' }, x.d ?? 'dono não mostrado'),
      h('b.med', { title: 'Poder no jogo' }, h('span.espada', { 'aria-hidden': 'true' }, '⚔'), ` ${I(x.w)}`), h('span.topd', null, selo(x)), h('span.dadosr', null, `nota do jogo ${x.o ? dec(x.o) : '–'}`),
      h('span.valer', null, h('small', null, 'vale '), x.v ? [din(x.v), x.v[4] ? h('small.incerto', { title: 'Poucas vendas parecidas para comparar' }, ' incerto') : null] : h('small', null, 'sem base')),
      x.a ? h('span.venda', null, din(x.a), h('small', null, 'no RMT')) : h('span.venda.fora', null, h('small', null, 'fora do RMT'))));
}
function listaDe(l, qual, certo, limite) {
  let mostrar = 33; const caixa = h('div'); const lug = (x) => x.lug.find((y) => (qual.tipo ? y.tipo === qual.tipo : qual.especie ? y.especie === qual.especie : y.curto === 'geral')); const todos = l.slice(0, limite);
  const pintar = () => { const v = todos.slice(0, mostrar); const comPodio = v.length >= 3 && certo >= 3;
    caixa.replaceChildren(...[comPodio ? h('.podio', null, v.slice(0, 3).map((x, i) => lugar(x, lug(x), `.d${i + 1}`))) : null, h('.lugares', null, v.slice(comPodio ? 3 : 0).map((x) => lugar(x, lug(x)))), todos.length > mostrar ? h('.centro', null, h('button', { type: 'button', onclick: () => { mostrar += 30; pintar(); } }, 'Ver mais 30')) : null].filter(Boolean)); };
  pintar(); return caixa;
}
const notaCerteza = (certo, n) => (certo >= n ? null : h('p.notac', null, certo ? certo === 1 ? 'A primeira posição é certa. ' : `As ${certo} primeiras posições são certas. ` : 'Nesta lista ainda falta leitura. ', 'As que têm ? podem mudar na próxima atualização, e só ganham selo depois de conferidas.'));

// ---- A carta aberta ----
let deOnde = null;
function abrir(x) {
  const d = $('#dlg'); deOnde = document.activeElement; const lin = (r, v) => h('.lin', null, h('span.fraco', null, r), h('span', null, v));
  d.replaceChildren(h('.verso', null, carta(x), h('.rkver', null, h('h1', { id: 'tit' }, x.nome, x.s ? ' Shiny' : ''),
    h('.lugs', null, x.lug.map((l) => h('a.lug', { class: l.certa && l.pos <= 5 ? `t${Math.min(l.pos, 4)}` : '', style: l.tipo ? `--cor:${TIPOS[l.tipo][1]}` : null, href: l.ir, onclick: () => d.close() }, h('b', null, l.certa ? ico(l.pos) : null, l.pos === null ? `+${l.limite}º` : `${I(l.pos)}º`), h('span', null, l.onde), h('small', { class: l.certa && l.pos <= 5 ? '' : 'fraco' }, l.certa ? (l.pos <= 5 ? 'Top 5' : 'certa') : 'pode mudar')))),
    lin('Dono', x.d ? h('a', { href: `#treinador/${encodeURIComponent(x.d)}`, onclick: () => d.close() }, x.d) : 'não mostrado'), lin('Nota geral', [h('b', { class: x.g > 100 ? 'lendat' : '' }, String(x.g)), x.g > 100 ? ' de lenda' : ' de 100']), lin('Poder', `⚔ ${I(x.w)}`), lin('Nota do jogo', x.o ? `${dec(x.o)} de 10` : '–'), lin('Nível', I(x.n)), x.p ? lin('Potência', `P${x.p}${x.s ? ', shiny' : ''}`) : null, x.q ? lin('Qualidade', dec(x.q, 3)) : null, x.r ? lin('Refino', `+${x.r}`) : null, x.ivs ? lin('IVs', `soma ${x.ivs.reduce((a, b) => a + b, 0)} de 192`) : null,
    lin('Vale perto de', x.v ? [din(x.v), h('small.fraco.bl', null, `de ${curto(x.v[2])} a ${curto(x.v[3])}${x.v[4] ? '. Incerto: quase não há vendas parecidas' : ''}`)] : 'sem vendas parecidas para comparar'),
    lin('No RMT', x.a ? [din(x.a), h('small.fraco.bl', null, `anúncio visto em ${data(x.a[2])}`)] : 'não estava à venda'),
    h('.linha', null, x.d ? h('button.forte', { type: 'button', onclick: () => { d.close(); location.hash = `treinador/${encodeURIComponent(x.d)}`; } }, 'Ver o treinador') : null, h('button', { type: 'button', onclick: () => d.close() }, 'Fechar')))));
  d.setAttribute('aria-labelledby', 'tit'); d.showModal(); d.scrollTop = 0;
}

// ---- Páginas ----
const leitura = () => h('p.fraco.lida', null, `Dados lidos do jogo em ${data(D.em)}.`);
function inicio() {
  const n = L.length; const campeoes = Object.keys(TIPOS).filter((t) => porTipo.get(t)?.length && CERTO.t[t] >= 1).map((t) => [t, porTipo.get(t)[0]]);
  const passo = (icone, t, ...p) => h('.cartao.como', null, h('.icone', { 'aria-hidden': 'true' }, icone), h('h3', null, t), h('p', null, p));
  return [h('section.capa', null, h('h1', null, 'Quem tem os Pokémon mais fortes do PokeIdle?'), h('p', null, `São ${I(n)} Pokémon e ${I(porDono.size)} treinadores no ranking, com o dono, a nota de 0 a 100 e quanto cada um vale.`),
    h('.linha', null, h('a.botao.forte', { href: '#geral' }, 'Ver o ranking'), h('a.botao', { href: '#treinadores' }, 'Achar um treinador')), h('p.autor', null, 'Criado por ', h('b', null, 'Mreis21'), ' com o MRdeck Idle IO'), h('p.contador')),
  h('section', null, h('h2', null, 'Os três mais fortes do servidor'), h('.podio', null, L.slice(0, 3).map((x, i) => lugar(x, x.lug[0], `.d${i + 1}`))), h('.centro', null, h('a.botao', { href: '#geral' }, 'Ver a lista completa')), leitura()),
  h('section', null, h('h2', null, 'Como ler as cartas'), h('.comos', null,
    passo('⚔', 'Poder', 'É a conta do jogo: nível × 10 × a força de nascimento. Quem tem mais poder fica na frente.'),
    passo('99', 'Nota geral', 'É o número grande da carta, de 0 a 100, feito do poder. O 10º mais forte do servidor vale 100.'),
    passo(h('span.lendat', null, '103'), 'Carta de lenda', 'Quem passa de 100 ganha a carta dourada. São os poucos que estão bem acima de todo o resto do servidor.'),
    passo('7,4', 'Nota do jogo', 'Vai de 0 a 10 e olha só o nascimento: IVs, qualidade, potência e shiny. Não muda com o nível.'),
    passo(h('span.gema', null, '$'), 'Vale', 'É a estimativa do precificador do MRdeck, feita com vendas que já aconteceram. "Incerto" quer dizer que há poucas parecidas.'),
    passo('RMT', 'No RMT', 'É o preço que o dono pediu no jogo, na hora da leitura. Pode já ter sido vendido.')),
  h('.selos', null, [[1, '1º lugar', 'Coroa'], [2, '2º lugar', 'Medalha de prata'], [3, '3º lugar', 'Medalha de bronze'], [4, '4º e 5º', 'Selo Top 5']].map(([i, a, b]) => h('.seloe', null, ico(i), h('b', null, a), h('small.fraco', null, b)))),
  h('p.fraco', null, 'Os selos valem no geral, em cada tipo e em cada Pokémon. Um ', h('b', null, '?'), ' depois da posição quer dizer que falta conferir parte da lista.')),
  h('section', null, h('h2', null, 'O número 1 de cada tipo'), h('.reis', null, campeoes.map(([t, x]) => h('a.rei', { href: `#tipo/${t}`, style: `--cor:${TIPOS[t][1]}` }, ico(1), h('span', null, h('small', null, TIPOS[t][0]), h('b', null, x.nome), h('small.fraco', null, `${x.d ?? 'dono não mostrado'}, ⚔ ${I(x.w)}`)))))),
  apoio(), h('section.cartao.mrd', null, h('h2', null, 'O programa por trás do ranking'), h('p', null, 'O MRdeck Idle IO é um programa gratuito para Windows, com precificador, melhores posições no PvP e este ranking ao vivo.'), h('a.botao', { href: BAIXAR, rel: 'noopener' }, 'Conhecer o MRdeck'))];
}
const apoio = () => h('section.cartao.apoio', { id: 'apoio' }, h('img', { src: 'pix.png', alt: 'QR code do Pix de Mreis21', width: 168, height: 168 }), h('div', null, h('h2', null, 'Ajude o dev'), h('p', null, 'O site e o programa são gratuitos. Se eles te ajudam, me pague um energético com qualquer valor por Pix.'), h('p.chavepix', null, h('span.fraco', null, 'Chave: '), h('b', null, PIX)), h('button.forte', { type: 'button', onclick: () => copiar(PIX, 'Chave Pix copiada. Obrigado!') }, 'Copiar a chave Pix')));
const titulo = (t, s) => [h('h1', null, t), h('p.fraco', null, s)];
function geral() { return [...titulo('Ranking geral', 'Todos os Pokémon, do maior poder para o menor. Clique numa carta para ver os detalhes.'), leitura(), notaCerteza(CERTO.g, Math.min(L.length, 30)), listaDe(L, {}, CERTO.g, LIMITE.g)]; }
function porTipoPag(t) {
  const tipo = TIPOS[t] ? t : 'FIRE'; const l = porTipo.get(tipo) ?? [];
  return [...titulo(`Os mais fortes do tipo ${TIPOS[tipo][0]}`, 'Escolha um tipo.'), h('nav.tiposf', { 'aria-label': 'Tipos' }, Object.entries(TIPOS).map(([k, [n, c]]) => h('a.tipof', { href: `#tipo/${k}`, style: `--cor:${c}`, 'aria-current': k === tipo ? 'page' : null }, n))), leitura(), l.length ? [notaCerteza(CERTO.t[tipo] ?? 0, Math.min(l.length, 5)), listaDe(l, { tipo }, CERTO.t[tipo] ?? 0, LIMITE.t)] : h('.vazio', null, 'Nenhum Pokémon deste tipo na última leitura.')];
}
function busca(rotulo, valor, sugestoes, fn) {
  const id = 'sugestoes'; const campo = h('input', { type: 'search', list: id, placeholder: rotulo, 'aria-label': rotulo, value: valor, autocomplete: 'off', oninput: (e) => { if (sugestoes.includes(e.target.value)) fn(e.target.value); } });
  return h('form.linha.busca', { onsubmit: (e) => { e.preventDefault(); fn(campo.value); } }, campo, h('button.forte', null, 'Procurar'), h('datalist', { id }, sugestoes.map((s) => h('option', { value: s }))));
}
function porPokemon(e) {
  const l = porEspecie.get(Number(e)); const todas = [...porEspecie.values()].sort((a, b) => b[0].w - a[0].w); const nomes = todas.map((x) => x[0].nome).sort((a, b) => a.localeCompare(b));
  const achar = (q) => { const n = limpa(q); if (!n) return; const y = todas.find((x) => limpa(x[0].nome) === n) ?? todas.find((x) => limpa(x[0].nome).includes(n)); if (y) location.hash = `pokemon/${y[0].e}`; else avisar(`Nenhum ${q} no ranking por enquanto.`); };
  const barra = h('.cartao.barraf', null, busca('Nome do Pokémon, ex.: Mega Charizard Y', l ? l[0].nome : '', nomes, achar), l ? h('a.volta', { href: '#pokemon' }, 'Ver todos os Pokémon') : null);
  if (l) return [...titulo(`Os ${l[0].nome} mais fortes`, `${plural(l.length, 'no ranking', 'no ranking')}, do maior poder para o menor.`), barra, leitura(), notaCerteza(CERTO.e[l[0].e] ?? 0, Math.min(l.length, 5)), listaDe(l, { especie: l[0].e }, CERTO.e[l[0].e] ?? 0, LIMITE.e)];
  return [...titulo('Ranking por Pokémon', 'O mais forte de cada um. Clique para ver os outros.'), barra, h('.especies', null, todas.map((y) => { const x = y[0]; const certo = (CERTO.e[x.e] ?? 0) >= 1; return h('a.esp', { href: `#pokemon/${x.e}` }, figura(x), h('span', null, h('b', null, x.nome), h('small', null, certo ? ico(1) : null, x.d ?? 'dono não mostrado'), h('small.fraco', null, `nota ${x.g}, ⚔ ${I(x.w)}, ${plural(y.length, 'no ranking', 'no ranking')}`))); }))];
}
let PLACAR = null;
function placar() {
  return (PLACAR ??= [...porDono.values()].map((l) => { const t = l.flatMap((x) => tops(x).map((y) => ({ ...y, x }))); return { nick: l[0].d, l, t, m: [1, 2, 3].map((p) => t.filter((y) => y.pos === p).length), top5: t.length, forte: l[0] }; }).sort((a, b) => b.m[0] - a.m[0] || b.top5 - a.top5 || b.forte.w - a.forte.w));
}
function treinadores() {
  const p = placar(); const v = p.filter((x) => x.top5).slice(0, 50); const achar = (q) => { const n = limpa(q); if (!n) return; if (porDono.has(n)) location.hash = `treinador/${encodeURIComponent(porDono.get(n)[0].d)}`; else { const y = p.find((x) => limpa(x.nick).startsWith(n)); if (y) location.hash = `treinador/${encodeURIComponent(y.nick)}`; else avisar(`${q} não tem Pokémon no ranking por enquanto.`); } };
  return [...titulo('Treinadores', 'Quem tem mais coroas e selos Top 5, somando o geral, os tipos e cada Pokémon.'), h('.cartao.barraf', null, busca('Nick do treinador', '', p.map((x) => x.nick), achar)), leitura(),
    h('.rola', null, h('table.placar', null, h('thead', null, h('tr', null, h('th.n', null, 'Lugar'), h('th', null, 'Treinador'), h('th.n', null, ico(1), h('span.so', null, 'Primeiros lugares')), h('th.n', null, ico(2), h('span.so', null, 'Segundos lugares')), h('th.n', null, ico(3), h('span.so', null, 'Terceiros lugares')), h('th.n', null, 'Top 5'), h('th', null, 'Mais forte'))),
      h('tbody', null, v.map((x, i) => h('tr', { class: i < 3 ? `top${i + 1}` : '' }, h('td.n', null, h('b', null, `${i + 1}º`)), h('td', null, h('a', { href: `#treinador/${encodeURIComponent(x.nick)}` }, x.nick)), x.m.map((n) => h('td.n', null, n || '–')), h('td.n', null, h('b', null, x.top5)), h('td', null, h('span.germ', { class: x.forte.g > 100 ? 'lendat' : '' }, String(x.forte.g)), ' ', x.forte.nome, h('small.fraco', null, ` ⚔ ${I(x.forte.w)}`)))))))];
}
function treinador(nick) {
  const l = porDono.get(limpa(nick)); const volta = h('a.volta', { href: '#treinadores' }, 'Todos os treinadores');
  if (!l) return [...titulo(nick || 'Treinador', 'Ainda não apareceu no ranking.'), volta];
  const t = l.flatMap((x) => tops(x).map((y) => ({ ...y, x }))); const melhor = (f) => l.flatMap((x) => x.lug.filter((y) => y.certa && f(y)).map((y) => ({ ...y, x }))).sort((a, b) => a.pos - b.pos)[0];
  const lug = placar().findIndex((x) => x.nick === l[0].d) + 1;
  const bloco = (r, y) => h('.cartao.num.posn', { class: y?.pos <= 5 ? `t${Math.min(y.pos, 4)}` : '' }, h('span.fraco', null, r), h('b', null, y ? [ico(y.pos), `${I(y.pos)}º`] : '–'), h('small.fraco', null, y ? `${y.x.nome}${y.tipo ? `, tipo ${y.curto}` : ''}` : 'sem posição certa ainda'));
  return [volta, h('.linha.entre', null, h('h1', null, l[0].d), h('button', { type: 'button', onclick: () => copiar(`${location.origin}${location.pathname}#treinador/${encodeURIComponent(l[0].d)}`, 'Link copiado') }, 'Copiar o link desta página')), h('p.fraco', null, `${plural(l.length, 'Pokémon no ranking', 'Pokémon no ranking')}${t.length ? `, ${plural(t.length, 'selo Top 5', 'selos Top 5')} e ${lug}º lugar entre os treinadores` : ''}.`),
    h('.nums', null, bloco('Melhor no geral', melhor((y) => y.curto === 'geral')), bloco('Melhor por tipo', melhor((y) => y.tipo)), bloco('Melhor por Pokémon', melhor((y) => y.especie))),
    t.length ? h('.meus5', null, t.sort((a, b) => a.pos - b.pos).slice(0, 24).map((y) => h('a.top5', { class: `t${Math.min(y.pos, 4)}`, href: y.ir }, ico(y.pos), h('span', null, `${y.x.nome}: ${frase(y)}`)))) : null, h('h2', null, 'Os Pokémon dele'), leitura(), h('.lugares', null, l.map((x) => lugar(x, x.lug[0])))];
}

// ---- Visitas: um contador público que só soma um. Não guarda quem você é. ----
const CONTADOR = 'https://abacus.jasoncameron.dev'; const CHAVE = 'mrdeck-idle-io-ranking';
const visto = (s, k) => { try { if (s.getItem(k)) return true; s.setItem(k, '1'); return false; } catch { return true; } };
async function contar(chave, soma) { try { const r = await fetch(`${CONTADOR}/${soma ? 'hit' : 'get'}/${CHAVE}/${chave}`); if (!r.ok) return null; const v = (await r.json()).value; return Number.isFinite(v) ? v : null; } catch { return null; } }
let CONTA = null;
function pintarContador() { for (const c of document.querySelectorAll('.contador')) { c.hidden = !CONTA; if (CONTA) c.replaceChildren(h('b', null, I(CONTA[0])), CONTA[0] === 1 ? ' jogador já passou por aqui' : ' jogadores já passaram por aqui', h('small.fraco', null, `${plural(CONTA[1], 'visita', 'visitas')} no total`)); } }
async function visitas() {
  const real = location.hostname.endsWith('github.io'); const [pessoas, vezes] = await Promise.all([contar('pessoas', real && !visto(localStorage, 'mrdeck-pessoa')), contar('visitas', real && !visto(sessionStorage, 'mrdeck-visita'))]);
  if (pessoas !== null) CONTA = [pessoas, Math.max(vezes ?? 0, pessoas)]; pintarContador();
}

// ---- O resto ----
function avisar(t) { const a = $('#aviso'); a.textContent = t; a.classList.add('on'); clearTimeout(avisar.t); avisar.t = setTimeout(() => a.classList.remove('on'), 3500); }
async function copiar(t, ok) { try { await navigator.clipboard.writeText(t); avisar(ok); } catch { avisar(`Copie: ${t}`); } }
const ABAS = [['inicio', 'Início'], ['geral', 'Geral'], ['tipo', 'Por tipo'], ['pokemon', 'Por Pokémon'], ['treinadores', 'Treinadores']];
const PAGINAS = { inicio, geral, tipo: porTipoPag, pokemon: porPokemon, treinadores, treinador, apoio: inicio };
let primeira = true;
function desenhar() {
  const [p, ...resto] = location.hash.slice(1).split('/'); const pag = PAGINAS[p] ? p : 'inicio'; let arg = resto.join('/'); try { arg = decodeURIComponent(arg); } catch { /* endereço quebrado: mostra o que der */ }
  $('#dlg').close(); $('#abas').replaceChildren(...ABAS.map(([k, n]) => h('a', { href: `#${k}`, 'aria-current': k === pag || (k === 'treinadores' && pag === 'treinador') || (k === 'inicio' && pag === 'apoio') ? 'page' : null }, n)), h('a.pixa', { href: '#apoio' }, 'Ajude o dev'));
  const c = $('#conteudo'); c.className = `larg pag-${pag}`; c.replaceChildren(...[PAGINAS[pag](arg)].flat(9).filter(Boolean));
  pintarContador();
  document.title = `${pag === 'inicio' || pag === 'apoio' ? 'Ranking do PokeIdle' : c.querySelector('h1')?.textContent} | Mreis21`;
  if (pag === 'apoio') $('#apoio').scrollIntoView({ block: 'center' }); else if (!primeira) scrollTo(0, 0);
  if (!primeira && pag !== 'apoio') c.focus({ preventScroll: true }); primeira = false;
}
$('#pe .larg').append(h('p.contador'), h('p', null, 'Criado por ', h('b', null, 'Mreis21'), '. ', h('a', { href: '#apoio' }, 'Ajude o dev'), ' ou ', h('a', { href: BAIXAR, rel: 'noopener' }, 'conheça o MRdeck'), '.'),
  h('p.fraco', null, 'Projeto de fã, não oficial. Sem ligação com o pokeidle.io, a Nintendo ou a The Pokémon Company. Entram os Pokémon que o jogo mostra a todos: os P5, os Shiny, os que estão à venda e os 100 do Pokemon Forte. O contador só soma visitas, sem guardar quem você é.'));
$('.pular').addEventListener('click', (e) => { e.preventDefault(); $('#conteudo').focus(); });
$('#dlg').addEventListener('click', (e) => { if (e.target === $('#dlg')) $('#dlg').close(); }); $('#dlg').addEventListener('close', () => { if (deOnde?.isConnected) deOnde.focus({ preventScroll: true }); });
fetch('dados.json', { cache: 'no-cache' }).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }).then((d) => { preparar(d); addEventListener('hashchange', desenhar); desenhar(); visitas(); })
  .catch((e) => { console.error(e); $('#conteudo').replaceChildren(h('.vazio', null, h('p', null, 'Não deu para carregar o ranking. '), h('button', { type: 'button', onclick: () => location.reload() }, 'Tentar de novo'))); });
