// ---- Automações do jogo: o que pôr em cada uma ----
function telaAuto() {
  const g = E.auto;
  if (!g || g.conta !== contaAtual()) return h('.vazio', null, 'Abrindo…');
  const nome = nomeConta(g.conta);
  const bloco = (titulo, vip, resumo, corpo, onde) => h('.cartao.autoj', null, h('.linha.entre', null, h('h2', null, titulo), h('span.selo', { class: vip ? 'vip' : '' }, vip ? 'VIP' : 'grátis')), h('p', null, resumo), corpo, onde ? h('.ondeb', null, caminhoJogo(...onde)) : null);
  const fila = g.fila.length ? h('table.curta', null, h('thead', null, h('tr', null, h('th', null, 'Ordem'), h('th', null, 'Pokémon'), h('th.n', null, 'Hoje'), h('th.n', null, 'Alvo'), h('th', null, 'Porquê'))), h('tbody', null, g.fila.slice(0, 10).map((x, i) => h('tr', null, h('td', null, `${i + 1}º`), h('td', null, comBoneco(x.especie, x.shiny, x.nome)), h('td.n', null, I(x.nivel)), h('td.n', null, copiavel(x.plano.alvo, I(x.plano.alvo), 'Nível copiado')), h('td.fraco', null, x.plano.frase))))) : null;
  const upar = g.rodizio.length ? h('p', null, h('b', null, 'Para o time de PvP: '), g.rodizio.map((x, i) => [i ? '; ' : '', `${x.nome} até o nível `, copiavel(x.ate, I(x.ate), 'Nível copiado')]), '.') : null;
  return h('.larg', null, h('h1', null, `Automações do jogo em ${nome}`), h('p.fraco', null, 'São as únicas permitidas pelos Termos, e são do próprio PokeIdle. Aqui está o que pôr em cada uma. A luz roxa no painel do jogo quer dizer ligada e trabalhando; laranja, ligada mas parada.'),
    h('h2.grupot', null, 'Com o que você já colou aqui'),
    h('.autos', null,
      bloco('Radar do RMT', true, 'Avisa na hora quando alguém anuncia o que você procura e, com “Comprar sozinho”, compra até o preço máximo. São 5 buscas.', h('.linha', null, h('button.forte', { onclick: () => irPara('mercado', 'radar') }, g.radar ? `Ver as ${Math.min(5, g.radar)} buscas de hoje` : 'Achar as buscas de hoje')), ['Automações', 'Radar do RMT', 'Nova busca']),
      bloco('Vender no RMT', true, g.itens ? `Você marcou ${g.itens} ${g.itens === 1 ? 'item' : 'itens'}. O preço de cada um está pronto para copiar.` : 'Anuncia sozinho até 10 itens da mochila, pelo preço que você disser. Pokémon você anuncia na mão.', h('.linha', null, h('button', { class: g.itens ? '' : 'forte', onclick: () => irPara('mercado', 'vender') }, g.itens ? 'Ver os preços' : 'Escolher os itens')), ['Automações', 'Vender no RMT']),
      bloco('Rodízio PvP', true, g.formacoes && !g.formacoes.velha ? g.formacoes.modo.id === 'winrate' ? `Salve as ${g.formacoes.modo.usar} primeiras formações e escolha o jeito Winrate.` : 'Melhor deixar desligado: uma formação só é bem mais forte que as outras.' : 'Troca a formação depois de cada partida. Pede pelo menos duas salvas.', h('.linha', null, h('button', { class: g.formacoes ? '' : 'forte', onclick: () => irPara('pvp', 'formacoes') }, g.formacoes ? 'Ver as formações' : 'Montar as formações')), ['PvP', 'Equipe de PvP', 'Formações salvas']),
      h('.cartao.autoj.larga', null, h('.linha.entre', null, h('h2', null, 'XP da Casa e EXP Share'), h('span.selo.vip', null, 'VIP')), h('p', null, 'A fila é uma só para todas as casas, e quem chega ao nível que você pôs sai e dá lugar ao próximo. O primeiro entra na casa que dá mais XP. Pokémon do Depot vai para a Coleção antes.'), upar,
        fila ?? h('p.fraco', null, `Nenhuma ficha de ${nome} precisa de nível para evoluir ou ser anunciada. Cole as dos que você quer upar.`), h('.ondeb', null, caminhoJogo('Automações', 'XP da Casa')))),
    g.evoluir.length ? h('.aviso.ok', null, h('b', null, 'Já podem evoluir: '), juntar(g.evoluir.slice(0, 8).map((x) => `${x.nome} (${x.plano.vira.passos[0].pedra})`)), '.') : null,
    h('h2.grupot', null, 'As outras, para deixar ligadas'),
    h('.autos', null,
      bloco('Poção', false, 'Cura quem está em campo. 30% é o meio-termo; suba para 50% ou mais em hunt acima do seu nível, onde um golpe tira muita vida.'),
      bloco('Revive', false, 'Levanta quem desmaiou. A ordem em que você marca é a ordem de gasto: marque primeiro o comum.'),
      bloco('Voltar à hunt', false, 'Se o time inteiro cair, volta sozinho. Só com poção ou Revive na mochila.'),
      bloco('Auto Coleção', false, 'Guarda na captura quem passa nas suas regras. Lendário, Shiny e P4+ já vêm ligadas. Ligue também “Potencial de Nota” em 3,5: é o que o jogo pede para anunciar.', null, ['Market', 'Vender', 'Auto Coleção']),
      bloco('Repor itens', true, 'Compra pokebola, poção e Revive. Ponha um piso de Coins que ela nunca gasta e um teto do dia, que renova às 18:00.'),
      bloco('Auto Venda', true, 'Vende ao NPC quem iria para o Depot. Só ligue depois de acertar a Auto Coleção: o que foi vendido não volta.', null, ['Market', 'Vender']),
      bloco('Pokebola', true, '“Sem parar” para juntar Pokémon; “Até capturar” para caçar uma espécie só, sem gastar bola depois.'),
      bloco('Fila PvP', true, 'Volta para a fila depois de cada ranqueada. Deixe a melhor posição salva antes de ligar.'),
      bloco('Chocadeira', true, 'Põe outro ovo na vaga que abrir. O Ovo Shiny fica de fora.'),
      bloco('Torre Eterna e boss', true, 'O automático joga a subida do dia. A repetição do boss precisa ser ligada de novo quando o VIP renova.')));
}

