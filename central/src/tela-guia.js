// ---- Automações: o que fazer na Equipe e o que pôr em cada automação do próprio jogo ----
function telaAuto() { return h('.larg', null, ({ equipe: abaEquipe, comprar: abaRadar, vender: abaVender, conta: abaOutras, rotina: abaRotina })[sub]()); }
const blocoAuto = (titulo, vip, resumo, corpo, onde) => h('.cartao.autoj', null, h('.linha.entre', null, h('h2', null, titulo), h('span.selo', { class: vip ? 'vip' : '' }, vip ? 'VIP' : 'grátis')), h('p', null, resumo), corpo, onde ? h('.ondeb', null, caminhoJogo(...onde)) : null);

// ---- Radar do RMT: todas as regras que estavam no Sniper, cinco por conta ----
const SN = { r: null, pedindo: false, versao: null };
async function lerSniper() {
  const v = `${chaveOp()}|${E.radar?.sniper}`;
  if (SN.pedindo || SN.versao === v || !E.radar?.sniper) return;
  SN.pedindo = true;
  const r = await mandar('buscasSniper');
  SN.pedindo = false; SN.versao = v; SN.r = r?.r ?? null;
  desenhar(true);
}
const nomeBusca = (x) => `${x.nome}${x.shiny ? ' shiny' : x.p5 ? ' P5' : ''}`;
const chaveBusca = (b) => [b.tipo, b.especie ?? b.nome, b.p5 ? 'p5' : '', b.shiny ? 's' : '', b.moeda ?? ''].join('|'); // igual à do motor
const linhaDl = (rot, v) => [h('dt', null, rot), h('dd', null, v)];
const dito = (a, b) => [a ? dinc(a, 'gold') : null, b ? dinc(b, 'orb') : null].filter(Boolean).join(' ou ');
const postasEm = (chave) => Object.entries(E.radar.noRadar).find(([, l]) => l.some((x) => x.chave === chave))?.[0] ?? null;
// O preço máximo que costuma achar anúncio e ainda deixar lucro
const precoBom = (b, m) => { const x = b.teste?.moedas?.[m]; return x?.max ? x.sugerido?.max ?? x.teto ?? null : null; };
const FILTRO_RADAR = { item: 'Item', pokemon: 'Espécie', p5: 'Potência', shiny: 'Selo', nota: 'Nota mínima' };
const valorFiltro = (b) => (b.tipo === 'p5' ? 'P5' : b.tipo === 'shiny' ? 'Shiny' : b.tipo === 'nota' ? copiavel(String(b.notaMin).replace('.', ','), String(b.notaMin).replace('.', ','), 'Nota copiada') : copiavel(b.nome, b.nome, 'Nome copiado'));
function vagaRadar(b, conta, i) {
  const posta = postasEm(b.id) === String(conta); const bom = E.cfg.preco === 'bom';
  const g = (bom ? precoBom(b, 'gold') : null) ?? b.gold; const o = (bom ? precoBom(b, 'orb') : null) ?? b.orb;
  const t = b.teste; const normal = t ? dito(t.moedas.gold?.normal ?? t.moedas.gold?.menor, t.moedas.orb?.normal ?? t.moedas.orb?.menor) : '';
  const nada = t && !b.pedra && !bom && (t.estado === 'nada' || t.estado === 'fraco');
  const marcar = async () => { if (await acao('radarMarcar', { conta, busca: { ...b, teste: undefined, gold: g, orb: o } })) recado(posta ? `${b.nome} saiu da lista do Radar de ${nomeConta(conta)}.` : `Anotado: ${b.nome} já está no Radar de ${nomeConta(conta)}.`, 'pvp'); };
  return h('.vagar', { class: posta ? 'posta' : '' }, h('.linha.entre', null, h('b', null, `${i + 1}. ${b.nome}`), conta === null ? null : h('label.fiz', null, h('input.marca', { type: 'checkbox', checked: posta, 'aria-label': `${b.nome} já está no Radar de ${nomeConta(conta)}`, onchange: marcar }), 'já pus')),
    h('dl', null, linhaDl(FILTRO_RADAR[b.tipo], valorFiltro(b)), g ? linhaDl('Máximo em Coins', copiavel(g, I(g), 'Preço copiado')) : null, o ? linhaDl('Máximo em Gemas', copiavel(o, I(o), 'Preço copiado')) : null, b.quantos ? linhaDl('Quantos', copiavel(b.quantos, String(b.quantos), 'Quantidade copiada')) : null),
    b.pedra ? h('small.fraco', null, 'Pedra comprada fica presa à conta: só para usar, não para revender.') : nada && normal ? h('small.fraco', null, t.estado === 'fraco' ? 'Nesse preço costuma aparecer, mas quase nunca dá lucro.' : `Nesse preço não apareceu nenhum. Costuma sair por ${normal}.`) : null);
}
function abaRadar() {
  if (!E.radar) return h('.vazio', null, 'Abrindo…');
  lerSniper(); if (E.dados.pokemon) lerOportunidades();
  const r = E.radar; const sn = SN.r; const por = new Map((sn?.lista ?? []).map((b) => [b.id, b]));
  const ativas = r.plano.contas.filter((c) => !c.semVip || c.buscas.length); const semVip = r.plano.contas.filter((c) => c.semVip); const comVip = r.plano.contas.find((c) => !c.semVip);
  const topoR = [h('h1', null, 'Radar do RMT'), h('p.fraco', null, 'As regras do seu Sniper, repartidas pelas contas com VIP, prontas para o Radar do próprio jogo. Ele entra no sorteio sozinho e nunca passa do preço que você puser.')];
  if (!r.sniper) return h('div', null, topoR, h('.vazio', null, 'Não achei regras do Sniper guardadas neste computador.'), oportunidadesRadar());
  const feitas = r.plano.contas.reduce((s, c) => s + c.buscas.filter((id) => postasEm(id) === String(c.conta)).length, 0);
  return h('div', null, topoR,
    h('.cartao.guia', null, h('.linha.entre', null, h('b', null, `${feitas} de ${r.sniper} já estão no jogo`), h('.linha', null, h('span.fraco', null, 'Preço máximo'), grupo([['meu', 'Os meus'], ['bom', 'Os que costumam achar']], E.cfg.preco, (k) => { E.cfg.preco = k; acao('ajustar', { preco: k }); }))),
      h('ol.curto', null, h('li', null, 'No jogo, na conta certa: ', caminhoJogo('Automações', 'Radar do RMT', 'Nova busca')), h('li', null, 'Clique num valor daqui para copiar e cole no campo de mesmo nome.'), h('li', null, 'Ligue “Comprar sozinho”, salve e marque “já pus”. São 5 buscas por conta, e o Radar é do VIP.'))),
    !sn ? h('.esperando', null, h('span.gira'), 'Lendo as suas regras…')
      : h('.radares', null, ativas.map((c) => h('.cartao.radar4', null, h('.linha.entre', null, h('h2', null, nomeConta(c.conta)), h('span.fraco', null, `${c.buscas.length} de 5`)), c.buscas.map((id, i) => (por.get(id) ? vagaRadar(por.get(id), c.conta, i) : null)), c.livres ? h('p.fraco.livre', null, c.livres === 1 ? 'Sobra 1 vaga.' : `Sobram ${c.livres} vagas.`) : null))),
    semVip.length ? h('.aviso', null, h('b', null, `Sem VIP: ${juntar(semVip.map((c) => nomeConta(c.conta)))}. `), 'O Radar do jogo só funciona em conta com VIP.') : null,
    r.plano.sobra.length && sn ? [h('h2', null, comVip ? `Esperando uma vaga (${r.plano.sobra.length})` : 'As suas regras'), h('p.fraco', null, comVip ? `Cada conta com VIP guarda 5 buscas. Prefere uma destas? Ponha ela no jogo e marque “já pus”: ela toma o lugar de uma que ainda não foi posta em ${nomeConta(comVip.conta)}.` : 'Ficam guardadas aqui para quando uma conta tiver VIP.'),
      h('.radares.esperando5', null, r.plano.sobra.map((id, i) => (por.get(id) ? vagaRadar(por.get(id), comVip?.conta ?? null, r.sniper - r.plano.sobra.length + i) : null)))] : null,
    oportunidadesRadar());
}
// O botão que anota que a busca já está no Radar de uma conta (o MRdeck só anota: quem cria a busca no jogo é você)
function marcarBusca(b) {
  const dona = postasEm(chaveBusca(b)); const livre = E.radar.plano.contas.find((c) => c.livres > 0)?.conta ?? null;
  const marcar = (conta) => async () => { if (await acao('radarMarcar', { conta, busca: b })) recado(dona ? `${b.nome} saiu da lista do Radar de ${nomeConta(conta)}.` : `Anotado: ${b.nome} está no Radar de ${nomeConta(conta)}.`, 'pvp'); };
  return dona ? h('.linha.entre.posta', null, h('span.bom', null, `no Radar de ${nomeConta(Number(dona))}`), h('button.liso', { onclick: marcar(Number(dona)) }, 'tirar')) : livre ? h('button', { onclick: marcar(livre) }, `Já pus em ${nomeConta(livre)}`) : h('small.fraco', null, 'sem vaga livre no Radar');
}
// Uma busca que passou no teste das vendas guardadas
function cartaoBusca(x) {
  const m = x.moeda; const b = { tipo: x.tipo, especie: x.e ?? null, nome: nomeBusca(x), p5: x.p5, shiny: x.shiny, moeda: m, [m]: x.max };
  const antes = Object.values(E.radar.noRadar).flat().find((y) => y.chave === chaveBusca(b))?.[m];
  return h('.cartao.busca', { class: postasEm(chaveBusca(b)) ? 'posta' : '' }, h('.linha.nomeb', null, x.e ? boneco(x.e, x.shiny) : null, h('b', null, nomeBusca(x))),
    h('dl', null, x.tipo === 'item' ? linhaDl('Item', copiavel(x.nome, x.nome, 'Nome copiado')) : [linhaDl('Espécie', copiavel(x.nome, x.nome, 'Nome copiado')), linhaDl('Nível mínimo', copiavel(x.nivelMin, I(x.nivelMin), 'Nível copiado')), linhaDl('Nota mínima', x.notaMin.toLocaleString('pt-BR', { minimumFractionDigits: 1 })), x.p5 ? linhaDl('Potência mínima', 'P5') : x.shiny ? linhaDl('Selo', 'Shiny') : null],
      linhaDl(`Preço máximo${x.tipo === 'item' ? ' por unidade' : ''}`, copiavel(x.max, dinc(x.max, m), 'Preço copiado')), linhaDl('Quantos comprar', String(x.quantos))),
    antes && Math.abs(antes / x.max - 1) > 0.1 ? h('.aviso.fino', null, `O preço bom mudou: você tinha posto ${dinc(antes, m)}. Troque no jogo.`) : null,
    h('p.porque', null, `Nas vendas guardadas apareceram ${I(x.vezes)} assim, ${x.porDia >= 1.5 ? `perto de ${I(x.porDia)} por dia` : 'mais ou menos uma por dia'}. `, h('b.bom', null, `${I(x.certos)} dariam lucro`), `: em média ${dinc(x.lucro, m)} (${Math.round(x.retorno * 100)}%)${x.vender === 'orb' && m === 'gold' ? ', vendendo em gemas' : ''}.`), marcarBusca(b));
}
function oportunidadesRadar() {
  const r = OP.r;
  const campo = (rot, k, v, ler) => h('label', null, rot, h('input', { value: v, inputmode: 'decimal', onchange: async (e) => { const n = ler(e.target.value); e.target.blur(); if (n === null) { recado('Não entendi o número. Pode escrever 50 mi ou 50.000.000.', 'atencao'); desenhar(true); return; } await acao('mercadoCfg', { [k]: n }); } }));
  const livres = r?.lista ?? []; const top = livres.slice(0, OP.todas ? 40 : 6);
  return h('div', null,
    h('h2', null, 'Outras buscas que dariam lucro'),
    !E.dados.pokemon ? semVendas() : [
      h('.campos.tresc', null, campo('Pagar no máximo, em coins', 'limGold', curto(E.cfg.limGold), (v) => lerPreco(v)), campo('Pagar no máximo, em gemas', 'limOrb', I(E.cfg.limOrb), (v) => lerPreco(v)), campo('Lucro mínimo, em %', 'margem', String(E.cfg.margem), (v) => { const n = Number(String(v).replace(',', '.').replace(/[^\d.]/g, '')); return Number.isFinite(n) ? n : null; })),
      !r ? OP.erro ? h('.aviso.ruim', null, OP.erro) : h('.esperando', null, h('span.gira'), `Testando as buscas nas vendas guardadas${E.ocupado?.pct ? `: ${E.ocupado.pct}%` : '…'}`)
        : !top.length ? h('.vazio', null, 'Nenhuma busca passou no teste com esses limites. Aumente quanto você paga, diminua o lucro mínimo ou traga mais planilhas.')
          : [h('.buscas', null, top.map(cartaoBusca)), livres.length > top.length ? h('.linha', { style: 'margin-top:12px' }, h('button', { onclick: () => { OP.todas = true; desenhar(true); } }, `Ver mais ${livres.length - top.length}`)) : null,
            h('p.fraco.rodape', null, `Teste feito em ${I(r.vendas)} vendas de ${r.dias < 1.5 ? `${I(r.dias * 24)} horas` : `${n1(r.dias)} dias`}. O passado não garante o próximo: outros jogadores entram no mesmo sorteio e os preços mudam.`)]]);
}


