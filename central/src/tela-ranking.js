// ---- Ranking: os mais fortes do jogo em cartas, com o dono; o que se usa no PvP; e os treinadores ----
const RK = { busca: '', nomes: null, familia: false, tipo: '', ordem: 'geral', venda: false, quais: 'todos', mostrar: 30 };
const ME = { faixa: 'todas', ordem: 'uso', tipo: '', mostrar: 40 };
const MT = { paginas: 1, busca: '', nick: null };
// Cada leitura guarda o pedido e a resposta; a tela mostra a resposta antiga enquanto a nova não chega
const LEI = {};
function ler(qual, nome, dados, versao = '') {
  const pedido = JSON.stringify(dados); const k = `${pedido}|${versao}`; const g = (LEI[qual] ??= {});
  if (g.k !== k && g.indo !== k) {
    g.indo = k;
    mandar(nome, dados).then((r) => { if (g.indo !== k) return; Object.assign(g, { k, pedido, r: r?.r ?? null, erro: r?.erro ?? null, em: Date.now(), indo: null }); desenhar(); });
  }
  return g.pedido === pedido ? { r: g.r, erro: g.erro } : { r: null, erro: null, esperando: true };
}
const outraVez = (qual) => { delete LEI[qual]; };
// De quando é a leitura do tracker, e o botão que lê de novo (nada é lido sozinho)
const fonteTracker = (qual, nome, dados) => h('.linha.entre.fonterk', null, h('span.fraco', null, `Lido do tracker ${quando(LEI[qual]?.em ?? Date.now())}.`), botao('Atualizar', async () => { await mandar(nome, { ...dados, novo: true }); outraVez(qual); desenhar(true); }));
const deNovo = (qual) => h('button.liso', { onclick: () => { outraVez(qual); desenhar(true); } }, 'Tentar de novo');
const girando = (t) => h('.esperando', null, h('span.gira', { 'aria-hidden': 'true' }), t);
const tiposBotoes = (atual, fn) => h('.tiposf', { role: 'group', 'aria-label': 'Tipo' }, h('button.tipof', { 'aria-pressed': String(!atual), onclick: () => { fn(''); desenhar(true); } }, 'Todos os tipos'), Object.entries(TIPOS_PT).map(([t, n]) => h('button.tipof', { style: `--cor:${CORES_TIPO[t]}`, 'aria-pressed': String(atual === t), onclick: () => { fn(atual === t ? '' : t); desenhar(true); } }, n)));
function telaRanking() {
  if (!E.rank) return h('.vazio', null, 'Abrindo…');
  return h('.larg.ranking', null, ({ fortes: abaFortes, meta: abaMeta, mestres: abaMestres })[sub]());
}