// ---- Rotina: o que renova todo dia e toda semana, em todas as contas ----
const RT = { nome: '', quando: 'dia' };
const NOME_QUANDO = { dia: 'Todo dia, à meia-noite', virada: 'Todo dia, às 18:00', semana: 'Toda semana, no domingo', quarta: 'Toda quarta' };
function telaRotina() {
  const l = E.rotina ?? [];
  const nova = async () => { if (await acao('rotinaNova', RT)) { RT.nome = ''; document.activeElement?.blur?.(); desenhar(true); } };
  return h('.larg', null, h('h1', null, 'Rotina'), h('p.fraco', null, 'Marque o que já fez em cada conta. As marcas somem sozinhas quando o jogo renova, no horário de Brasília.'),
    ['dia', 'virada', 'semana', 'quarta'].map((q) => { const d = l.filter((x) => x.quando === q); return d.length ? h('div', null, h('.linha.entre', { style: 'margin-top:20px' }, h('h2', { style: 'margin:0' }, NOME_QUANDO[q]), h('span.fraco', null, `renova em ${falta(d[0].fim - Date.now())}`)),
      h('.rola', null, h('table.rotina', null, h('thead', null, h('tr', null, h('th', null, ''), E.contas.map((c) => h('th.c', null, c.nome)))), h('tbody', null, d.map((x) => h('tr', null, h('td', null, h('b', null, x.nome), x.texto ? h('small', null, x.texto) : null, x.meu ? h('button.liso', { onclick: () => acao('rotinaApagar', { id: x.id }) }, 'apagar') : null), E.contas.map((c) => h('td.c', null, h('input.marca', { type: 'checkbox', 'aria-label': `${x.nome} em ${c.nome}`, checked: x.feito[c.id], onchange: (e) => acao('rotinaMarcar', { conta: c.id, id: x.id, on: e.target.checked }) }))))))))) : null; }),
    h('.cartao', { style: 'margin-top:22px' }, h('b', null, 'Seu próprio lembrete'), h('form.linha', { style: 'margin-top:8px', onsubmit: (e) => { e.preventDefault(); nova(); } }, h('input', { type: 'text', value: RT.nome, maxLength: 60, placeholder: 'ex.: trocar o Pokémon da casa', 'aria-label': 'Lembrete', oninput: (e) => { RT.nome = e.target.value; } }), h('select', { 'aria-label': 'Quando renova', onchange: (e) => { RT.quando = e.target.value; } }, ['dia', 'virada', 'semana'].map((q) => h('option', { value: q, selected: RT.quando === q }, NOME_QUANDO[q]))), h('button', { type: 'submit' }, 'Adicionar'))));
}
