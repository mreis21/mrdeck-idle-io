// ---- Início: o que falta fazer, como abastecer o programa e o dia de hoje ----
const FRESCO = 12 * 3600e3; // preços com mais de meio dia pedem planilha nova
const idadeDosPrecos = () => (E.dados.ate ? Date.now() - Math.max(E.dados.ate, E.dados.itensAte ?? 0) : null);
const passoComo = (n, titulo, ...corpo) => h('li.como', null, h('span.num', null, String(n)), h('div', null, h('b', null, titulo), h('p', null, corpo)));
const caminhoJogo = (...partes) => h('span.trilhaj', null, partes.map((p, i) => [i ? h('span.seta', { 'aria-hidden': 'true' }, '›') : null, h('span.tecla', null, p)]));

// Entrada de tudo: arquivo solto, arquivo escolhido ou Ctrl+V em qualquer lugar
async function receberTexto(texto, nome = '') {
  if (!String(texto).trim()) return null;
  recado(nome ? `Lendo ${nome}…` : 'Lendo o que você colou…');
  const r = await acao('receber', { texto, conta: contaAtual() });
  if (!r) return null;
  if (r.tipo === 'planilha') recado(`${I(r.lidas)} vendas na planilha, ${r.novas ? `${I(r.novas)} novas` : 'nenhuma nova'}.${r.minhas ? ` ${I(r.minhas)} ${r.minhas === 1 ? 'negócio é seu' : 'negócios são seus'} e já ${r.minhas === 1 ? 'entrou' : 'entraram'} no Lucro.` : ''}`, 'venda');
  else contarFichas(r);
  return r;
}
function contarFichas(r) {
  const quem = nomeConta(contaAtual());
  const l = [...r.novos, ...r.mudados];
  const nomes = l.length > 3 ? `${l.slice(0, 3).join(', ')} e mais ${l.length - 3}` : l.join(', ');
  recado(r.novos.length ? `${nomes} ${l.length === 1 ? 'guardado' : 'guardados'} em ${quem}.${r.erros.length ? ` ${r.erros[0]}` : ''}` : `${nomes}: ficha atualizada em ${quem}.${r.erros.length ? ` ${r.erros[0]}` : ''}`, r.erros.length ? 'atencao' : 'pvp');
}
async function lerArquivos(arquivos) {
  for (const f of arquivos) {
    if (f.size > 30e6) { recado(`${f.name} é grande demais para ser a planilha de preços.`, 'erro'); continue; }
    const b = await f.arrayBuffer(); let t;
    try { t = new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { t = new TextDecoder('windows-1252').decode(b); } // salva de novo pelo Excel
    await receberTexto(t, f.name);
  }
}
const seletorDeArquivo = () => { const i = h('input', { type: 'file', accept: '.csv,.txt,text/csv,text/plain', multiple: true, onchange: () => lerArquivos([...i.files]) }); i.click(); };

function estadoDosPrecos() {
  const id = idadeDosPrecos(); const d = E.dados;
  if (id === null) return { cls: 'ruim', titulo: 'Sem preços ainda', texto: 'Baixe a primeira planilha no jogo e solte aqui.' };
  const total = `${I(d.pokemon)} vendas de Pokémon e ${I(d.itens)} de itens guardadas`;
  return id < FRESCO ? { cls: 'bom', titulo: `Preços de ${quando(Math.max(d.ate, d.itensAte ?? 0))}`, texto: `${total}.` } : { cls: 'ruim', titulo: `Preços de ${quando(Math.max(d.ate, d.itensAte ?? 0))}`, texto: `${total}. Está na hora de uma planilha nova.` };
}
const ondeBaixar = () => caminhoJogo('RMT', 'Tabela de preços', 'aba Pokemon', 'Exportar planilha');

function telaInicio() {
  const p = estadoDosPrecos();
  const vazias = E.contas.filter((c) => !c.total);
  const semTime = E.contas.filter((c) => c.total && !c.noTime);
  const contaCheia = E.contas.find((c) => c.noTime);
  const cartaoAcao = (cls, titulo, texto, botoes) => h('.cartao.acao', { class: cls }, h('h2', null, titulo), h('p', null, texto), h('.linha', null, botoes));
  const novo = p.cls === 'ruim' && !E.dados.ate && vazias.length === E.contas.length;
  return h('.larg', null,
    h('.linha.entre.capa', null, h('div', null, h('h1', null, novo ? 'Bem-vindo ao MRdeck' : 'O que fazer agora'), h('p.fraco', null, 'O MRdeck é um conselheiro: ele faz as contas, você configura no jogo. Ele não abre, não lê e não clica em nada do PokeIdle.')),
      h('button.forte.grandao', { onclick: () => programa('jogo') }, 'Abrir o jogo no navegador')),
    E.contas.length === 1 && E.contas[0].nome === 'Minha conta' ? h('.aviso', null, h('.linha.entre', null, h('span', null, 'Diga o nick da sua conta no jogo: é ele que liga as suas compras e vendas ao quadro de Lucro.'), h('button', { onclick: () => editarConta(E.contas[0]) }, 'Pôr o nick'))) : null,
    h('.acoes', null,
      cartaoAcao(p.cls, p.titulo, p.texto, [h('button.forte', { onclick: seletorDeArquivo }, 'Escolher planilha'), E.dados.ate ? h('button', { onclick: () => irPara('mercado', 'radar') }, 'O que comprar') : null]),
      cartaoAcao(vazias.length === E.contas.length ? 'ruim' : vazias.length ? '' : 'bom', vazias.length === E.contas.length ? 'Nenhum Pokémon ainda' : `${I(E.contas.reduce((s, c) => s + c.total, 0))} Pokémon em ${E.contas.length - vazias.length} ${E.contas.length - vazias.length === 1 ? 'conta' : 'contas'}`,
        vazias.length ? `Falta colar os de ${juntar(vazias.map((c) => c.nome))}.` : 'Subiu de nível ou evoluiu? Cole a ficha de novo e ela se atualiza.', [h('button', { class: vazias.length === E.contas.length ? 'forte' : '', onclick: () => { if (vazias[0]) trocarConta(vazias[0].id); irPara('meus'); } }, 'Colar fichas')]),
      cartaoAcao(contaCheia ? 'bom' : '', contaCheia ? 'Time de PvP montado' : 'Monte o time de PvP', contaCheia ? `Veja a posição e as formações para salvar no Rodízio do jogo.${semTime.length ? ` Falta montar o de ${juntar(semTime.map((c) => c.nome))}.` : ''}` : 'Com cinco fichas coladas, ele acha a melhor posição e as formações do Rodízio.', [h('button', { onclick: () => { const alvo = E.contas.find((c) => c.noTime) ?? E.contas.find((c) => c.total); if (alvo) trocarConta(alvo.id); irPara('pvp', contaCheia ? 'formacoes' : 'time'); } }, contaCheia ? 'Ver formações' : 'Montar o time')])),
    h('h2', null, 'Como abastecer o MRdeck'),
    h('ol.passosc', null,
      passoComo(1, 'Preços, uma vez por dia', 'No jogo: ', ondeBaixar(), '. Ele deixa baixar uma por hora. Arraste o arquivo para esta janela, em qualquer tela.'),
      passoComo(2, 'Seus Pokémon, quando mudarem', 'Abra a ficha dele no jogo e clique em ', h('span.tecla', null, 'Copiar p/ ChatGPT'), '. Volte aqui e aperte ', h('span.tecla', null, 'Ctrl+V'), ': ele entra na conta que está marcada à esquerda.'),
      passoComo(3, 'Leve a resposta para o jogo', 'Em ', h('button.liso', { onclick: () => irPara('auto') }, 'Automações do jogo'), ' está o que pôr em cada uma: Radar, Vender no RMT, XP da Casa, EXP Share e Rodízio PvP.')),
    blocoHoje(),
    h('details.explica', null, h('summary', null, 'Por que o MRdeck mudou'),
      h('p', null, 'Desde 27/12/2026 os Termos do PokeIdle proíbem qualquer programa de fora que jogue, clique, negocie ou mande comandos no seu lugar, com suspensão e banimento. O Sniper, a compra e venda sozinhas, o ajuste do PvP, a casa, o resgate das lives e o ranking saíram do programa.'),
      h('p', null, 'Ficou o que é conta e conselho. A planilha e a ficha são copiadas por você, com os botões que o próprio jogo oferece. Para usar suas quatro contas ao mesmo tempo, o jogo tem a página oficial ', h('b', null, 'pokeidle.io/multi'), ', que o botão lá em cima abre.')));
}
// A rotina do dia, só da conta marcada
function blocoHoje() {
  const l = (E.rotina ?? []).filter((x) => x.quando !== 'quarta' || new Date().getDay() === 3);
  if (!l.length) return null;
  const c = contaAtual();
  const feitos = l.filter((x) => x.feito[c]).length;
  return h('div', null, h('.linha.entre', { style: 'margin-top:26px' }, h('h2', { style: 'margin:0' }, `Hoje em ${nomeConta(c)}: ${feitos} de ${l.length}`), h('button.liso', { onclick: () => irPara('rotina') }, 'Ver todas as contas')),
    h('.tarefas', null, l.map((x) => h('label.tarefa', { class: x.feito[c] ? 'feita' : '' }, h('input', { type: 'checkbox', checked: x.feito[c], onchange: (e) => acao('rotinaMarcar', { conta: c, id: x.id, on: e.target.checked }) }), h('span', null, h('b', null, x.nome), h('small', null, `renova em ${falta(x.fim - Date.now())}`))))));
}
