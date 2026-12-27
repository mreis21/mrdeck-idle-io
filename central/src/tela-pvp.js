// ---- PvP: o time montado aqui, posição, formações do Rodízio, força, adversários e testes ----
let escolhido = null; // Pokémon clicado no tabuleiro
let verBanco = false;
const daConta = () => E.pvp?.contas.find((x) => x.conta === contaAtual());
const TIT = {
  time: ['Meu time', 'Monte o time como está no jogo e veja a melhor posição, em lutas simuladas com as regras de 27/12/2026.'],
  formacoes: ['Formações do Rodízio', 'Até cinco formações para salvar no jogo, da mais forte para a mais fraca.'],
  forca: ['Força do time', 'De 1 a 10, medida contra os Pokémon que os adversários usam.'],
  zmove: ['Z-Move', 'Qual tipo rende mais em cada Pokémon, Físico ou Especial, e em quem gastar primeiro.'],
  rivais: ['Adversários', 'Contra quem você ganha, contra quem perde e como ajustar.'],
  comparar: ['Testar e comparar', 'Antes de comprar: cole a ficha do anúncio e veja se vale o preço e se melhora o time.'],
};
function telaPvp() {
  const c = daConta();
  if (!c) return h('.vazio', null, 'Abrindo…');
  const conta = E.contas.find((x) => x.id === c.conta);
  const semTime = !c.time.length && sub !== 'comparar' && sub !== 'rivais';
  return h('.larg', null, h('h1', null, TIT[sub][0]), h('p.fraco', null, TIT[sub][1]), barraOcupado(),
    !conta.total && sub !== 'comparar' && sub !== 'rivais' ? h('.cartao.convite', null, h('h2', null, `Cole o time de ${conta.nome}`), h('p', null, 'Abra a ficha de cada Pokémon do seu time no jogo, copie e cole em Meus Pokémon. Com os cinco aqui, as contas do PvP começam.'), h('.linha', null, h('button.forte', { onclick: () => irPara('meus') }, 'Colar fichas')))
      : semTime && sub !== 'time' ? h('.cartao.convite', null, h('p', null, `Monte primeiro o time de ${conta.nome}, em Meu time.`), h('.linha', null, h('button.forte', { onclick: () => irPara('pvp', 'time') }, 'Montar o time')))
        : ({ time: abaTime, formacoes: abaFormacoes, forca: abaForca, zmove: abaZmove, rivais: abaRivais, comparar: abaComparar })[sub](c));
}
const barraOcupado = () => (E.ocupado && E.ocupado.nome ? h('.cartao.ocupado', null, h('.linha.entre', null, h('span', null, `${E.ocupado.nome}…`), h('span.fraco', null, `${E.ocupado.pct ?? 0}%`)), h('.barra', null, (() => { const i = h('i'); i.style.width = `${E.ocupado.pct ?? 0}%`; return i; })())) : null);
const deQuem = (f) => (f.seus >= 24 ? `${I(f.times)} times que você enfrentou${f.ultimo ? `, o último ${quando(f.ultimo)}` : ''}` : f.comuns ? `${I(f.times)} times${f.colados ? `, ${I(f.colados)} colados por você` : ''}, e o resto montado com os Pokémon mais comuns do Ranqueado` : `${I(f.times)} times guardados das suas contas`);