// ---- As outras automações do jogo ----
function abaOutras() {
  const nome = nomeConta(contaAtual()); const f = E.filaXp ?? [];
  return h('div', null, h('h1', null, 'Outras automações do jogo'), h('p.fraco', null, `Como deixar cada uma em ${nome}. No painel do jogo, luz roxa quer dizer ligada e trabalhando; laranja, ligada mas parada.`),
    h('h2', null, 'XP da Casa e EXP Share'),
    h('.cartao', null, h('p', null, 'Quem chega ao nível que você pôs sai e dá lugar ao próximo. Ponha no EXP Share quem está mais longe do nível.'),
      f.length ? h('.rola', null, h('table.curta', null, h('thead', null, h('tr', null, h('th', null, 'Pokémon'), h('th.n', null, 'Hoje'), h('th.n', null, 'Nível alvo'), h('th', null, 'Porquê'))), h('tbody', null, f.map((x) => h('tr', null, h('td', null, comBoneco(x.especie, x.shiny, x.nome)), h('td.n', null, I(x.nivel)), h('td.n', null, copiavel(x.pl.alvo, I(x.pl.alvo), 'Nível copiado')), h('td.fraco', null, x.pl.frase)))))) : h('p.fraco', null, 'Ninguém da Coleção precisa de nível agora.'), h('.ondeb', null, caminhoJogo('Automações', 'EXP Share'))),
    h('.aviso', { style: 'margin-top:16px' }, h('b', null, 'Só o jogo joga por você. '), 'Desde 28/12 os Termos proíbem qualquer programa de fora de clicar ou mandar comandos no jogo. Consultar pode. São 19 automações lá dentro: Poção, Revive, Voltar à hunt e Auto Coleção são de todos; as outras 15 são do VIP.'),
    h('.autos', { style: 'margin-top:16px' },
      blocoAuto('Melhor hunt', true, 'Leva você para a hunt que rende mais e troca quando outra passar na frente. Já conta o dia sazonal, a Prey, o Bestiário e as poções. O /hunt do chat abre a lista.'),
      blocoAuto('Prey automática', true, 'Escolha os Pokémons, os bônus e as estrelas. Ponha o máximo de Coins por dia em cada cartela: ela roleta até sair ou até chegar nele.'),
      blocoAuto('Resgate do Passe', true, 'Pega o prêmio do dia sozinho à meia-noite, ou assim que você entrar no mesmo dia.'),
      blocoAuto('Fila PvP e Rodízio PvP', true, 'A fila joga sozinha e o Rodízio troca entre as suas 5 formações. No modo Winrate você escolhe quantas derrotas seguidas (1 a 10) cada uma leva antes de trocar. Encha as cinco com as posições da aba PvP.', null, ['PvP', 'Equipe de PvP', 'Formações']),
      blocoAuto('Poção', false, 'Cura quem está em campo. 30% é o meio-termo; suba para 50% ou mais em hunt acima do seu nível.'),
      blocoAuto('Revive', false, 'Levanta quem desmaiou. A ordem em que você marca é a ordem de gasto: marque primeiro o comum.'),
      blocoAuto('Voltar à hunt', false, 'Se o time inteiro cair, volta sozinho. Só com poção ou Revive na mochila.'),
      blocoAuto('Auto Coleção', false, 'Guarda na captura quem passa nas suas regras. Ligue “Potencial de Nota” em 3,5: é o que o jogo pede para anunciar, e é de lá que sai a fila da Equipe.', null, ['Market', 'Vender', 'Auto Coleção']),
      blocoAuto('Repor itens', true, 'Compra pokebola, poção e Revive. Ponha um piso de Coins que ela nunca gasta e um teto do dia, que renova às 18:00.'),
      blocoAuto('Auto Venda', true, 'Vende ao NPC quem iria para o Depot. O preço conta só a espécie e a qualidade; nível não soma mais. Só ligue depois de acertar a Auto Coleção: o que foi vendido não volta.', null, ['Market', 'Vender']),
      blocoAuto('Pokebola', true, '“Sem parar” para juntar Pokémons; “Até capturar” para caçar uma espécie só, sem gastar bola depois.'),
      blocoAuto('Chocadeira', true, 'Põe outro ovo na vaga que abrir. O Ovo Shiny fica de fora.'),
      blocoAuto('Torre Eterna e boss', true, 'O automático joga a subida do dia. A repetição do boss precisa ser ligada de novo quando o VIP renova.')));
}

