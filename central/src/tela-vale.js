// ---- Vale a pena?: os anúncios do RMT que você abriu no jogo ou pediu para olhar, com a conta feita. Nada aqui compra. ----
const VEREDITO = { sim: ['bom', 'vale a pena'], talvez: ['', 'talvez'], semdados: ['', 'sem comparação'], nao: ['', 'não vale'] };
const VL = { ver: 'bons' };
// As melhores compras agora, dentro do limite: para o time e para lucrar
function opcaoCompra(x, porque) {
  const f = x.ficha; const nomes = x.podem.map(nomeConta);
  return h('.opcao', null, f ? boneco(f.especie, f.shiny, '.med') : null, h('.meiof', null, h('b', null, x.nome), f ? h('small', null, `Nv ${I(f.nivel)}, nota ${n2n(f.nota ?? 0)}, P${f.potencia}${f.shiny ? ', shiny' : ''}`) : null, h('small.bom', null, porque), h('small', null, 'de ', x.vendedor ? copiavel(x.vendedor, x.vendedor, 'Nick copiado') : 'alguém', `, visto ${quando(x.em)}`)),
    h('.precoo', null, din(x.preco, x.moeda), h('small', { class: nomes.length ? 'fraco' : 'ruim' }, !nomes.length ? 'falta saldo' : nomes.length > 1 && nomes.length === E.contas.filter((c) => c.conectada).length ? 'todas têm saldo' : `${juntar(nomes)} ${nomes.length === 1 ? 'tem' : 'têm'} saldo`), h('button.liso', { onclick: () => copiar(x.nome, 'Nome copiado. Cole na busca do RMT') }, 'copiar o nome')));
}
function melhoresCompras() {
  const m = E.melhores; if (!m) return null;
  const campo = (rot, k, v) => h('label', null, rot, h('input', { value: v, inputmode: 'decimal', onchange: async (e) => { const n = lerPreco(e.target.value); e.target.blur(); if (n === null) { recado('Não entendi o número. Pode escrever 50 mi ou 50.000.000.', 'atencao'); desenhar(true); return; } await acao('mercadoCfg', { [k]: n }); } }));
  const estado = m.indo ? 'Olhando a vitrine do RMT…' : m.testando ? 'Testando os melhores no seu time…' : m.em ? `Olhei ${quando(m.em)}.${E.cfg.avisoMercado ? ` Olho de novo ${daqui(m.proxima)}.` : ''}` : E.cfg.avisoMercado ? 'Olho assim que uma conta abrir no jogo.' : 'Desligado. Clique em Olhar o RMT agora.';
  const lista = (l, porque, vazio) => (l.length ? h('.opcoes', null, l.slice(0, 6).map((x) => opcaoCompra(x, porque(x)))) : h('p.fraco', null, m.em && !m.indo && !m.testando ? vazio : 'Aparecem aqui depois da primeira olhada.'));
  return h('.cartao.melhoresc', null, h('.linha.entre', null, h('div', null, h('h2', { style: 'margin:0' }, 'Melhores compras agora'), h('p.fraco', { style: 'margin:4px 0 0' }, m.indo || m.testando ? h('span.gira', { 'aria-hidden': 'true' }) : null, estado)),
    h('.linha', null, h('label.chave', null, h('input', { type: 'checkbox', checked: E.cfg.avisoMercado, onchange: (e) => { const on = e.target.checked; e.target.blur(); acao('ajustar', { avisoMercado: on }); } }), 'De 15 em 15 min'), h('button', { class: m.em ? '' : 'forte', disabled: m.indo || m.testando, onclick: async () => { const r = await acao('olharRmt', {}); if (r) recado(`${I(r.vistos)} anúncios olhados. ${r.time || r.lucro ? `${I(r.time)} para o time e ${I(r.lucro)} para lucrar` : 'Nenhuma compra boa dentro do limite agora'}.`, 'pvp'); desenhar(true); } }, 'Olhar o RMT agora'))),
    h('.campos.tresc', null, campo('Seu limite por compra, em coins', 'limGold', curto(E.cfg.limGold)), campo('Seu limite por compra, em gemas', 'limOrb', I(E.cfg.limOrb))),
    m.erro ? h('.aviso.ruim', null, m.erro) : null,
    h('.duas', null, h('div', null, h('h3', null, 'Para o seu time'), lista(m.time, (x) => `${nomeConta(x.conta)}: ${pct(x.atual)} para ${pct(x.chance)} no treino${x.sai ? `, no lugar de ${x.sai}` : ''}`, 'Nenhum anúncio dentro do limite melhora os seus times agora.')),
      h('div', null, h('h3', null, 'Para lucrar'), lista(m.lucro, (x) => `vende perto de ${dinc(x.a.justo, x.moeda)}, lucro de ${dinc(x.a.lucro, x.moeda)}`, `Nenhum anúncio dentro do limite dá ${I(E.cfg.margem)}% de lucro com preço conhecido agora.`))));
}
function abaVale() {
  const l = E.ofertas ?? []; const bons = l.filter((x) => x.v === 'sim' || x.v === 'talvez');
  const ver = VL.ver === 'bons' ? bons : l; const c = minhaConta();
  const testado = (x) => ANR.get(`${c.id}:${x.id}`);
  const testar = (x) => botao('Melhora o meu time?', async () => { recado(`Testando ${x.nome} no time de ${c.nome}.`); const r = await acao('testarAnuncio', { id: c.id, oferta: x.id }); if (r) { ANR.set(`${c.id}:${x.id}`, r); recado('Teste pronto.', 'pvp'); desenhar(true); } });
  const linha = (x) => {
    const [cls, rot] = VEREDITO[x.v]; const t = testado(x)?.time;
    return h('tr', { class: x.v === 'sim' ? 'marcada' : '' }, h('td', null, x.ficha ? comBoneco(x.ficha.especie, x.ficha.shiny, h('b', null, x.nome), h('small', null, `Nv ${I(x.ficha.nivel)}  nota ${n2n(x.ficha.nota ?? 0)}  P${x.ficha.potencia}${x.ficha.shiny ? '  shiny' : ''}${x.ficha.zmove ? '  Z-Move' : ''}`)) : h('b', null, `${x.qtd > 1 ? `${I(x.qtd)}x ` : ''}${x.nome}`), h('small', null, `de ${x.vendedor || 'alguém'}, visto ${quando(x.em)}`)),
      h('td.n', null, din(x.preco, x.moeda), x.qtd > 1 ? h('small', null, 'cada') : null), h('td.n', null, x.a.justo ? din(x.a.justo, x.moeda) : h('span.fraco', null, '–'), x.a.justo ? h('small', null, CONF[x.a.confianca]?.[1] ?? '') : null),
      h('td.n', null, x.a.lucro === null || x.v === 'semdados' ? '–' : h('span', { class: x.a.lucro <= 0 ? 'ruim' : x.a.confianca === 'baixa' ? 'fraco' : 'bom' }, dinc(x.a.lucro, x.moeda)), x.a.margem === null || x.v === 'semdados' ? null : h('small', null, `${x.a.margem > 999 ? 'mais de 999' : Math.round(x.a.margem)}%${x.a.vender === 'orb' && x.moeda === 'gold' ? ', vendendo em gemas' : ''}`)),
      h('td', null, h('span.selo', { class: cls }, rot), h('small', null, x.porque)),
      h('td', null, x.ficha && x.ficha.nivel >= 100 ? t ? h('small', { class: t.melhor?.media > t.melhor?.margem ? 'bom' : '' }, t.erro ?? (t.melhor.media > t.melhor.margem ? `Melhora: ${pct(t.atual)} para ${pct(t.melhor.chance)}${t.melhor.sai ? `, no lugar de ${t.melhor.sai}` : ''}` : 'Não melhora o time')) : testar(x) : null));
  };
  return h('div', null, h('.linha.entre', null, h('div', null, h('h1', null, 'Vale a pena?'), h('p.fraco', null, 'O programa olha a vitrine do RMT de 15 em 15 minutos e faz a conta de cada anúncio. Quem decide e compra é você, no jogo.'))),
    melhoresCompras(),
    l.length ? h('h2', null, 'Todos os anúncios olhados') : null, l.length ? grupo([['bons', `Os que valem (${bons.length})`], ['todos', `Todos (${l.length})`]], VL.ver, (k) => { VL.ver = k; }) : null,
    !E.dados.pokemon && !E.dados.itens ? semVendas() : null,
    !l.length ? h('.cartao.convite', null, h('h2', null, 'Nenhum anúncio olhado ainda'), h('p', null, 'Eles aparecem aqui assim que eu olhar o RMT, ou quando você abrir no jogo: ', caminhoJogo('RMT'), '.'), h('p', null, 'Quer avaliar só um? ', h('button.liso', { onclick: () => irPara('mercado', 'precificador') }, 'Cole a ficha dele no Precificador'), '.'))
      : ver.length ? h('.rola', null, h('table.vale', null, h('thead', null, h('tr', null, h('th', null, 'Anúncio'), h('th.n', null, 'Preço'), h('th.n', null, 'Preço justo'), h('th.n', null, 'Lucro se revender'), h('th', null, 'Vale?'), h('th', null, 'No seu PvP'))), h('tbody', null, ver.slice(0, 80).map(linha)))) : h('.vazio', null, `Dos ${l.length} anúncios olhados, nenhum está abaixo do preço normal.`),
    h('p.fraco.rodape', null, 'O lucro já desconta a taxa do jogo e dois dias de anúncio. Um anúncio some daqui depois de 30 minutos, porque pode já ter sido vendido.'));
}
const ANR = new Map(); // 'conta:anúncio' → resultado do teste no time