function abaTime(c) {
  const a = c.analise; const lista = (E.meusTodos ?? []).find((x) => x.conta === c.conta)?.lista ?? [];
  const banco = lista.filter((x) => !c.time.some((t) => t.id === x.id) && x.nivel >= 150);
  const sel = c.time.find((x) => x.id === escolhido);
  if (escolhido && !sel) escolhido = null;
  const mexe = { sel: escolhido, casa: (k, p) => { if (p && escolhido === p.id) escolhido = null; else if (escolhido) { acao('timeMover', { id: c.conta, pokemon: escolhido, casa: k }); escolhido = null; } else if (p) escolhido = p.id; desenhar(true); }, soltar: (id, k) => { escolhido = null; acao('timeMover', { id: c.conta, pokemon: id, casa: k }); } };
  const analisar = botao(a ? 'Analisar de novo' : 'Achar a melhor posição', async () => { recado('Analisando. Leva de 1 a 4 minutos; pode continuar usando.'); const x = await acao('pvpAnalisar', { id: c.conta }); if (x) recado('Análise pronta.', 'pvp'); }, '.forte');
  const vaiComo = a?.posicao?.melhorou && !a.moveu;
  return h('div', null,
    h('.duas.topot', null,
      h('.cartao', null, h('.linha.entre', null, h('b', null, `O time de ${nomeConta(c.conta)}`), h('span.fraco', null, `${c.time.length} de 5`)), h('p.fraco', { style: 'margin:4px 0 10px' }, sel ? `Clique na casa para onde ${sel.nome} vai.` : 'Deixe igual ao jogo: clique num Pokémon e depois na casa, ou arraste.'),
        tabuleiro(c.time, {}, false, '', 'lado do adversário', mexe),
        sel ? h('.linha.centro', { style: 'margin-top:10px' }, h('button', { onclick: () => { acao('timeTirar', { id: c.conta, pokemon: sel.id }); escolhido = null; } }, `Tirar ${sel.nome} do time`), h('button.liso', { onclick: () => { escolhido = null; desenhar(true); } }, 'Cancelar')) : null),
      h('div', null,
        h('.numeros.junto', null,
          h('.cartao', null, h('.fraco', null, 'Vitórias na simulação'), h('b.grande', null, a?.atual && !a.moveu ? pct(a.atual.chance) : '–'), h('.fraco', null, a?.moveu ? 'você mudou a posição depois da conta' : a ? `contra ${I(a.adversarios)} times, ${quando(a.em)}` : 'ainda sem análise')),
          h('.cartao', null, h('.fraco', null, 'Força do time'), c.forca && !c.forca.velha ? notaBarra(c.forca.nota) : h('b', null, h('button.liso', { onclick: () => irPara('pvp', 'forca') }, 'Medir')))),
        c.time.length ? h('.linha', { style: 'margin:12px 0' }, analisar, h('button', { onclick: () => irPara('pvp', 'formacoes') }, 'Formações do Rodízio')) : null,
        h('p.fraco', null, `Adversários da conta: ${deQuem(c.fonte)}.`),
        c.time.length < 5 || verBanco ? h('div', null, h('h2', null, c.time.length < 5 ? 'Quem entra?' : 'Fora do time'), banco.length ? h('.bancot', null, banco.slice(0, 18).map((x) => h('button.itemf', { disabled: c.time.length >= 5, onclick: () => acao('timePor', { id: c.conta, pokemon: x.id }) }, boneco(x.especie, x.shiny), h('.meiof', null, h('b', null, x.nome), h('small', null, `Nv ${I(x.nivel)} P${x.potencia}`))))) : h('p.fraco', null, 'Nenhuma outra ficha com nível 150 ou mais. ', h('button.liso', { onclick: () => irPara('meus') }, 'Colar mais fichas')))
          : banco.length ? h('button.liso', { onclick: () => { verBanco = true; desenhar(true); } }, `Ver os ${I(banco.length)} fora do time`) : null)),
    vaiComo ? h('.cartao.sugestao', null, h('h2', null, 'Posição sugerida'), h('.duas', null, tabuleiro(c.time, a.posicao.casas, true), h('div', null,
      h('p.frase', null, `Vitórias na simulação: de ${pct(a.posicao.antes)} para `, h('b.bom', null, pct(a.posicao.depois)), '.'),
      h('ul', null, a.posicao.mudancas.map((m) => h('li', null, h('b', null, m.nome), ` sai da casa ${m.de + 1} e vai para a ${m.para + 1}`))),
      h('p.fraco', null, `Margem de ${Math.max(1, Math.round(a.posicao.margem * 100))} ${Math.round(a.posicao.margem * 100) > 1 ? 'pontos' : 'ponto'}${a.posicao.provas ? `, testada contra ${a.posicao.provas} times` : ''}. Quem muda está com a borda amarela.`),
      h('.linha', null, h('button.forte', { onclick: async () => { if (await acao('usarPosicao', { id: c.conta, casas: a.posicao.casas })) recado('Anotado aqui. Agora mude igual no jogo, em PvP, Equipe de PvP.', 'pvp'); } }, 'Já mudei no jogo'))))) : a?.posicao && !a.moveu ? h('.aviso.ok', null, 'A sua posição de hoje já é a melhor que encontrei.') : null,
    c.time.length ? timeEmCartas(c) : null,
    a?.trocas.length ? h('div', null, h('h2', null, 'Trocas com quem você já tem'), h('ul', null, a.trocas.map((x) => h('li', null, `${x.sai ? `${x.entra.nome} (Nv ${I(x.entra.nivel)}) no lugar de ${x.sai.nome}` : `Colocar ${x.entra.nome} (Nv ${I(x.entra.nivel)}) na vaga`}: vitórias em `, h('b.bom', null, pct(x.chance)), '.')))) : null,
    c.time.length ? blocoUpar(c) : null,
    c.resultados?.[2].partidas ? h('p.fraco', null, `Partidas guardadas do MRdeck antigo: ${I(c.partidas)}, com ${I(c.vitorias)} vitórias.`) : null);
}
function timeEmCartas(c) {
  const ids = c.time.map((x) => x.id);
  pedirCartas(c.conta, ids);
  const l = ids.map((id) => cartasProntas.get(chaveCarta(c.conta, id)) ?? null);
  const m = mediaNotas(l);
  return h('div', null, h('h2', null, m === null ? 'Seu time em cartas' : `Seu time em cartas: nota média ${m}`), h('.baralho', null, c.time.map((t, i) => carta(l[i], { conta: c.conta, extra: `casa ${t.casa + 1}` }))));
}
// Quem vale a pena upar: como ficaria o time se todos tivessem o mesmo nível
function blocoUpar(c) {
  const r = c.rodizio;
  const b = botao(r ? 'Conferir de novo' : 'Descobrir', async () => { recado('Conferindo. Leva de 1 a 3 minutos; pode continuar usando.'); const x = await acao('rodizio', { id: c.conta }); if (x) recado('Pronto.', 'pvp'); });
  return h('.cartao.rodizio', null, h('.linha.entre', null, h('div', null, h('h2', { style: 'margin:0' }, 'Quem vale a pena upar'), h('span.fraco', null, r ? `Conferido ${quando(r.em)}, com todos no nível ${I(r.ref)}.` : 'Compara todos os seus no mesmo nível e diz quem nasceu mais forte que alguém do time.')), b),
    r ? r.upar.length ? h('div', { style: 'margin-top:8px' }, r.upar.map((x) => h('.itemf', null, boneco(x.especie, x.shiny), h('.meiof', null, h('b', null, x.nome), h('small', null, `Nv ${I(x.nivel)}: vale upar até o ${I(x.ate)}`)), h('.meiof.dir', null, x.ganho > 0.01 ? h('b.bom', null, `${pct(x.antes)} para ${pct(x.depois)}`) : h('b.bom', { title: 'Nota de 1 a 10 nos duelos' }, `força ${n1(x.nota)}, contra ${n1(x.notaSai)}`), h('small', null, `no lugar de ${x.sai}${x.horas ? `, ${tempo(x.horas)} na casa` : ''}`)))), h('p.fraco', { style: 'margin:8px 0 0' }, 'Ponha estes primeiro na fila do XP da Casa.')) : h('p.fraco', { style: 'margin:8px 0 0' }, 'Ninguém fora do time nasceu mais forte que os titulares.') : null);
}

