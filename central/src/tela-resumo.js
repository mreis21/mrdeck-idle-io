// ---- Resumo: como cada conta está, o lucro e o que aconteceu ----
const FRESCO = 12 * 3600e3; // preços com mais de meio dia pedem atualização
const idadeDosPrecos = () => (E.dados.ate ? Date.now() - Math.max(E.dados.ate, E.dados.itensAte ?? 0) : null);
const caminhoJogo = (...partes) => h('span.trilhaj', null, partes.map((p, i) => [i ? h('span.seta', { 'aria-hidden': 'true' }, '›') : null, h('span.tecla', null, p)]));
const ondeBaixar = () => caminhoJogo('RMT', 'Tabela de preços', 'Exportar planilha');

// Um arquivo solto, escolhido ou colado
async function receberTexto(texto, nome = '') {
  if (!String(texto).trim()) return null;
  recado(nome ? `Lendo ${nome}…` : 'Lendo o que você colou…');
  const r = await acao('receber', { texto });
  if (!r) return null;
  if (r.tipo === 'planilha') recado(`${I(r.lidas)} vendas na planilha, ${r.novas ? `${I(r.novas)} novas` : 'nenhuma nova'}.${r.minhas ? ` ${I(r.minhas)} ${r.minhas === 1 ? 'negócio é seu' : 'negócios são seus'}.` : ''}`, 'venda');
  else if (pagina === 'mercado') { colado = texto; precificado = r.preco; recado(`Preço de ${r.preco.nome} pronto.`, 'venda'); irPara('mercado', 'precificador'); } else if (pagina === 'pvp') { ANU.texto = texto; irPara('pvp', 'comparar'); }
  return r;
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
  if (id === null) return { cls: 'ruim', titulo: 'Sem preços ainda' };
  return { cls: id < FRESCO ? 'bom' : 'ruim', titulo: `Preços de ${quando(Math.max(d.ate, d.itensAte ?? 0))}`, texto: `${I(d.pokemon)} vendas de Pokémons e ${I(d.itens)} de itens guardadas.` };
}
const daqui = (t) => { const s = Math.round((t - Date.now()) / 60e3); return s <= 0 ? 'agora' : s < 60 ? `em ${s} min` : `em ${Math.round(s / 60)} h`; };

function cartaoDaConta(q) {
  const c = E.contas.find((x) => x.id === q.conta); const f = q.formacao;
  const lin = (rot, v, onde) => h('.lin', null, h('span.fraco', null, rot), h('span', null, v), onde ? h('button.liso', { onclick: () => { trocarConta(c.id); irPara(...onde); } }, 'abrir') : null);
  const linCont = (rot, n, det, ver) => h('.lin', null, h('span.fraco', null, rot), h('span', null, n ? [h('b.bom', null, `${I(n)} ${n === 1 ? 'Pokémon' : 'Pokémons'}`), det ? h('small.fraco.detc', null, det) : null] : 'nenhum agora'), n ? h('button.liso', { 'aria-label': `Ver quem dá para ${rot.toLowerCase()} em ${c.nome}`, onclick: () => { trocarConta(c.id); Object.assign(FM, { ver, busca: '', tipo: '', mostrar: 60 }); irPara('mercado', 'meus'); } }, 'ver') : null);
  return h('.cartao.conta4', { class: c.conectada ? '' : 'fora' }, h('.linha.entre', null, h('b.nomec4', null, h('span.ponto', { class: c.conectada ? 'on' : '' }), c.nome), h('span.fraco', null, c.conectada ? `nível ${I(c.nivel ?? 0)}` : 'esperando o jogo')),
    h('.bolso', null, h('span.moeda', null, c.gold === null ? '– coins' : `${curto(c.gold)} coins`), h('span.gema', null, c.orbs === null ? '– gemas' : `${I(c.orbs)} gemas`)),
    lin('PvP', f ? [h('b', { class: f.hoje !== null && f.chance - f.hoje >= 0.02 ? 'bom' : '' }, pct(f.chance)), f.hoje !== null && f.chance - f.hoje >= 0.02 ? ` com a 1ª posição, hoje ${pct(f.hoje)}` : ' no treino, com a 1ª posição'] : c.noTime ? `5 posições ${daqui(q.proxima)}` : 'esperando o seu time', ['pvp', 'formacoes']),
    lin('Equipe', q.fazer ? h('b.bom', null, `${I(q.fazer)} ${q.fazer === 1 ? 'coisa' : 'coisas'} para fazer`) : q.subindo.length ? [h('.fila', null, q.subindo.map((p) => h('span', { title: `${p.nome}, nível ${I(p.nivel)}${p.alvo ? ` de ${I(p.alvo)}` : ''}` }, boneco(p.especie, p.shiny, '.peq')))), 'subindo'] : 'em dia', ['auto', 'equipe']),
    linCont('Evoluir', q.conta4.evoluir, q.conta4.evoluir ? q.conta4.pedra ? `${I(q.conta4.pedra)} já com a pedra` : 'falta a pedra' : '', 'evoluir'), linCont('Vender', q.conta4.vender, 'dá para anunciar', 'pronto'));
}
// O total das contas, numa linha
function somaDasContas(l) {
  const t = (k) => l.reduce((s, q) => s + q.conta4[k], 0); const e = t('evoluir'); const v = t('vender');
  return e || v ? h('p.somac', null, `${l.length > 1 ? `Nas ${l.length} contas` : 'Nesta conta'}: `, h('b.bom', null, I(e)), ` ${e === 1 ? 'Pokémon pode' : 'Pokémons podem'} evoluir e `, h('b.bom', null, I(v)), ` ${v === 1 ? 'pode ser vendido' : 'podem ser vendidos'}. Quem mexe no jogo é você.`) : null;
}
function abaResumo() {
  const H = E.historico; const m = E.dados; const p = estadoDosPrecos();
  if (!H || !E.quadro) return h('.vazio', null, 'Abrindo…');
  return h('div', null,
    h('.linha.entre', null, h('div', null, h('h1', null, 'Resumo'), h('p.fraco', null, 'As contas são lidas sozinhas enquanto o jogo roda aqui no programa.')), h('.linha', null, h('span.selo', { class: p.cls, title: p.texto ?? '' }, p.titulo), h('button', { onclick: seletorDeArquivo }, 'Trazer planilha de preços'))),
    somaDasContas(E.quadro),
    h('.contas4', null, E.quadro.map(cartaoDaConta)),
    E.avisos?.length ? h('div', null, h('h2', null, 'Últimos avisos'), h('.cartao.avisosl', null, E.avisos.map((a) => h('.lin', null, h('span.fraco.quandoa', null, quando(a.em)), h('span', { class: a.tipo === 'erro' ? 'ruim' : '' }, a.texto))))) : null,
    h('h2', null, 'Lucro de revenda'), periodosDeLucro(H, m),
    p.cls === 'ruim' ? h('.aviso', null, h('b', null, `${p.titulo}. `), 'Para atualizar, abra no jogo ', ondeBaixar(), '. Baixando por aqui, a planilha entra sozinha.') : null);
}