// ---- Mais fortes ----
const rkMuda = (o) => { Object.assign(RK, { mostrar: 30 }, o); document.activeElement?.blur?.(); desenhar(true); };
const valorCurto = (p) => (p.melhor === 'orb' ? `${curto(p.orb.justo)} gemas` : `${curto(p.gold.justo)} coins`);
const cartasRk = new Map(); const pedidasRk = new Map(); // chave|nível → carta
const chaveRk = (l) => `${l.k}|${l.nivel}|${l.especie}`;
async function pedirCartasRk(ls) {
  const faltam = ls.filter((l) => l.temIvs && !cartasRk.has(chaveRk(l)) && Date.now() - (pedidasRk.get(chaveRk(l)) ?? 0) > 30e3);
  for (const l of faltam) pedidasRk.set(chaveRk(l), Date.now());
  for (let i = 0; i < faltam.length; i += 10) { const lote = faltam.slice(i, i + 10); const r = await mandar('rankingCartas', { ks: lote.map((l) => l.k) }); for (const l of lote) if (r?.r?.[l.k]) cartasRk.set(chaveRk(l), r.r[l.k]); if (pagina === 'ranking') desenhar(); }
}
const lugarNaLista = (l) => (RK.ordem !== 'nota' && l.pos <= 3 ? l.pos : 0);
const cartaSimples = (l) => h('.carta.especie', { class: `${l.shiny ? 'shiny' : ''} ${classeGeral(l.posicoes?.ger)}` }, h('span.topo', null, h('span.lado', null, l.posicoes?.ger ? notaGrande(l.posicoes.ger, l.posicoes.ger) : null, l.potencia ? h('span.pot', null, `P${l.potencia}`) : null), comEnfeite(boneco(l.especie, l.shiny, '.gr'), enfeite(l.especie, lugarNaLista(l)))), h('span.nomec', null, l.nome), h('span.tipos', null, l.tipos.map((t) => tipoChip(t, '.mini'))), h('span.pe', null, `Nv ${I(l.nivel)}`), h('span.pas', null, l.temIvs ? 'avaliando…' : 'IVs não mostrados'));
function lugar(l, cls = '') {
  const c = cartasRk.get(chaveRk(l)); const vende = l.anuncio && Date.now() - l.em < 20 * 60e3; const poder = l.poder === null ? '–' : I(l.poder); const nota = l.nota === null ? '–' : n2n(l.nota);
  return h(`button.lugar${cls}`, { class: `${l.meu ? 'seu' : ''} ${vende ? 'avenda' : ''}`, 'aria-label': `${l.pos}º, ${l.nome} de ${l.dono ?? 'dono não mostrado'}`, onclick: () => abrirDoRanking(l.k) }, c ? carta(c, { abre: false, ger: l.posicoes?.ger ?? null, lugar: lugarNaLista(l) }) : cartaSimples(l),
    h('span.base', null, h('span.pos', null, RK.ordem !== 'nota' && !RK.venda && RK.quais === 'todos' ? icoLugar(l.pos <= 3 ? l.pos : 0) : null, `${l.pos}º`), h('span.quemr', null, h('span.dono', { title: l.dono ?? '' }, l.dono ?? 'dono não mostrado'), l.meu ? h('span.selo.bom', null, 'seu') : null),
      RK.ordem !== 'nota' ? h('b.med', { title: 'Poder no jogo' }, h('span.espada', { 'aria-hidden': 'true' }, '⚔'), ` ${poder}`) : h('b.med', null, `nota do jogo ${nota}`),
      h('span.topd', null, seloTop(l.posicoes)),
      h('span.dadosr', null, RK.ordem !== 'nota' ? `nota do jogo ${nota}` : `⚔ ${poder}`),
      h('span.valer', null, h('small', null, 'vale '), l.preco?.melhor ? h('b', { class: l.preco.melhor === 'orb' ? 'gema' : 'moeda', title: CONF[l.preco[l.preco.melhor].confianca]?.[1] ?? '' }, valorCurto(l.preco)) : h('small', null, '?'), l.preco?.melhor && l.preco[l.preco.melhor].confianca === 'baixa' ? h('small.incerto', { title: 'Há poucas vendas parecidas para comparar' }, ' incerto') : null),
      vende ? h('span.venda', null, din(l.anuncio.preco, l.anuncio.moeda), h('small', { class: l.v === 'sim' ? 'bom' : '' }, l.v === 'sim' ? 'no RMT, abaixo do preço' : 'no RMT')) : h('span.venda.fora', null, h('small', null, 'fora do RMT'))));
}
function fonteDoRanking(r) {
  const t = r.totais; const l = [t.p5 ? `${I(t.p5)} P5` : null, t.shiny ? `${I(t.shiny)} Shiny` : null, t.rmt ? `${I(t.rmt)} à venda` : null].filter(Boolean);
  return r.erro ? h('.aviso.ruim', null, r.erro, ' ', h('button.liso', { onclick: () => atualizarRk() }, 'Tentar de novo'))
    : h('.linha.entre.fonterk', null, h('span.fraco', null, !r.pronta ? [h('span.gira', { 'aria-hidden': 'true' }), ' Consultando o jogo, uma página por vez…'] : `Lido do jogo ${quando(r.em)}${l.length ? `: ${juntar(l)}${RK.tipo || RK.nomes ? ' com esse filtro' : ' no servidor'}` : ''}.`), r.pronta ? h('button', { onclick: () => atualizarRk() }, 'Atualizar') : null);
}
const pedidoRk = (novo = false) => ({ nomes: RK.nomes, tipo: RK.tipo, ordem: RK.ordem, venda: RK.venda, quais: RK.quais, mostrar: RK.mostrar, ...(novo ? { novo: true } : {}) });
async function atualizarRk() { await mandar('ranking', pedidoRk(true)); outraVez('rk'); desenhar(true); }
const nomesDaFamilia = async (id) => (await mandar('familia', { id }))?.r ?? null;
async function buscarRk(texto, familia = RK.familia) {
  const q = String(texto ?? '').trim(); RK.busca = q; RK.familia = familia;
  const esp = acharEspecie(q);
  rkMuda({ nomes: !q ? null : familia && esp ? await nomesDaFamilia(esp[0]) ?? [q] : [q] });
}
function abaFortes() {
  const { r, erro, esperando } = ler('rk', 'ranking', pedidoRk(), E.rank.versao);
  if (r) pedirCartasRk(r.linhas);
  const nome = RK.nomes ? juntar(RK.nomes) : null; const quais = RK.quais === 'p5' ? ' P5' : RK.quais === 'shiny' ? ' Shiny' : '';
  const titulo = `${nome ?? 'Todos os Pokémons'}${quais}${RK.tipo ? ` do tipo ${TIPOS_PT[RK.tipo]}` : ''}${RK.venda ? ' à venda' : ''}`;
  const ls = r?.linhas ?? [];
  return [h('h1', null, 'Os melhores Pokémons do jogo'), h('p.fraco', null, 'Todos os P5 e Shiny do servidor e tudo o que está à venda no RMT, com o dono. Clique numa carta para ver quanto vale e como falar com ele.'),
    h('.cartao.barraf', null,
      h('form.linha.busca', { onsubmit: (e) => { e.preventDefault(); buscarRk(RK.busca); } }, h('input', { type: 'search', list: 'especies', placeholder: 'Procurar um Pokémon, ex.: Charizard', 'aria-label': 'Procurar um Pokémon', value: RK.busca, oninput: (e) => { RK.busca = e.target.value; if (!e.target.value) buscarRk(''); else if (acharEspecie(e.target.value)) buscarRk(e.target.value); } }), h('button.forte', null, 'Procurar'),
        acharEspecie(RK.busca) ? h('label.chave', null, h('input', { type: 'checkbox', checked: RK.familia, onchange: (e) => { const on = e.target.checked; e.target.blur(); buscarRk(RK.busca, on); } }), 'Com as evoluções') : null, RK.nomes ? h('button', { type: 'button', onclick: () => buscarRk('', false) }, 'Ver todos') : null),
      h('.linha', null, grupo([['geral', 'Melhor nota geral'], ['forte', 'Mais poder no jogo'], ['nota', 'Melhores de nascença']], RK.ordem, (k) => { rkMuda({ ordem: k }); }), grupo([['todos', 'Todos'], ['p5', 'P5'], ['shiny', 'Shiny']], RK.quais, (k) => { rkMuda({ quais: k }); }), grupo([['t', 'Com e sem anúncio'], ['v', 'Só à venda']], RK.venda ? 'v' : 't', (k) => { rkMuda({ venda: k === 'v' }); })),
      tiposBotoes(RK.tipo, (t) => rkMuda({ tipo: t }))),
    h('h2', null, titulo, h('span.fraco.como', null, { geral: ' da maior nota geral para a menor', forte: ' do maior poder para o menor', nota: ' da maior nota do jogo para a menor' }[RK.ordem])),
    erro ? h('.aviso.ruim', null, erro) : !r || esperando ? girando('Montando o ranking…') : [fonteDoRanking(r),
      !ls.length ? (r.pronta ? h('.vazio', null, RK.venda ? 'Nenhum à venda com esse filtro agora.' : 'Nenhum encontrado com esse filtro.') : null)
        : [ls.length >= 3 && !RK.venda ? [h('.podio', null, ls.slice(0, 3).map((l, i) => lugar(l, `.d${i + 1}`))), h('.lugares', null, ls.slice(3).map((l) => lugar(l)))] : h('.lugares', null, ls.map((l) => lugar(l))),
          r.mais ? h('.linha.centro', null, h('button', { disabled: !r.pronta, onclick: () => { RK.mostrar += 30; desenhar(true); } }, r.pronta ? 'Ver mais 30' : 'Consultando…')) : null]],
    h('details.cartao.explica', null, h('summary', null, 'Como esse ranking é feito'), h('p', null, h('b', null, 'Poder'), ' é nível × 10 × a força de nascimento, a conta do próprio jogo. ', h('b', null, 'Nota do jogo'), ' olha só o nascimento: IVs, qualidade, potência e shiny. O número grande da carta é a ', h('b', null, 'nota geral'), ', a mesma do site: soma os pontos do nível, de ser shiny (30), da potência (P5 vale 24), da qualidade e dos IVs no lugar (até 15 cada) e da espécie. Acima de 100 é Lenda, de 110 em diante é Mítico, e não tem teto.'),
      h('p', null, 'O jogo tem listas públicas com todos os P5 e todos os Shiny. Um P1 a P4 comum só aparece quando está entre os 50 mais fortes ou quando o dono anuncia no RMT. Os outros o jogo não mostra a ninguém, então não entram aqui.')),
    listaDeEspecies(), quadroDoSite()];
}
// O site público com este ranking. Só quem cuida dele vê o preparo dos dados.
const SITE = 'mreis21.github.io/mrdeck-idle-io';
const abrirSite = (qual) => app.postMessage({ programa: 'site', pagina: qual });
function quadroDoSite() {
  const s = E.rank.site; const l = s.leitura; const abrir = h('button', { onclick: () => abrirSite('ver') }, 'Abrir o site');
  if (!s.dono) return h('.cartao.dosite', null, h('.linha.entre', null, h('span', null, h('b', null, 'Este ranking também está na internet. '), h('span.fraco', null, SITE)), abrir));
  const lendo = l ? [h('p', null, h('span.gira', { 'aria-hidden': 'true' }), ` Lendo ${TIPOS_PT[l.o] ? `o tipo ${TIPOS_PT[l.o]}` : l.o === 'geral' ? 'o ranking geral' : l.o === 'rmt' ? 'os anúncios do RMT' : l.o}${l.o === 'rmt' ? (l.rmt ? `: ${I(l.rmt[0])} de ${I(l.rmt[1])}` : ', devagar para não pesar no servidor') : `: ${l.feito} de ${l.total}`}. Pode usar o programa normalmente.`), h('.trilhop', null, (() => { const i = h('i'); i.style.width = `${Math.round(((l.feito + (l.o === 'rmt' && l.rmt ? l.rmt[0] / (l.rmt[1] || 1) : 0)) / l.total) * 100)}%`; return i; })()), l.aviso ? h('p.ruim', null, `${l.aviso} Tento de novo em instantes.`) : null, h('.linha', null, botao('Parar', () => mandar('siteParar', {})))] : null;
  const lido = s.em ? `Ranking lido ${quando(s.em)}, RMT ${quando(s.rmt)}.` : s.rmt ? `RMT lido ${quando(s.rmt)}.` : 'Ainda não li nada para o site.';
  const topo = h('.linha.entre', null, h('h2', { style: 'margin:0' }, 'Seu site do ranking'), abrir);
  if (s.ligado) return h('.cartao.dosite', null, topo, h('p', null, h('b.bom', null, 'O envio está ligado. '), 'Com uma conta aberta no jogo, o RMT e o ranking vão para o site de 30 em 30 minutos. ', s.enviado ? `Último envio ${quando(s.enviado)}.` : ''), s.todos ? h('p', null, s.todos.completo ? `Todos os Shiny e P5 do servidor já foram lidos: ${I(s.todos.lidos)}.` : `Shiny e P5 do servidor: ${I(Math.min(s.todos.lidos, s.todos.total))} de ${I(s.todos.total)} já lidos. O resto chega aos poucos, para não pesar no jogo.`) : null, s.pvp ? h('p', null, s.pvp.jogadores ? `Ranqueado: times de ${I(s.pvp.jogadores)} treinadores lidos no tracker, com ${I(s.pvp.partidas)} partidas. ` : 'Ranqueado: a leitura do tracker começa sozinha e vai uma página a cada minuto e meio. ', s.pvp.feitas < s.pvp.total ? `Guia de comps de hoje: ${s.pvp.feitas} de ${s.pvp.total} partes prontas, feitas aos poucos.` : `Guia de comps de hoje pronto, ${quando(s.pvp.guia)}.`, s.pvp.hoje ? ` ${I(s.pvp.hoje)} lutas simuladas hoje.` : '') : null, lendo ?? h('p.fraco', null, s.indo ? [h('span.gira', { 'aria-hidden': 'true' }), ' Enviando para o site…'] : lido), s.erro ? h('p.ruim', null, s.erro) : null,
    h('.linha', null, l || s.indo ? null : botao('Enviar agora', () => mandar('siteAgora', {})), h('button.liso', { onclick: () => abrirSite('ligar') }, 'Trocar a chave ou desligar')));
  return h('.cartao.dosite', null, topo, h('.ligars', null, h('p', null, h('b', null, 'Atualizar sozinho. '), 'Cole uma vez a chave do seu GitHub e o MRdeck manda os preços do RMT para o site de 30 em 30 minutos.'), h('button.forte', { onclick: () => abrirSite('ligar') }, 'Ligar o envio')),
    lendo ?? h('details', null, h('summary', null, 'Ou enviar à mão'), h('ol.passosite', null,
      h('li', null, h('span', null, h('b', null, 'Ler do jogo. '), lido, h('small.fraco', null, 'Tudo leva uns 40 minutos, bem devagar para não pesar no jogo. Só o RMT leva uns 2.')), h('span.linha', null, botao('Só o RMT', () => mandar('siteLer', { soRmt: true })), botao('Ler tudo', () => mandar('siteLer', {})))),
      h('li', null, h('span', null, h('b', null, 'Baixar o arquivo. '), 'O dados.json vai para a pasta Downloads.'), botao('Baixar dados.json', baixarDados)),
      h('li', null, h('span', null, h('b', null, 'Enviar para o GitHub. '), 'Arraste o arquivo para a página que abrir e clique em Commit changes.'), h('button', { onclick: () => abrirSite('enviar') }, 'Abrir a página de envio')))), s.erro ? h('p.ruim', null, `A leitura parou: ${s.erro}`) : null);
}
async function baixarDados() {
  const r = await mandar('siteArquivo', {}); if (!r?.r) { recado(r?.erro ?? 'Não deu para montar o arquivo.', 'erro'); return; }
  const a = h('a', { href: URL.createObjectURL(new Blob([r.r], { type: 'application/json' })), download: 'dados.json' }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 30e3); recado('dados.json salvo em Downloads.', 'venda');
}