// ---- Formações para o Rodízio do jogo ----
function abaFormacoes(c) {
  const f = c.formacoes;
  const montar = botao(f ? 'Montar de novo' : 'Montar as formações', async () => { recado('Montando. Leva de 2 a 6 minutos; pode continuar usando.'); const x = await acao('formacoes', { id: c.conta }); if (x) recado('Formações prontas.', 'pvp'); }, f && !f.velha ? '' : '.forte');
  if (!f) return h('.cartao.convite', null, h('p', null, 'Testa os Pokémon que você colou, acha a formação mais forte e monta variações: outro Pokémon ou outra posição. Depois é só salvar cada uma no jogo.'), h('.linha', null, montar));
  const passoF = f.modo.id === 'winrate' ? `Salve as ${f.modo.usar === 2 ? 'duas' : f.modo.usar} primeiras e ligue o Rodízio no jeito Winrate: ganhou, fica a mesma; perdeu, entra a próxima. Perde pouca força e fica menos previsível para quem você enfrenta sempre.` : 'Deixe o Rodízio desligado e use a primeira. As outras são mais fracas: rodar tiraria vitórias.';
  return h('div', null, f.velha ? h('.aviso', null, 'Um Pokémon destas formações saiu das suas fichas. Monte de novo.') : null,
    h('.cartao.guia', null, h('.linha.entre', null, h('b', null, f.modo.id === 'winrate' ? 'Recomendo: Rodízio no jeito Winrate' : 'Recomendo: usar só a primeira'), montar), h('p', null, passoF), h('p', { style: 'margin:0' }, h('b', null, 'Onde pôr: '), caminhoJogo('PvP', 'Equipe de PvP', 'Formações salvas'), h('span.fraco', null, ' O Rodízio é do VIP e pede pelo menos duas salvas.'))),
    h('.formacoes', null, f.lista.map((x, i) => h('.cartao.forma', { class: i < f.modo.usar ? 'usar' : '' },
      h('.linha.entre', null, copiavel(x.nome, x.nome, 'Nome copiado'), h('b', { class: i < f.modo.usar ? 'bom' : 'fraco' }, pct(x.chance))),
      tabuleiro(x.time.map((y) => ({ ...y, luta: true })), {}, false, '.mini', ''),
      h('ul.semponto', null, x.time.map((y) => h('li', null, h('b', null, y.nome), ` Nv ${I(y.nivel)}, casa ${y.casa + 1}${x.novos.includes(y.nome) ? ' (entra)' : ''}`))),
      i ? h('p.fraco', null, x.perde < 0.005 ? 'Tão forte quanto a primeira.' : `${Math.max(1, Math.round(x.perde * 100))} ${Math.round(x.perde * 100) > 1 ? 'pontos' : 'ponto'} abaixo da primeira.`, x.bom.length ? ` Vai melhor contra ${juntar(x.bom.map((b) => b.nick))}.` : '') : h('p.fraco', null, 'A mais forte que encontrei.'),
      h('.linha', null, h('button', { onclick: async () => { if (await acao('timeUsar', { id: c.conta, casas: Object.fromEntries(x.time.map((y) => [y.id, y.casa])) })) recado('Este é o time marcado aqui agora. Monte igual no jogo.', 'pvp'); } }, 'Usar como meu time'))))),
    h('p.fraco.rodape', null, `Feito ${quando(f.em)} contra ${I(f.adversarios)} times, conferido em ${I(f.provas)} que não entraram na busca.`));
}