// ---- Rotina: o que renova todo dia e toda semana, em todas as contas ----
const RT = { nome: '', quando: 'dia' };
const NOME_QUANDO = { dia: 'Todo dia, à meia-noite', virada: 'Todo dia, às 18:00', semana: 'Toda semana, no domingo', quarta: 'Toda quarta' };
function abaRotina() {
  const l = E.rotina ?? [];
  const nova = async () => { if (await acao('rotinaNova', RT)) { RT.nome = ''; document.activeElement?.blur?.(); desenhar(true); } };
  return h('div', null, h('h1', null, 'Rotina'), h('p.fraco', null, 'Marque o que já fez em cada conta. As marcas somem sozinhas quando o jogo renova, no horário de Brasília.'),
    ['dia', 'virada', 'semana', 'quarta'].map((q) => { const d = l.filter((x) => x.quando === q); return d.length ? h('div', null, h('.linha.entre', { style: 'margin-top:20px' }, h('h2', { style: 'margin:0' }, NOME_QUANDO[q]), h('span.fraco', null, `renova em ${falta(d[0].fim - Date.now())}`)),
      h('.rola', null, h('table.rotina', null, h('thead', null, h('tr', null, h('th', null, ''), E.contas.map((c) => h('th.c', null, c.nome)))), h('tbody', null, d.map((x) => h('tr', null, h('td', null, h('b', null, x.nome), x.texto ? h('small', null, x.texto) : null, x.meu ? h('button.liso', { onclick: () => acao('rotinaApagar', { id: x.id }) }, 'apagar') : null), E.contas.map((c) => h('td.c', null, h('input.marca', { type: 'checkbox', 'aria-label': `${x.nome} em ${c.nome}`, checked: x.feito[c.id], onchange: (e) => acao('rotinaMarcar', { conta: c.id, id: x.id, on: e.target.checked }) }))))))))) : null; }),
    h('.cartao', { style: 'margin-top:22px' }, h('b', null, 'Seu próprio lembrete'), h('form.linha', { style: 'margin-top:8px', onsubmit: (e) => { e.preventDefault(); nova(); } }, h('input', { type: 'text', value: RT.nome, maxLength: 60, placeholder: 'ex.: trocar o Pokémon da casa', 'aria-label': 'Lembrete', oninput: (e) => { RT.nome = e.target.value; } }), h('select', { 'aria-label': 'Quando renova', onchange: (e) => { RT.quando = e.target.value; } }, ['dia', 'virada', 'semana'].map((q) => h('option', { value: q, selected: RT.quando === q }, NOME_QUANDO[q]))), h('button', { type: 'submit' }, 'Adicionar'))));
}