// A carta aberta: quanto vale, quem é o dono e o que dizer para ele
async function abrirDoRanking(k) {
  const d = $('#dlg'); d.replaceChildren(girando('Avaliando…')); d.oncancel = null; if (!d.open) d.showModal();
  const r = await mandar('rankingVer', { k }); const x = r?.r;
  if (!d.open) return;
  if (!x) { d.close(); recado(r?.erro ?? 'Não deu para abrir.', 'erro'); return; }
  const p = x.preco; const sabe = p?.melhor && p[p.melhor].confianca !== 'baixa'; const c = minhaConta();
  const oque = `${x.nome}${x.shiny ? ' Shiny' : ''}${x.potencia ? ` P${x.potencia}` : ''} (nível ${I(x.nivel)})`;
  const msg = x.anuncio ? `Oi! Vi o seu ${oque} no RMT por ${dinc(x.anuncio.preco, x.anuncio.moeda)}. Aceita conversar sobre o preço?` : `Oi! Vi o seu ${oque} no registro do jogo. Você venderia pelo RMT?${sabe ? ` Pensei em algo perto de ${dinc(p[p.melhor].justo, p.melhor)}.` : ''}`;
  const teste = h('.testerk'); const valek = h('.valek');
  const pintaValor = (q, aviso) => valek.replaceChildren(h('.lin', null, h('span.fraco', null, 'Vale perto de'), h('span', null, q?.melhor ? [precoDos(q)] : h('span.fraco', null, 'sem vendas parecidas para comparar'))), porqueDoPreco(q) ?? '', aviso ? h('p.fraco', null, aviso) : '', x.id ? h('details.dito', null, h('summary', null, 'Sabe por quanto ele foi vendido?'), quantoVendeu(k, (z) => pintaValor(z))) : '');
  pintaValor(p, 'Procurando as vendas dele na Tabela de preços do jogo…');
  const linha = (rot, v) => h('.lin', null, h('span.fraco', null, rot), h('span', null, v));
  d.replaceChildren(h('.verso', null, x.carta ? carta(x.carta, { abre: false, ger: x.posicoes?.ger ?? null, lugar: melhorLugar(x.posicoes)?.pos ?? 0 }) : cartaSimples({ ...x, tipos: [], temIvs: false }), h('.rkver', null, h('h1', null, x.nome, x.shiny ? ' Shiny' : ''), quadroPosicoes(x.posicoes, { k }),
    linha('Dono', x.meu ? h('b.bom', null, 'é seu') : x.dono ? h('b', null, x.dono) : 'não mostrado'), linha('Poder', x.poder === null ? '–' : `⚔ ${I(x.poder)}, nota ${x.nota === null ? '–' : n2n(x.nota)}`), x.carta ? linha('Nota no PvP', `${x.carta.nota} de 100, sem contar o nível`) : null,
    valek,
    linha('Nível', I(x.nivel)), linha('No RMT', x.anuncio ? [din(x.anuncio.preco, x.anuncio.moeda), x.compra ? h('small', { class: x.compra.v[0] === 'sim' ? 'bom' : 'fraco' }, ` ${x.compra.v[1]}`) : null] : 'não está à venda'),
    x.anuncio && !x.meu ? h('p.acharr', null, 'Para achar no jogo: ', caminhoJogo('RMT', 'Comprar'), ' procure ', copiavel(x.nome, x.nome, 'Nome copiado. Cole na busca do RMT'), `, nível ${I(x.nivel)}, por ${dinc(x.anuncio.preco, x.anuncio.moeda)}${x.dono ? `, de ${x.dono}` : ''}.`) : null,
    x.meu ? null : [h('h2', null, 'Falar com o dono'), h('.mensagem', null, msg), h('.linha', null, h('button.forte', { onclick: () => copiar(msg, 'Mensagem copiada') }, 'Copiar a mensagem'), x.dono ? h('button', { onclick: () => copiar(x.dono, 'Nick copiado') }, 'Copiar o nick') : null, x.dono ? h('button', { onclick: () => { d.close(); verTreinador(x.dono); } }, 'Ver o treinador') : null),
      h('p.fraco', null, 'Fechem sempre pelo RMT, com preço de verdade: vender por fora ou combinar preço falso pode dar banimento.')],
    teste, h('.linha', null, x.carta ? botao(`Melhora o time de ${c.nome}?`, async () => { teste.replaceChildren(girando('Testando no seu time…')); const t = await mandar('rankingTestar', { id: c.id, k }); const m = t?.r?.melhor; teste.replaceChildren(t?.erro ? h('p.ruim', null, t.erro) : m && m.media > m.margem && m.media > 0.005 ? h('p', null, h('b.bom', null, 'Melhora. '), `Vitórias no treino de ${pct(t.r.atual)} para ${pct(m.chance)}${m.sai ? `, no lugar de ${m.sai}` : ''}.`) : h('p', null, h('b', null, 'Não melhora o time de hoje. '), t?.r ? `Fica em ${pct(t.r.atual)} das lutas de treino.` : '')); }) : null, h('button', { onclick: () => d.close() }, 'Fechar')))));
  pintarBonecos();
  mandar('conferirVendas', { k }).then((z) => { if (d.open && valek.isConnected && !valek.querySelector('details[open]')) pintaValor(z?.r?.preco ?? p, z?.erro ? 'Não deu para olhar a Tabela de preços agora. Este valor usa as vendas já guardadas.' : null); });
}
function quantoVendeu(k, pronto) {
  const v = h('input', { inputmode: 'numeric', placeholder: 'ex.: 400.000', 'aria-label': 'Valor da venda' }); const m = h('select', { 'aria-label': 'Moeda' }, h('option', { value: 'orb' }, 'gemas'), h('option', { value: 'gold' }, 'coins'));
  return h('.linha', null, v, m, botao('Guardar', async () => { const n = lerNumero(v.value); if (!(n > 0)) { recado('Escreva o valor da venda.', 'atencao'); return; } const r = await acao('vendaConhecida', { k, moeda: m.value, valor: n }); if (r) { recado('Venda guardada. O preço já conta com ela.'); pronto(r.preco); } }));
}