// ---- Força ----
function abaForca(c) {
  const f = c.forca;
  const medir = botao(f ? 'Medir de novo' : 'Medir a força', async () => { recado('Medindo. Leva de 1 a 4 minutos; pode continuar usando.'); const x = await acao('pvpForca', { id: c.conta }); if (x) recado('Força medida.', 'pvp'); }, '.forte');
  if (!f) return h('div', null, h('.cartao', { style: 'margin:16px 0' }, h('p', null, 'Dá uma nota de 1 a 10 para cada Pokémon e para o time, mostra o que mais ajudaria a subir e monta o melhor time com as fichas que você colou.'), medir));
  const t = f.melhorTime;
  const doTime = f.pokemons.filter((x) => x.noTime); const fora = f.pokemons.filter((x) => !x.noTime);
  const linhaP = (x) => h('tr', null, h('td', null, comBoneco(x.especie, x.shiny, x.nome, h('small', null, `Nv ${I(x.nivel)}  P${x.potencia}${x.shiny ? '  shiny' : ''}`))), h('td', null, notaBarra(x.nota)), h('td.n', null, x.falta === null ? '–' : `${Math.round(x.falta * 100)} pontos`));
  const usar = async () => {
    if (await acao('timeUsar', { id: c.conta, casas: Object.fromEntries(t.time.map((x) => [x.id, x.casa])) })) recado(`Time trocado aqui. No jogo: entra ${juntar(t.time.filter((x) => x.novo).map((x) => x.nome))}, sai ${juntar(t.saem.map((x) => x.nome)) || 'ninguém'}.`, 'pvp');
  };
  return h('div', null,
    f.velha ? h('.aviso', null, 'Seu time mudou depois desta medida. Meça de novo para atualizar.') : null,
    h('.forca', null, h('.cartao', null, h('.fraco', null, 'Força do time'), notaBarra(f.nota, '.grande'), h('.fraco', null, `Ganha ${pct(f.chance)} das lutas simuladas contra ${I(f.adversarios)} times. Medida ${quando(f.em)}.`), f.incompleto ? h('.ruim', null, 'Seu time está com menos de cinco.') : null, h('.linha', { style: 'margin-top:12px' }, medir)),
      h('.cartao', null, h('p', null, h('b', null, 'Como ler: '), '5,5 é empate, você ganha metade. 10 ganha de todos. A nota de cada Pokémon vem de duelos de um contra um com os Pokémon dos seus adversários.'), h('p', { style: 'margin:0' }, '“Falta que faz” é quantos pontos de vitória o time perde sem ele. Quem tem nota baixa e faz pouca falta é o primeiro a trocar.'))),
    h('h2', null, 'O que mais ajuda agora'),
    f.melhorias.length ? h('.rola', null, h('table', null, h('thead', null, h('tr', null, h('th', null, 'Pokémon'), h('th', null, 'O que fazer'), h('th', null, 'Força do time'), h('th.n', null, 'Vitórias'), h('th.n', null, 'Tempo na casa'))), h('tbody', null, f.melhorias.map((x) => h('tr', null, h('td', null, x.nome), h('td', null, x.z ? `${x.texto} de ${TIPOS_PT[x.z] ?? x.z}` : x.texto), h('td', null, `${n1(f.nota)} para `, h('b.bom', null, n1(x.nota))), h('td.n', null, `+${Math.max(1, Math.round(x.media * 100))} pontos`), h('td.n', null, x.tipo !== 'nivel' ? '–' : tempo(x.horas) ?? 'diga o XP por hora em Editar conta')))))) : h('.vazio', null, 'Nenhuma mudança isolada melhora o time de forma clara.'),
    h('h2', null, 'O melhor time com o que você tem'),
    !t ? h('.vazio', null, 'Cole mais fichas com nível 150 ou mais para comparar.') : t.igual ? h('.vazio', null, 'Seu time de hoje já é o melhor que dá para montar com as fichas coladas.')
      : h('.duas', null, h('div', null, tabuleiro(t.time.map((x) => ({ id: x.id, nome: x.nome, especie: x.especie, shiny: x.shiny, casa: x.casa, luta: true })), {}, false)),
        h('div', null, h('p.frase', null, 'Força de ', h('b', null, n1(t.notaAntes)), ' para ', h('b', null, n1(t.notaDepois)), ` (${pct(t.antes)} para ${pct(t.depois)} de vitórias na simulação).`),
          h('table', null, h('tbody', null, t.time.map((x) => h('tr', null, h('td', null, comBoneco(x.especie, x.shiny, x.nome, h('small', null, `Nv ${I(x.nivel)}, casa ${x.casa + 1}`))), h('td', null, notaBarra(x.nota)), h('td', null, x.novo ? h('span.selo.bom', null, 'entra') : null))))),
          t.saem.length ? h('p', { style: 'margin-top:10px' }, `Sai: ${t.saem.map((x) => x.nome).join(', ')}.`) : null, f.velha ? null : botao('Usar este time', usar, '.forte'))),
    h('h2', null, 'Pokémon do time'), h('.rola', null, h('table', null, h('thead', null, h('tr', null, h('th', null, 'Pokémon'), h('th', null, 'Força'), h('th.n', null, 'Falta que faz'))), h('tbody', null, doTime.map(linhaP)))),
    fora.length ? h('div', null, h('h2', null, 'Outros da conta'), h('.rola', null, h('table', null, h('thead', null, h('tr', null, h('th', null, 'Pokémon'), h('th', null, 'Força'), h('th.n', null, ''))), h('tbody', null, fora.map((x) => linhaP({ ...x, falta: null })))))) : null,
    blocoTorneio(c));
}

// ---- Reforços ----

// ---- Adversários ----
const ADV = { nick: '', texto: '', aberto: false, casas: null };
let rivalAberto = null;
function blocoRivais(c) {
  const l = c.rivais ?? [];
  if (!l.length) return h('div', null, h('h2', null, 'Quem você mais enfrenta'), h('.vazio', null, 'Ninguém ainda. Cole o time de quem você quer vencer, aqui em cima.'));
  const lin = (x) => {
    const aberto = rivalAberto === x.nick;
    const muda = x.melhor ? c.time.filter((t) => t.luta && Number.isInteger(x.melhor.casas[t.id]) && x.melhor.casas[t.id] !== t.casa) : [];
    return [h('tr', null, h('td', null, h('b', null, x.nick), h('small', null, x.colado ? 'colado por você' : `última ${quando(x.em)}`)), h('td.n', null, x.partidas ? placar(x.vitorias, x.partidas) : h('span.fraco', null, '–')), h('td', null, h('.fila', null, x.time.map((t) => h('span', { title: t.nome }, boneco(t.especie, t.shiny, '.peq')))), h('small', null, x.time.map((t) => t.nome).join(', ')), nivelDoTime(c, x.time)),
      h('td.n', null, x.chance === null ? h('span.fraco', null, 'falta analisar') : h('span', { class: x.chance >= 0.55 ? 'bom' : x.chance <= 0.45 ? 'ruim' : '' }, pct(x.chance))),
      h('td.n', null, x.chance === null ? '–' : x.melhor ? h('b.bom', null, pct(x.melhor.chance)) : h('span.fraco', null, x.chance < 0.5 ? 'nenhuma ajuda' : 'já é a melhor')),
      h('td', null, x.melhor ? h('button', { 'aria-expanded': String(aberto), onclick: () => { rivalAberto = aberto ? null : x.nick; desenhar(true); } }, aberto ? 'Fechar' : 'Como ajustar') : null, ' ', botaoCartas(c, x.nick))),
    aberto && x.melhor ? h('tr.aberta', null, h('td', { colSpan: 6 }, h('.duas', null,
      h('div', null, h('b', null, `Time de ${x.nick}`), x.real ? tabuleiro(x.time.map((t, i) => ({ id: i, nome: t.nome, especie: t.especie, shiny: t.shiny, casa: t.casa, luta: true })), {}, false, '.mini', 'onde ele começa') : h('p.fraco', null, 'Ainda não vi em que casa ele começa. A conta usa a posição mais provável desse time.')),
      h('div', null, h('b', null, 'Seu time contra ele'), tabuleiro(c.time, x.melhor.casas, true, '.mini', 'quem muda de casa está marcado'))),
      h('p', null, 'Mude ', muda.map((t, i) => [i ? (i === muda.length - 1 ? ' e ' : ', ') : '', h('b', null, t.nome), ` da casa ${t.casa + 1} para a ${x.melhor.casas[t.id] + 1}`]), '.'),
      x.geral ? h('p', null, `Contra todos os outros, essa posição ${x.geral.com < x.geral.hoje - 0.01 ? 'cairia' : x.geral.com > x.geral.hoje + 0.01 ? 'subiria' : 'ficaria igual'}: ${pct(x.geral.hoje)} hoje, ${pct(x.geral.com)} com ela.`) : null)) : null,
    rivalCartas === x.nick ? h('tr.aberta', null, h('td', { colSpan: 6 }, painelRival(c, x.nick))) : null];
  };
  return h('div', null, h('h2', null, 'Quem você mais enfrenta'), h('p.fraco', null, 'O jogo só mostra o adversário quando a partida começa, então não dá para trocar a posição para um só. Quem aparece mais pesa mais na posição sugerida.'),
    h('.rola', null, h('table', null, h('thead', null, h('tr', null, h('th', null, 'Adversário'), h('th.n', null, 'Suas vitórias'), h('th', null, 'Time dele'), h('th.n', null, 'Chance com a posição de hoje'), h('th.n', null, 'Com a melhor contra ele'), h('th', null, ''))), h('tbody', null, l.map(lin)))));
}
function blocoAdversario(c) {
  const guardar = async () => {
    const r = await acao('advGuardar', { nick: ADV.nick, texto: ADV.texto });
    if (!r) return;
    recado(`${r.nick}: ${r.total} de 5 Pokémon guardados.${r.total < 3 ? ' Com três já dá para simular.' : ''}`, 'pvp');
    ADV.texto = ''; if (r.total >= 5) { ADV.nick = ''; verCartasDe(c.conta, r.nick); } document.activeElement?.blur?.(); desenhar(true);
  };
  const l = E.adversarios ?? [];
  return h('.cartao', null, h('h2', { style: 'margin-top:0' }, 'Colar o time de um adversário'),
    h('p.fraco', null, 'Abra o perfil dele no jogo, clique em cada Pokémon do time de PvP e em ', h('span.tecla', null, 'Copiar p/ ChatGPT'), '. Pode colar um de cada vez: o time vai completando.'),
    h('.advf', null, h('label', null, 'Nick', h('input', { value: ADV.nick, maxLength: 30, spellcheck: false, list: 'nicks', oninput: (e) => { ADV.nick = e.target.value; } })), h('datalist', { id: 'nicks' }, l.map((x) => h('option', { value: x.nick }))),
      h('label.colar', null, 'Fichas', h('textarea', { rows: 2, spellcheck: false, placeholder: 'Ctrl+V', oninput: (e) => { ADV.texto = e.target.value; }, onpaste: (e) => { const q = e.target; setTimeout(() => { ADV.texto = q.value; if (ADV.nick.trim()) guardar(); else recado('Agora escreva o nick dele e clique em Guardar.'); }, 0); } }, ADV.texto)), botao('Guardar', guardar, '.forte')),
    l.length ? h('.guardados', null, l.map((x) => h('.itemf', null, h('.fila', null, x.time.map((y) => h('span', { title: y.nome }, boneco(y.especie, y.shiny, '.peq')))), h('.meiof', null, h('b', null, x.nick), h('small', null, `${x.total} de 5${x.partidas ? `, você venceu ${x.vitorias} de ${x.partidas}` : ''}${x.temCasas ? '' : ', posição provável'}`)), h('.linha.dirb', null, x.total >= 3 ? botaoCartas(c, x.nick) : null, x.total >= 3 ? h('button', { onclick: () => marcarPosicao(x) }, 'Posição dele') : null, h('button.liso', { onclick: async () => { if (await perguntar(`Apagar o time de ${x.nick}?`, ['As partidas guardadas contra ele continuam.'], 'Apagar', '.perigo')) acao('advApagar', { nick: x.nick }); } }, 'Apagar')),
      rivalCartas === x.nick && !(c.rivais ?? []).some((y) => y.nick === x.nick) ? h('.painelb', null, painelRival(c, x.nick)) : null))) : null);
}
// Marcar no tabuleiro onde o adversário começa, como você viu na partida
async function marcarPosicao(x) {
  const r = await acao('rivalTime', { id: contaAtual(), nick: x.nick });
  if (!r) return;
  const casas = [...r.casas]; let sel = null; const d = $('#dlg');
  const time = () => r.cartas.map((y, i) => ({ id: i + 1, nome: y.nome, especie: y.especie, shiny: y.shiny, casa: casas[i], luta: true }));
  const ir = (i, k) => { const dono = casas.indexOf(k); if (dono >= 0 && dono !== i) casas[dono] = casas[i]; casas[i] = k; sel = null; pintarD(); };
  const pintarD = () => { d.replaceChildren(h('h1', null, `Onde ${x.nick} começa`), h('p.fraco', null, 'Vista do lado dele: a fileira de cima é a da frente, que encara você. Clique num Pokémon e depois na casa.'), tabuleiro(time(), {}, false, '', 'o seu lado', { sel, casa: (k, p) => { if (p && sel === p.id) { sel = null; pintarD(); } else if (sel) ir(sel - 1, k); else if (p) { sel = p.id; pintarD(); } }, soltar: (id, k) => ir(id - 1, k) }),
    h('.linha', null, h('button', { onclick: () => d.close() }, 'Cancelar'), h('button.forte', { onclick: async () => { d.close(); if (await acao('advPosicao', { nick: x.nick, casas })) { for (const k of rivaisVistos.keys()) if (k.endsWith(`:${x.nick}`)) rivaisVistos.delete(k); recado('Posição dele guardada.', 'pvp'); } } }, 'Guardar'))); pintarBonecos(); };
  d.oncancel = null; pintarD(); d.showModal();
}
function abaRivais(c) {
  const a = c.analise;
  return h('div', null, blocoAdversario(c), c.time.length ? [blocoRivais(c), blocoPorNivel(c), blocoIdeal(c)] : h('.vazio', null, 'Monte o seu time em Meu time para ver a sua chance contra cada um.'),
    a?.confrontos.some((x) => !/^Time comum/.test(x.nick)) ? h('div', null, h('h2', null, 'Contra quem você ganha e perde'), h('.rola', null, h('table', null, h('thead', null, h('tr', null, h('th', null, 'Adversário'), h('th', null, 'Time dele'), h('th.n', null, 'Sua chance hoje'), h('th', null, 'Última partida'), h('th', null, ''))), h('tbody', null, a.confrontos.filter((x) => x.time.length && !/^Time comum/.test(x.nick)).sort((x, y) => x.chance - y.chance).map((x) => [h('tr', null, h('td', null, x.nick, h('small', null, x.pontos ? `${I(x.pontos)} pontos` : '')), h('td', null, h('.fila', null, x.time.map((t) => h('span', { title: t.nome }, boneco(t.especie, t.shiny, '.peq')))), h('small', null, x.time.map((t) => t.nome).join(', ')), nivelDoTime(c, x.time)), h('td.n', null, h('span', { class: x.chance >= 0.55 ? 'bom' : x.chance <= 0.45 ? 'ruim' : '' }, pct(x.chance))), h('td', null, x.venci === null ? h('span.fraco', null, 'nunca') : x.venci ? 'ganhou' : 'perdeu', x.meus && x.meus < 5 ? h('small', null, `você lutou com ${x.meus}`) : null), h('td', null, botaoCartas(c, x.nick))), rivalCartas === x.nick && !(c.rivais ?? []).some((y) => y.nick === x.nick) ? h('tr.aberta', null, h('td', { colSpan: 5 }, painelRival(c, x.nick))) : null]))))) : null);
}