// ---- Meta do PvP ----
const FAIXAS_PT = [['todas', 'Todos'], ['baixo', 'Elo baixo'], ['alto', 'Elo alto'], ['bronze', 'Bronze'], ['prata', 'Prata'], ['ouro', 'Ouro'], ['platina', 'Platina'], ['diamante', 'Diamante'], ['mestre', 'Mestre+']];
const ORDEM_META = [['uso', 'Mais usados'], ['vence', 'Mais vitórias'], ['dano', 'Mais dano'], ['abates', 'Mais abates'], ['vive', 'Quem mais sobrevive']];
const umaCasa = (v) => `${(v * 100).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
const barraMeta = (v, max, t) => h('.barram', null, h('span', null, t), (() => { const i = h('i'); i.style.width = `${Math.max(2, Math.min(100, (v / max) * 100))}%`; return i; })());
function abaMeta() {
  const { r, erro, esperando } = ler('meta', 'meta', { faixa: ME.faixa });
  let l = [...(r?.linhas ?? [])].sort((a, b) => b[ME.ordem] - a[ME.ordem]); if (ME.tipo) l = l.filter((x) => x.tipos.includes(ME.tipo));
  const topoM = l.slice(0, ME.mostrar); const mu = Math.max(0.0001, ...topoM.map((x) => x.uso));
  return [h('h1', null, 'O que se usa no PvP'), h('p.fraco', null, r?.temporada ? `Os 200 mais usados no Ranqueado desta semana, em ${curto(r.amostra)} aparições. Clique num Pokémon para ver quem ganha dele e quem mais joga com ele.` : 'Direto do tracker do jogo.'),
    h('.cartao.barraf', null, h('.linha', null, grupo(FAIXAS_PT, ME.faixa, (k) => { ME.faixa = k; ME.mostrar = 40; })), h('.linha', null, grupo(ORDEM_META, ME.ordem, (k) => { ME.ordem = k; ME.mostrar = 40; })), tiposBotoes(ME.tipo, (t) => { ME.tipo = t; ME.mostrar = 40; })),
    erro ? h('.aviso.ruim', null, erro, ' ', deNovo('meta')) : !r || esperando ? girando('Lendo o tracker…') : !l.length ? h('.vazio', null, 'Nenhum desse tipo entre os 200 mais usados.')
      : [fonteTracker('meta', 'meta', { faixa: ME.faixa }), h('.rola', null, h('table.meta', null, h('thead', null, h('tr', null, h('th.n', null, ''), h('th', null, 'Pokémon'), h('th', { title: 'Parte de todas as aparições no Ranqueado' }, 'Uso'), h('th.n', null, 'Vitórias'), h('th.n', null, 'Dano por luta'), h('th.n', null, 'Abates'), h('th.n', null, 'Sobrevive'))),
        h('tbody', null, topoM.map((x, i) => h('tr.clica', { onclick: () => abrirMeta(x) }, h('td.n', null, h('b', null, `${i + 1}º`)), h('td', null, comBoneco(x.especie, false, h('button.liso.nomeb1', null, x.nome), h('span.tipos', null, x.tipos.map((t) => tipoChip(t, '.mini'))))), h('td', null, barraMeta(x.uso, mu, umaCasa(x.uso))), h('td.n', { class: x.vence >= 0.52 ? 'bom' : x.vence < 0.48 ? 'ruim' : '' }, umaCasa(x.vence)), h('td.n', null, curto(x.dano)), h('td.n', null, x.abates.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })), h('td.n', null, pct(x.vive))))))),
        l.length > topoM.length ? h('.linha.centro', null, h('button', { onclick: () => { ME.mostrar += 40; desenhar(true); } }, 'Ver mais 40')) : null]];
}
const listaContra = (t, l) => (l.length ? h('div', null, h('h2', null, t), h('.contra', null, l.map((x) => h('span', null, boneco(x.especie, false), h('b', null, x.nome), h('small.fraco', null, `ganha ${pct(x.vence)} em ${curto(x.partidas)} ${x.partidas === 1 ? 'partida' : 'partidas'}`))))) : null);
async function abrirMeta(x) {
  const d = $('#dlg'); d.replaceChildren(girando('Lendo o tracker…')); d.oncancel = null; if (!d.open) d.showModal();
  const r = await mandar('metaDe', { id: x.especie, faixa: ME.faixa }); const y = r?.r;
  if (!d.open) return;
  if (!y) { d.close(); recado(r?.erro ?? 'Não deu para abrir.', 'erro'); return; }
  d.replaceChildren(h('.metad', null, h('.cabm', null, boneco(y.especie, false, '.gr'), h('div', null, h('h1', null, y.nome), h('p.fraco', null, `${I(y.partidas)} partidas, ganha ${umaCasa(y.vence)}, ${curto(y.dano)} de dano e ${y.abates.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} abates por luta`))),
    h('.linha', null, h('button.forte', { onclick: () => { d.close(); sub = 'fortes'; Object.assign(RK, { tipo: '', venda: false, quais: 'todos', familia: false }); irPara('ranking', 'fortes'); buscarRk(y.nome, false); } }, `Ver os ${y.nome} mais fortes`), h('button', { onclick: () => { d.close(); irPara('ranking', 'fortes'); Object.assign(RK, { tipo: '', venda: true, quais: 'todos', familia: false }); buscarRk(y.nome, false); } }, 'Só os que estão à venda')),
    h('.duasm', null, y.mestres.length ? h('div', null, h('h2', null, 'Quem mais joga com ele'), h('.rola', null, h('table.curta', null, h('thead', null, h('tr', null, h('th', null, 'Treinador'), h('th.n', null, 'Partidas'), h('th.n', null, 'Vitórias'))), h('tbody', null, y.mestres.map((m) => h('tr', null, h('td', null, h('button.liso', { onclick: () => { d.close(); verTreinador(m.nick); } }, m.nick)), h('td.n', null, I(m.partidas)), h('td.n', null, umaCasa(m.vence)))))))) : null,
    h('div', null, listaContra('Sofre mais contra', y.perde), listaContra('Ganha mais de', y.ganha))), h('.linha', { style: 'margin-top:14px' }, h('button', { onclick: () => d.close() }, 'Fechar'))));
  pintarBonecos();
}

// ---- Treinadores ----
function verTreinador(nick) { MT.nick = nick; MT.busca = nick; if (pagina === 'ranking') { sub = 'mestres'; irPara('ranking', 'mestres'); } else irPara('ranking', 'mestres'); }
function abaMestres() {
  const meus = E.contas.map((c) => c.nick).filter(Boolean);
  const barra = h('.cartao.barraf', null, h('form.linha.busca', { onsubmit: (e) => { e.preventDefault(); MT.nick = MT.busca.trim() || null; if (LEI.treinador?.erro) outraVez('treinador'); document.activeElement?.blur?.(); desenhar(true); } }, h('input', { type: 'search', placeholder: 'Nick do treinador', 'aria-label': 'Nick do treinador', value: MT.busca, oninput: (e) => { MT.busca = e.target.value; } }), h('button.forte', null, 'Procurar'), MT.nick ? h('button', { type: 'button', onclick: () => { MT.nick = null; MT.busca = ''; desenhar(true); } }, 'Voltar ao placar') : null),
    h('.linha', null, h('span.fraco', null, 'Suas contas:'), meus.map((n) => h('button.liso', { onclick: () => { MT.nick = n; MT.busca = n; desenhar(true); } }, n))));
  if (MT.nick) return [h('h1', null, 'Treinadores'), barra, umTreinador()];
  const { r, erro, esperando } = ler('mestres', 'mestres', { paginas: MT.paginas });
  const eu = new Set(meus.map((x) => x.toLowerCase()));
  return [h('h1', null, 'Treinadores'), h('p.fraco', null, 'O placar do Ranqueado desta semana. Clique num nick para ver com o que ele joga e os Pokémons fortes que ele tem.'), barra,
    erro ? h('.aviso.ruim', null, erro, ' ', deNovo('mestres')) : !r && esperando !== false && !(LEI.mestres?.r) ? girando('Lendo o tracker…')
      : (() => { const y = r ?? LEI.mestres.r; return [fonteTracker('mestres', 'mestres', { paginas: MT.paginas }), h('.rola', null, h('table.placar', null, h('thead', null, h('tr', null, h('th.n', null, 'Lugar'), h('th', null, 'Treinador'), h('th.n', null, 'Nível'), h('th.n', null, 'Pontos'), h('th.n', null, 'Vitórias'))),
        h('tbody', null, y.linhas.map((t) => h('tr', { class: `${t.pos <= 3 ? `top${t.pos}` : ''} ${eu.has(t.nick.toLowerCase()) ? 'marcada' : ''}` }, h('td.n', null, h('b', null, `${I(t.pos)}º`)), h('td', null, h('button.liso', { onclick: () => verTreinador(t.nick) }, t.nick)), h('td.n', null, I(t.nivel)), h('td.n', null, I(t.pontos)), h('td.n', null, umaCasa(t.vence), h('small', null, `${I(t.vitorias)} de ${I(t.vitorias + t.derrotas)}`))))))),
      MT.paginas < 6 ? h('.linha.centro', null, h('button', { disabled: !!esperando, onclick: () => { MT.paginas++; desenhar(true); } }, esperando ? 'Lendo…' : 'Ver mais 50')) : null]; })()];
}
function umTreinador() {
  const { r, erro, esperando } = ler('treinador', 'treinador', { nick: MT.nick });
  if (erro) return h('.aviso.ruim', null, erro, ' ', deNovo('treinador'));
  if (!r || esperando) return girando(`Procurando ${MT.nick}…`);
  const bloco = (rot, v, m) => h('.cartao.num', null, h('span.fraco', null, rot), h('b', null, v), m ? h('small.fraco', null, m) : null);
  const v = r.ultimas.filter(Boolean).length;
  const lugs = r.vistos.flatMap((x) => lugaresDe(x.posicoes).filter((l) => l.certa).map((l) => ({ ...l, x }))); const melhorDe = (f) => lugs.filter(f).sort((a, b) => a.pos - b.pos)[0];
  const pos3 = [['Melhor no geral', melhorDe((l) => l.curto === 'geral')], ['Melhor por tipo', melhorDe((l) => l.tipo)], ['Melhor por Pokémon', melhorDe((l) => l.curto === 'da espécie')]];
  return h('.treinador1', null, h('.linha.entre', null, h('div', null, h('h2', { style: 'margin:0' }, r.nick), h('p.fraco', { style: 'margin:2px 0 0' }, [`Nível ${I(r.nivel)}`, r.guild ? `guild ${r.guild}` : null].filter(Boolean).join(', '))), h('button', { onclick: () => copiar(r.nick, 'Nick copiado') }, 'Copiar o nick')),
    h('.nums', null, r.rank ? bloco('No Ranqueado', `${I(r.rank.pos)}º`, `${I(r.rank.pontos)} pontos, ${r.rank.elo}`) : bloco('No Ranqueado', '–', 'sem partidas nesta semana'), r.rank ? bloco('Esta semana', umaCasa(r.rank.vence), `${I(r.rank.vitorias)} vitórias e ${I(r.rank.derrotas)} derrotas`) : null, bloco('Desde o começo', r.vence === null ? '–' : umaCasa(r.vence), `${I(r.partidas)} partidas`), r.ultimas.length ? bloco(`Últimas ${r.ultimas.length}`, `${v} ${v === 1 ? 'vitória' : 'vitórias'}`, h('span.bolas', { 'aria-hidden': 'true' }, r.ultimas.map((x) => h('i', { class: x ? 'v' : 'd' })))) : null),
    r.vistos.length ? h('div', null, h('h2', null, 'Posições dele no ranking'), h('.nums', null, pos3.map(([rot, l]) => h('.cartao.num.posn', { class: l?.pos <= 5 ? `t${Math.min(l.pos, 4)}` : '' }, h('span.fraco', null, rot), h('b', null, l ? [icoLugar(l.pos), `${I(l.pos)}º`] : '–'), h('small.fraco', null, l ? `${l.x.nome}${l.tipo ? `, tipo ${l.curto}` : ''}` : 'ainda não conferido')))),
      h('.fortesd', null, r.vistos.slice(0, 12).map((x) => h('button.fortd', { onclick: () => abrirDoRanking(x.k) }, boneco(x.especie, x.shiny), h('span.meiof', null, h('b', null, x.nome, x.posicoes ? h('span.germ', { class: x.posicoes.ger > 100 ? 'lendat' : '' }, String(x.posicoes.ger)) : null), h('small', null, `${x.potencia ? `P${x.potencia}, ` : ''}Nv ${I(x.nivel)}${x.nota ? `, nota ${n2n(x.nota)}` : ''}`), x.anuncio ? h('small', null, 'no RMT por ', dinc(x.anuncio.preco, x.anuncio.moeda)) : null),
        h('span.lugsd', null, lugaresDe(x.posicoes).map((l) => h('span', { class: l.certa ? (l.pos <= 5 ? `t${Math.min(l.pos, 4)}` : '') : 'incertol', title: l.certa ? null : 'Ainda falta ler parte da lista: pode ser mais abaixo. Clique para conferir.' }, icoLugar(l.certa ? l.pos : 0), h('b', null, `${I(l.pos)}º${l.certa ? '' : '?'}`), ` ${l.curto}`))))))) : null,
    r.time.length ? h('div', null, h('h2', null, `O time da última partida${r.timeEm ? ` (${quando(r.timeEm)})` : ''}`), h('.contra', null, r.time.map((x) => h('span', null, boneco(x.especie, x.shiny), h('b', null, x.nome))))) : null,
    h('h2', null, 'Com quem ele joga'), h('.rola', null, h('table.curta', null, h('thead', null, h('tr', null, h('th', null, 'Pokémon'), h('th.n', null, 'Partidas'), h('th.n', null, 'Vitórias'), h('th', null, 'Parte do dano'), h('th.n', null, 'Sobrevive'))), h('tbody', null, r.pokemons.map((x) => h('tr', null, h('td', null, comBoneco(x.especie, false, x.nome)), h('td.n', null, I(x.partidas)), h('td.n', { class: x.vence >= 0.52 ? 'bom' : x.vence < 0.48 ? 'ruim' : '' }, umaCasa(x.vence)), h('td', null, barraMeta(x.fatia, 0.4, pct(x.fatia))), h('td.n', null, pct(x.vive))))))),
    listaContra('Contra quem ele mais sofre', r.perde), listaContra('De quem ele mais ganha', r.ganha), fonteTracker('treinador', 'treinador', { nick: MT.nick }));
}