// ---- Testar um anúncio e comparar dois ----
const ANU = { texto: '', preco: '', moeda: 'orb', r: null };
const comp = { a: { texto: '', dono: '' }, b: { texto: '', dono: '' }, r: null };
function abaComparar(c) {
  const lado = (k, nome) => h('.cartao', null, h('label.colar', null, h('span', null, nome),
    h('textarea', { rows: 6, spellcheck: 'false', placeholder: 'Cole aqui a ficha copiada no jogo', oninput: (e) => { comp[k].texto = e.target.value; if (e.target.value.trim()) comp[k].dono = ''; } }, comp[k].texto)),
  h('label.colar', { style: 'margin-top:8px' }, h('span', null, 'ou um Pokémon seu'), h('select', { onchange: (e) => { comp[k].dono = e.target.value; if (e.target.value) comp[k].texto = ''; e.target.blur(); desenhar(true); } }, h('option', { value: '' }, 'escolher…'), (E.meusTodos ?? []).flatMap((k) => k.lista.map((p) => ({ ...p, conta: k.conta }))).map((p) => { const v = `${p.conta}:${p.id}`; return h('option', { value: v, selected: comp[k].dono === v }, `${p.nome} Nv ${I(p.nivel)} P${p.potencia}${p.shiny ? ' shiny' : ''} (${nomeConta(p.conta)})`); }))));
  const pega = (x) => { if (!x.dono) return { texto: x.texto }; const [conta, pokemonId] = x.dono.split(':').map(Number); return { conta, pokemonId }; };
  const ir = async () => {
    for (const [k, n] of [['a', 'primeiro'], ['b', 'segundo']]) if (!comp[k].dono && !comp[k].texto.trim()) { recado(`Falta o ${n} Pokémon.`, 'atencao'); return; }
    recado('Comparando. Leva menos de um minuto.');
    const r = await acao('comparar', { id: c.conta, a: pega(comp.a), b: pega(comp.b) });
    if (r) { comp.r = r; recado('Comparação pronta.', 'pvp'); desenhar(true); }
  };
  return h('div', null, blocoAnuncio(c), h('h2', null, 'Comparar dois Pokémon'), h('.dois', { style: 'margin:10px 0 16px' }, lado('a', 'Pokémon A'), lado('b', 'Pokémon B')), h('.linha', null, botao('Comparar', ir, '.forte'), comp.r ? h('button', { onclick: () => { comp.a = { texto: '', dono: '' }; comp.b = { texto: '', dono: '' }; comp.r = null; desenhar(true); } }, 'Limpar') : null), comp.r ? quadroComparar(comp.r) : null);
}
function quadroComparar(r) {
  const [A, B] = r.lados; const v = r.pvp;
  const linha = (rot, a, b, mostra, dica) => { const d = a === null || b === null || a === undefined || b === undefined ? 0 : a - b; const cel = (x, venceu) => h('td.n', { class: venceu ? 'venceu' : '' }, x === null || x === undefined ? '–' : mostra(x)); return h('tr', null, h('th', { scope: 'row', title: dica ?? null }, rot, dica ? h('small', null, dica) : null), cel(a, d > 0), cel(b, d < 0)); };
  const pve = [A.dano, B.dano];
  const nomeA = A.nome === B.nome ? `${A.nome} A` : A.nome; const nomeB = A.nome === B.nome ? `${B.nome} B` : B.nome;
  const frase = (rot, a, b, texto) => h('.cartao', null, h('.fraco', null, rot), h('b', null, Math.abs(a - b) < 1e-9 ? 'Empate' : a > b ? nomeA : nomeB), h('.fraco', null, texto));
  const bloco = (t, ls) => h('tbody', null, h('tr.titulo', null, h('th', { colSpan: 3 }, t)), ls);
  const S = [['hp', 'HP'], ['atk', 'Ataque'], ['def', 'Defesa'], ['spAtk', 'Ataque especial'], ['spDef', 'Defesa especial'], ['speed', 'Velocidade']];
  const vezes2 = Math.max(...pve) / Math.max(1, Math.min(...pve));
  return h('div', null,
    [A, B].flatMap((x, i) => x.avisos.length ? [h('.aviso', null, `${i ? nomeB : nomeA}: ficha ${x.avisos.join('; ')}.`)] : []),
    h('.numeros', null, frase('Mais forte no PvP', v.noTime ? v.noTime[0].chance : v.duelo, v.noTime ? v.noTime[1].chance : 1 - v.duelo, v.noTime ? `no seu time: ${pct(Math.max(v.noTime[0].chance, v.noTime[1].chance))} de vitórias contra ${pct(Math.min(v.noTime[0].chance, v.noTime[1].chance))}` : 'no duelo de um contra um'),
      frase('Bate mais no PvE', pve[0], pve[1], `${vezes2.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} vezes o dano do outro`)),
    h('.rola', null, h('table.versus', null, h('thead', null, h('tr', null, h('th', null, ''), h('th.n', null, nomeA, descr(A.ficha)), h('th.n', null, nomeB, descr(B.ficha)))),
      bloco('PvP', [linha('Alcance no tabuleiro', A.alcance, B.alcance, (x) => (x === 1 ? 'corpo a corpo' : `${x} casas`)), h('tr', null, h('th', { scope: 'row' }, 'Passiva'), [A, B].map((x) => h('td.n', null, x.passiva ?? 'nenhuma'))), linha('Duelo um contra um', v.duelo, 1 - v.duelo, pct), v.notas ? linha('Força contra seus adversários', v.notas[0], v.notas[1], (x) => `${n1(x)} de 10`) : null, v.noTime ? linha('Vitórias do seu time com ele', v.noTime[0].chance, v.noTime[1].chance, pct, `hoje: ${pct(v.hoje)}`) : null,
        v.noTime ? h('tr', null, h('th', { scope: 'row' }, 'Melhor lugar no time'), v.noTime.map((x) => h('td.n', null, x.sai ? `no lugar de ${x.sai}` : 'na vaga', x.ganho <= x.margem ? h('small', null, 'não melhora o time') : null))) : null]),
      bloco('PvE (hunts)', [
        linha('Dano por minuto', A.dano, B.dano, curto, 'contra o mesmo alvo'), linha('Quanto aguenta', A.resistencia, B.resistencia, curto, 'HP e defesas juntos')]),
      bloco('IVs e preço', [linha('IVs no lugar certo, dano', A.ivs?.pontosDano, B.ivs?.pontosDano, (x) => `${x} de 100`), linha('IVs no lugar certo, geral', A.ivs?.pontos, B.ivs?.pontos, (x) => `${x} de 100`),
        h('tr', null, h('th', { scope: 'row' }, 'Preço justo'), [A, B].map((x) => h('td.n', null, !x.preco ? '–' : null, x.preco?.gold.justo ? h('div', null, din(x.preco.gold.justo, 'gold')) : null, x.preco?.orb.justo ? h('div', null, din(x.preco.orb.justo, 'orb')) : null, x.preco && !x.preco.gold.justo && !x.preco.orb.justo ? 'sem vendas' : null)))]),
      bloco('Status no nível de agora', S.map(([k, n]) => linha(n, A.stats[k], B.stats[k], (x) => I(x)))))));
}

// Cola a ficha de um anúncio que está vendo no jogo
function blocoAnuncio(c) {
  const ir = async () => {
    if (!ANU.texto.trim()) { recado('Cole a ficha do anúncio.', 'atencao'); return; }
    recado('Avaliando. Leva menos de um minuto.');
    const r = await acao('testarAnuncio', { id: c.conta, texto: ANU.texto, preco: lerPreco(ANU.preco) ?? 0, moeda: ANU.moeda });
    if (r) { ANU.r = r; recado('Pronto.', 'pvp'); document.activeElement?.blur?.(); desenhar(true); }
  };
  const r = ANU.r;
  return h('.cartao', null, h('h2', { style: 'margin-top:0' }, 'Vale a pena comprar este?'),
    h('.anuncio', null, h('label.colar', null, 'Ficha do anúncio', h('textarea', { rows: 3, spellcheck: false, placeholder: 'No jogo, abra a ficha do Pokémon à venda, clique em Copiar p/ ChatGPT e cole aqui', oninput: (e) => { ANU.texto = e.target.value; } }, ANU.texto)),
      h('label', null, 'Preço pedido', h('.linha.junta', null, h('input', { value: ANU.preco, placeholder: 'ex.: 45 ou 30 mi', inputmode: 'decimal', oninput: (e) => { ANU.preco = e.target.value; }, onkeydown: (e) => { if (e.key === 'Enter') ir(); } }), h('select', { 'aria-label': 'Moeda', onchange: (e) => { ANU.moeda = e.target.value; } }, [['orb', 'gemas'], ['gold', 'coins']].map(([v, n]) => h('option', { value: v, selected: ANU.moeda === v }, n))))), botao('Avaliar', ir, '.forte')),
    r ? h('.verso.resposta', null, carta(r.carta), h('div', null, vereditos(r))) : null);
}
function vereditos(r) {
  const l = []; const b = r.compra; const m = r.time?.melhor;
  if (b && b.lucro !== null) l.push(h('p.frase', null, b.lucro > 0 && b.confianca !== 'baixa' ? h('b.bom', null, 'Dá lucro revendendo. ') : b.lucro > 0 ? h('b', null, 'Talvez dê lucro. ') : h('b.ruim', null, 'Não dá lucro revendendo. '), b.justo ? `O preço justo é ${dinc(b.justo, b.moeda)}${b.vender === 'orb' && b.moeda === 'gold' ? ', e rende mais vendendo em gemas' : ''}. Sobraria ${dinc(b.lucro, b.moeda)}, já sem a taxa e a diária.` : '', b.confianca === 'baixa' ? ' Há poucas vendas parecidas, então não confie muito.' : ''));
  else if (r.preco) l.push(h('p.frase', null, 'Preço justo: ', [r.preco.orb.justo ? din(r.preco.orb.justo, 'orb') : null, r.preco.orb.justo && r.preco.gold.justo ? ' ou ' : null, r.preco.gold.justo ? din(r.preco.gold.justo, 'gold') : null, !r.preco.orb.justo && !r.preco.gold.justo ? 'sem vendas parecidas' : null], '.'));
  if (r.time?.erro) l.push(h('p.fraco', null, r.time.erro));
  else if (m) l.push(h('p.frase', null, m.media > m.margem && m.media > 0.005 ? [h('b.bom', null, 'Melhora o seu time. '), `Vitórias de ${pct(r.time.atual)} para ${pct(m.chance)}${m.sai ? `, no lugar de ${m.sai}` : ', na vaga'}.`] : [h('b', null, 'Não melhora o seu time. '), `Hoje ele ganha ${pct(r.time.atual)}; com este, ${pct(m.chance)}.`], r.time.abaixoDoNivel ? ' Ainda está abaixo do nível 150 do Ranqueado.' : ''));
  else l.push(h('p.fraco', null, 'Monte o seu time em Meu time para saber se ele melhora o PvP.'));
  if (r.plano.vira) l.push(h('p', null, r.plano.frase));
  if (r.avisos.length) l.push(h('p.fraco', null, `A ficha veio ${r.avisos.join('; ')}.`));
  return l;
}
