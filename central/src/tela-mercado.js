// ---- Mercado: o que pôr no Radar, por quanto vender, precificador, lucro e preços ----
const semVendas = () => h('.cartao.convite', null, h('h2', null, 'Primeiro, a planilha de preços'), h('p', null, 'Tudo aqui sai das vendas de verdade do jogo. Baixe a planilha e solte o arquivo nesta janela: ', ondeBaixar()), h('.linha', null, h('button.forte', { onclick: seletorDeArquivo }, 'Escolher a planilha')));
const frescor = () => { const p = estadoDosPrecos(); return p.cls === 'ruim' ? h('.aviso', null, h('.linha.entre', null, h('span', null, h('b', null, `${p.titulo}. `), 'O mercado muda rápido: baixe uma planilha nova antes de decidir.'), h('button', { onclick: seletorDeArquivo }, 'Escolher a planilha'))) : null; };

// ---- O que comprar ----
const OP = { r: null, pedindo: false, versao: null, todas: false };
const chaveOp = () => [E.dados.pokemon, E.dados.itens, E.dados.ate, E.cfg.margem, E.cfg.limGold, E.cfg.limOrb].join('|');
async function lerOportunidades() {
  if (OP.pedindo || OP.versao === chaveOp()) return;
  OP.pedindo = true; const v = chaveOp();
  const r = await mandar('oportunidades');
  OP.pedindo = false; OP.versao = v; OP.r = r?.r ?? null; OP.erro = r?.erro ?? null;
  desenhar(true);
}
const nomeBusca = (x) => `${x.nome}${x.shiny ? ' shiny' : x.p5 ? ' P5' : ''}`;
function cartaoBusca(x, i) {
  const m = x.moeda; const linha = (rot, v) => [h('dt', null, rot), h('dd', null, v)];
  return h('.cartao.busca', null, h('.linha.nomeb', null, h('span.num', null, String(i + 1)), x.e ? boneco(x.e, x.shiny) : null, h('b', null, nomeBusca(x))),
    h('dl', null, x.tipo === 'item' ? linha('Item', copiavel(x.nome, x.nome, 'Nome copiado')) : [linha('Espécie', copiavel(x.nome, x.nome, 'Nome copiado')), linha('Nível mínimo', copiavel(x.nivelMin, I(x.nivelMin), 'Nível copiado')), linha('Nota mínima', x.notaMin.toLocaleString('pt-BR', { minimumFractionDigits: 1 })), x.p5 ? linha('Marque', 'Apenas P5') : x.shiny ? linha('Marque', 'Só shiny') : null],
      linha(x.tipo === 'item' ? 'Preço máximo por unidade' : 'Preço máximo', copiavel(x.max, dinc(x.max, m), 'Preço copiado')), linha('Quantos comprar', String(x.quantos))),
    h('p.porque', null, `Nas vendas guardadas apareceram ${I(x.vezes)} assim, ${x.porDia >= 1.5 ? `perto de ${I(x.porDia)} por dia` : 'mais ou menos uma por dia'}. `, h('b.bom', null, `${I(x.certos)} dariam lucro`), `: em média ${dinc(x.lucro, m)} (${Math.round(x.retorno * 100)}%)${x.vender === 'orb' && m === 'gold' ? ', vendendo em gemas' : ''}.`));
}
function abaRadar() {
  if (!E.dados.pokemon) return h('div', null, h('h1', null, 'O que comprar'), semVendas());
  lerOportunidades();
  const r = OP.r;
  const campo = (rot, k, v, ler) => h('label', null, rot, h('input', { value: v, inputmode: 'decimal', onchange: async (e) => { const n = ler(e.target.value); e.target.blur(); if (n === null) { recado('Não entendi o número. Pode escrever 50 mi ou 50.000.000.', 'atencao'); desenhar(true); return; } await acao('mercadoCfg', { [k]: n }); } }));
  const top = r?.lista.slice(0, 5) ?? []; const resto = r?.lista.slice(5) ?? [];
  return h('div', null, h('h1', null, 'O que comprar'), h('p.fraco', null, 'Cinco buscas para pôr no Radar do RMT, a automação do próprio jogo. Cada uma foi testada nas vendas que já aconteceram: só entra a que daria lucro na revenda, já sem a taxa.'),
    frescor(),
    h('.campos.tresc', null, campo('Pagar no máximo, em coins', 'limGold', curto(E.cfg.limGold), (v) => lerPreco(v)), campo('Pagar no máximo, em gemas', 'limOrb', I(E.cfg.limOrb), (v) => lerPreco(v)), campo('Lucro mínimo, em %', 'margem', String(E.cfg.margem), (v) => { const n = Number(String(v).replace(',', '.').replace(/[^\d.]/g, '')); return Number.isFinite(n) ? n : null; })),
    !r ? OP.erro ? h('.aviso.ruim', null, OP.erro) : h('.esperando', null, h('span.gira'), `Testando as buscas nas vendas guardadas${E.ocupado?.pct ? `: ${E.ocupado.pct}%` : '…'}`)
      : !top.length ? h('.vazio', null, 'Nenhuma busca passou no teste com esses limites. Aumente quanto você paga, diminua o lucro mínimo ou traga mais planilhas.')
        : [h('.buscas', null, top.map(cartaoBusca)),
          h('.cartao.guia', null, h('b', null, 'Onde pôr: '), caminhoJogo('Automações', 'Radar do RMT', 'Nova busca'), h('p', null, 'Preencha os campos acima e salve. Com “Comprar sozinho” ligado na busca, o jogo entra no sorteio por você, pagando até o preço máximo. São 5 buscas por conta, e o Radar é do VIP. Pedra comprada fica presa à conta, então nenhuma aparece aqui.')),
          resto.length ? h('div', null, h('h2', null, `Outras ${I(resto.length)} que passaram no teste`), h('.rola', null, h('table', null, h('thead', null, h('tr', null, h('th', null, 'Busca'), h('th.n', null, 'Nível mín.'), h('th.n', null, 'Nota mín.'), h('th.n', null, 'Preço máximo'), h('th.n', null, 'Apareceram'), h('th.n', null, 'Dariam lucro'), h('th.n', null, 'Lucro médio'))),
            h('tbody', null, resto.map((x) => h('tr', null, h('td', null, x.e ? comBoneco(x.e, x.shiny, nomeBusca(x)) : x.nome), h('td.n', null, x.nivelMin ? I(x.nivelMin) : '–'), h('td.n', null, x.notaMin ? x.notaMin.toLocaleString('pt-BR', { minimumFractionDigits: 1 }) : '–'), h('td.n', null, copiavel(x.max, dinc(x.max, x.moeda), 'Preço copiado')), h('td.n', null, I(x.vezes)), h('td.n', null, `${I(x.certos)}`), h('td.n', null, h('span.bom', null, `${dinc(x.lucro, x.moeda)}`), h('small', null, `${Math.round(x.retorno * 100)}%${x.vender === 'orb' && x.moeda === 'gold' ? ', em gemas' : ''}`)))))))) : null,
          h('p.fraco.rodape', null, `Teste feito em ${I(r.vendas)} vendas de ${r.dias < 1.5 ? `${I(r.dias * 24)} horas` : `${n1(r.dias)} dias`}. A revenda usa o preço de quem vende rápido, com dois dias de anúncio. O passado não garante o próximo: outros jogadores entram no mesmo sorteio e os preços mudam.`)]);
}

// ---- Por quanto vender ----
const VD = { todos: false };
const chipMelhor = (m) => (m ? h('span.selo', { class: 'bom' }, m === 'orb' ? 'melhor em gemas' : 'melhor em coins') : null);
function abaVender() {
  if (!E.dados.pokemon && !E.dados.itens) return h('div', null, h('h1', null, 'Por quanto vender'), semVendas());
  const itens = E.itens ?? []; const meus = E.meusItens ?? {};
  const k = E.vender?.find((x) => x.conta === contaAtual()) ?? { lista: [] };
  const l = [...k.lista].sort((a, b) => valorDe(b.preco) - valorDe(a.preco));
  pedirCartas(contaAtual(), l.slice(0, 40).map((x) => x.id));
  const escolhidos = itens.filter((x) => x.nome in meus);
  const ver = VD.todos ? itens : itens.slice(0, 14);
  const guardar = (x) => h('input', { inputmode: 'numeric', 'aria-label': `Guardar quantos ${x.nome}`, value: String(meus[x.nome] ?? 0), style: 'width:80px', onchange: (e) => { const n = Number(e.target.value.replace(/\D/g, '')) || 0; e.target.blur(); acao('itemGuardar', { nome: x.nome, guardar: n }); } });
  const precoI = (x, m) => (x[m].justo ? h('span', null, copiavel(x[m].justo, dinc(x[m].justo, m), 'Preço copiado'), h('small', null, `logo: ${dinc(x[m].logo, m)}`)) : h('span.fraco', null, '–'));
  return h('div', null, h('h1', null, 'Por quanto vender'), h('p.fraco', null, 'Preço pelas vendas mais novas. Clique num preço para copiar e cole no jogo.'), frescor(),
    h('h2', null, 'Itens da automação Vender no RMT'),
    escolhidos.length ? h('.cartao.guia', null, h('b', null, 'Onde pôr: '), caminhoJogo('Automações', 'Vender no RMT'), h('table.curta', null, h('thead', null, h('tr', null, h('th', null, 'Item'), h('th.n', null, 'Preço por unidade'), h('th.n', null, 'Guardar'))), h('tbody', null, escolhidos.map((x) => h('tr', null, h('td', null, x.nome), h('td.n', null, x.melhor ? copiavel(x[x.melhor].justo, dinc(x[x.melhor].justo, x.melhor), 'Preço copiado') : '–'), h('td.n', null, I(meus[x.nome])))))), h('p.fraco', null, 'O jogo anuncia sozinho o que passar do que você guarda, até 10 itens. É do VIP.')) : h('p', null, 'Marque abaixo os itens que você costuma juntar (até 10). Aqui sai a lista pronta para a automação.'),
    h('.rola', null, h('table', null, h('thead', null, h('tr', null, h('th', null, 'Vender'), h('th', null, 'Item'), h('th.n', null, 'Em coins'), h('th.n', null, 'Em gemas'), h('th', null, ''), h('th.n', null, 'Vendidos em 24 h'), h('th', null, 'Guardar'))),
      h('tbody', null, ver.map((x) => h('tr', { class: x.nome in meus ? 'marcada' : '' }, h('td', null, h('input.marca', { type: 'checkbox', 'aria-label': `Vender ${x.nome}`, checked: x.nome in meus, onchange: async (e) => { await acao('itemGuardar', { nome: x.nome, guardar: e.target.checked ? 0 : null }); } })), h('td', null, h('b', null, x.nome), x.pedra ? h('small', null, 'pedra') : null), h('td.n', null, precoI(x, 'gold')), h('td.n', null, precoI(x, 'orb')), h('td', null, chipMelhor(x.melhor)), h('td.n', null, I(x.gold.dia + x.orb.dia)), h('td', null, x.nome in meus ? guardar(x) : null)))))),
    h('p.fraco.rodape', null, '“Logo” é o preço de quem quer vender rápido. Pedra comprada no mercado fica presa à conta: só dá para vender a que você achou.'),
    itens.length > ver.length ? h('.linha', { style: 'margin-top:10px' }, h('button', { onclick: () => { VD.todos = true; desenhar(true); } }, `Mostrar os ${I(itens.length)} itens`)) : null,
    h('h2', null, `Pokémon de ${nomeConta(contaAtual())} que podem ser anunciados`),
    l.length ? h('.aptosl.esq', null, l.slice(0, 40).map((x) => h('.apto', null, carta(cartasProntas.get(chaveCarta(contaAtual(), x.id)) ?? null, { conta: contaAtual() }),
      h('.base', null, ['orb', 'gold'].map((m) => (x.preco?.[m]?.justo ? h('.linhap', null, copiavel(x.preco[m].justo, dinc(x.preco[m].justo, m), 'Preço copiado'), h('small.fraco', null, `recebe ${m === 'orb' ? I(x.preco[m].recebe) : curto(x.preco[m].recebe)}`)) : null)), chipMelhor(x.preco?.melhor), x.preco?.melhor ? h('small', { class: CONF[x.preco[x.preco.melhor].confianca][0] || 'fraco' }, CONF[x.preco[x.preco.melhor].confianca][1]) : h('small.fraco', null, 'sem vendas parecidas'), x.vira && x.vira.nota > x.nota ? h('small.dicaap', null, `ainda vira ${x.vira.nome}`) : null))))
      : h('.vazio', null, 'Nenhum fora do time com nível 50 e nota 3,5. Cole as fichas dos que você quer vender em Meus Pokémon.'),
    h('p.fraco', null, 'O jogo aceita até 10 Pokémon anunciados por conta e cobra 100 mil coins por dia de cada um. Shiny só se vende em gemas.'));
}
const valorDe = (p) => (!p?.melhor ? -1 : p.melhor === 'orb' ? p.orb.justo * (E.dados.cambio ?? 1e6) : p.gold.justo);

// ---- Precificador ----
let ficha = { nome: '', nivel: '100', nota: '', potencia: '1', refino: '0', shiny: false, tmElemental: false, tmAoe: false, qualidade: '', ivs: {} };
let colado = '';
let precificado = null;
async function precificarTexto() {
  if (!colado.trim()) { recado('Cole primeiro a ficha do Pokémon.', 'atencao'); return; }
  const r = await acao('precificar', { texto: colado });
  if (!r) return;
  const f = r.ficha; const v = (x) => (x === null || x === undefined ? '' : String(x).replace('.', ','));
  ficha = { nome: r.nome, nivel: String(f.level), nota: v(Math.round(f.nota * 1000) / 1000), potencia: String(f.potencia ?? 1), refino: String(f.refinoTotal || 0), shiny: !!f.shiny, tmElemental: !!f.tmElemental, tmAoe: !!f.tmAoe, qualidade: v(f.quality), ivs: { ...f.ivs } };
  precificado = r;
  recado(`Preço de ${r.nome} pronto.`);
  document.activeElement?.blur?.();
  desenhar(true);
}
async function precificar() {
  const e = acharEspecie(ficha.nome);
  if (!e) { recado('Escolha um Pokémon da lista.', 'atencao'); return; }
  const num = (v) => String(v).trim().replace(/\.(?=\d{3}\b)/g, '').replace(',', '.');
  const r = await acao('precificar', { ...ficha, especie: e[0], nivel: num(ficha.nivel), nota: String(ficha.nota).trim().replace(',', '.'), refino: num(ficha.refino), qualidade: String(ficha.qualidade).trim().replace(',', '.') });
  if (r) { precificado = r; recado(`Preço de ${r.nome} pronto.`); desenhar(true); }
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
  return h('div', null, h('h1', null, 'Precificador'), E.dados.pokemon ? frescor() : semVendas(), h('p.fraco', null, 'Cole a ficha de um Pokémon, ou descreva ele, e veja quanto vale pelas vendas de verdade do jogo. Ele não precisa ser seu nem estar à venda.'), listaDeEspecies(),
    h('label.colar', null, 'Ficha copiada do jogo', h('textarea', { rows: 4, spellcheck: false, placeholder: 'Cole aqui (Ctrl+V). O preço sai sozinho.', oninput: (e) => { colado = e.target.value; }, onpaste: (e) => { const t = e.target; setTimeout(() => { colado = t.value; if (/n[íi]vel/i.test(colado)) precificarTexto(); }, 0); }, onfocus: (e) => e.target.select() }, colado)),
    h('.linha', { style: 'margin:10px 0 18px' }, botao('Ler ficha', precificarTexto, '.forte'), h('button', { onclick: () => irPara('meus') }, 'Ver os meus')),
    h('.campos.seis', null, campo('nome', 'Pokémon', { list: 'especies', placeholder: 'Tyranitar' }), campo('nivel', 'Nível', { inputmode: 'numeric' }), campo('nota', 'Nota', { inputmode: 'decimal', placeholder: 'a mais comum' }),
      h('label', null, 'Potência', h('select', { onchange: (e) => { ficha.potencia = e.target.value; } }, [1, 2, 3, 4, 5].map((p) => h('option', { value: String(p), selected: ficha.potencia === String(p) }, `P${p}`)))), campo('refino', 'Refino', { inputmode: 'numeric' }), campo('qualidade', 'Qualidade', { inputmode: 'decimal', placeholder: 'opcional' })),
    h('.campos.ivs', null, Object.entries(IVS).map(([k, n]) => h('label', null, `IV ${n}`, h('input', { value: ficha.ivs[k] ?? '', inputmode: 'numeric', placeholder: '1 a 32', oninput: (e) => { ficha.ivs[k] = e.target.value.trim(); }, onkeydown: (e) => { if (e.key === 'Enter') { e.target.blur(); precificar(); } } })))),
    h('.linha', { style: 'margin-top:14px' }, cx('shiny', 'Shiny'), cx('tmElemental', 'TM elemental (Z-Move)'), cx('tmAoe', 'TM em área'), botao('Ver preço', precificar, '.forte')),
    r ? h('div', null, h('h2', null, `${r.nome}, Nv ${I(r.alvo.l)}, nota ${r.alvo.n.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}, P${r.alvo.p}${r.alvo.r ? `, refino ${r.alvo.r}` : ''}${r.alvo.s ? ', shiny' : ''}${r.alvo.z ? ', Z-Move' : ''}${r.alvo.a ? ', TM em área' : ''}`),
      h('.numeros', null, cartaoPreco(r, 'gold'), cartaoPreco(r, 'orb')),
      melhor ? h('p', null, melhor > 1.15 ? ['Hoje compensa mais vender em ', h('b', null, 'gemas'), `: pelo câmbio de ${curto(r.cambio)} coins, dá ${Math.round((melhor - 1) * 100)}% a mais.`] : melhor < 0.87 ? ['Hoje compensa mais vender em ', h('b', null, 'coins'), `: pelo câmbio de ${curto(r.cambio)} coins por gema, dá ${Math.round((1 / melhor - 1) * 100)}% a mais.`] : `As duas moedas dão quase o mesmo, pelo câmbio de ${curto(r.cambio)} coins por gema.`) : null,
      [r.gold, r.orb].some((x) => x.justo !== null && x.confianca === 'baixa') ? h('.aviso', null, 'Onde aparece “preço incerto”, há poucas vendas parecidas ou elas variam muito. Use como ideia, não como preço fechado.') : null,
      r.avisos?.length ? h('.aviso', null, `A ficha veio ${r.avisos.join('; ')}.`) : null,
      r.apto ? null : h('.aviso', null, 'Do jeito que está ele ainda não pode ser anunciado: o jogo pede nível 50 e nota 3,5 (shiny só pede o nível).'),
      contaDoPreco(r), quadroIvs(r),
      h('h2', null, 'Vendas mais parecidas'), ex.length ? h('.rola', null, h('table', null, h('thead', null, h('tr', null, h('th', null, 'Quando'), h('th.n', null, 'Vendeu por'), h('th.n', null, 'Nível'), h('th.n', null, 'Nota'), h('th', null, 'Potência'), h('th.n', null, 'Refino'))),
        h('tbody', null, ex.map((v) => h('tr', null, h('td', null, quando(v.em)), h('td.n', null, din(v.v, v.m)), h('td.n', null, I(v.l)), h('td.n', null, v.n.toLocaleString('pt-BR', { maximumFractionDigits: 2 })), h('td', null, `P${v.p}${v.z ? ' Z-Move' : ''}${v.a ? ' área' : ''}`), h('td.n', null, v.r || '–')))))) : h('.vazio', null, 'Nenhuma venda parecida guardada. O preço vem do que o mercado paga por nível, nota e espécie.')) : null);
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
let nivel = null; // preço por nível do Pokémon escolhido
async function verNivel(e) { irPara('mercado', 'nivel'); const r = await acao('nivelDe', { especie: e }); if (r) { nivel = r; recado(`${I(r.n)} vendas de ${r.nome}.`); desenhar(true); } }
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
  if (!E.dados.pokemon) return h('div', null, h('h1', null, 'Nível e preço'), semVendas());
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
          n.pesos ? frasesDePeso(n.pesos, '') : null) : null)));
}

// ---- Lucro ----
let contaHist = 0; let medida = 'lucro'; let diasHist = 30;
function abaLucro() {
  const H = E.historico; const m = E.dados;
  if (!H) return h('.vazio', null, 'Lendo o seu histórico…');
  const topoR = h('.linha.entre', null, h('div', null, h('h1', null, 'Lucro'), h('p.fraco', null, 'As suas compras e vendas entram sozinhas pela planilha, quando o vendedor ou o comprador é uma das suas contas.')), h('button', { onclick: () => anotarNegocio() }, 'Anotar um negócio'));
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
    h('h2', null, 'Últimos negócios'), H.linhas.length ? h('.rola', null, h('table', null, h('thead', null, h('tr', null, h('th', null, 'Quando'), h('th', null, 'Conta'), h('th', null, 'Negócio'), h('th', null, 'O quê'), h('th.n', null, 'Valor'), h('th.n', null, 'Pagou'), h('th.n', null, 'Lucro'))),
      h('tbody', null, H.linhas.slice(0, 100).map((l) => h('tr', null, h('td', null, new Date(l.em).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })), h('td', null, nomeConta(l.conta)), h('td', null, l.lado === 'venda' ? 'Venda' : 'Compra'), h('td', null, `${l.qtd > 1 ? `${I(l.qtd)}x ` : ''}${l.nome}`, l.nivel ? h('small', null, `Nv ${I(l.nivel)}`) : null, l.meu ? h('button.liso.miudo', { onclick: () => acao('apagarNegocio', { id: l.id }) }, 'apagar') : null),
        h('td.n', null, din(l.valor, l.moeda), l.lado === 'venda' && l.valor !== l.bruto ? h('small', null, 'já sem a taxa') : null), h('td.n', null, l.custoCoins ? din(l.custoCoins, 'gold') : l.custo === undefined ? '–' : din(l.custo, l.moeda), l.casadas && l.casadas < l.qtd ? h('small', null, `por ${I(l.casadas)} delas`) : null), h('td.n', null, l.lucro === undefined ? h('span.fraco', null, l.lado === 'compra' ? '–' : 'não foi comprado no mercado') : h('span', { class: l.lucro >= 0 ? 'bom' : 'ruim' }, dinc(l.lucro, l.moeda))))))))
      : h('.vazio', null, H.total ? 'Nenhum negócio ainda.' : 'Nenhum negócio seu ainda. Solte a planilha de preços ou anote um à mão.'),
    h('p.fraco', { style: 'margin-top:14px' }, 'Lucro de revenda é o que entrou, já sem a taxa, menos o que você pagou pela mesma coisa no mercado. O que você capturou e vendeu conta em Vendido, não no lucro. Comprado em coins e vendido em gemas entra no lucro em gemas, pelo câmbio. A planilha traz no máximo as 5.000 vendas mais novas do jogo todo: o que ficar de fora, anote à mão.'));
}
function compara(agora, antes, oque) {
  if (!antes) return h('.fraco', null, `sem lucro registrado ${oque === 'ontem' ? 'ontem' : `n${oque}`}`);
  const d = agora - antes;
  if (!d) return h('.fraco', null, `igual a ${oque}`);
  return h('div', { class: d > 0 ? 'bom' : 'ruim' }, `${d > 0 ? '▲' : '▼'} ${curto(Math.abs(d))} ${d > 0 ? 'a mais' : 'a menos'} que ${oque}`);
}

// ---- Precificador ----
async function anotarNegocio() {
  const v = { lado: 'compra', tipo: 'pokemon', moeda: 'orb' };
  const esc = (k, ops) => h('select', { onchange: (e) => { v[k] = e.target.value; } }, ops.map(([a, b]) => h('option', { value: a, selected: v[k] === a }, b)));
  const nome = h('input', { list: 'especies', placeholder: 'Pokémon ou item' }); const valor = h('input', { inputmode: 'decimal', placeholder: 'total, ex.: 45 ou 12 mi' }); const qtd = h('input', { inputmode: 'numeric', value: '1' });
  const ok = await perguntar('Anotar um negócio', [listaDeEspecies(), h('.campos.doisc', null, h('label', null, 'Conta', h('select', { onchange: (e) => { v.conta = Number(e.target.value); } }, E.contas.map((c) => h('option', { value: String(c.id), selected: c.id === contaAtual() }, c.nome)))), h('label', null, 'O que foi', esc('lado', [['compra', 'Comprei'], ['venda', 'Vendi']])), h('label', null, 'Tipo', esc('tipo', [['pokemon', 'Pokémon'], ['item', 'Item']])), h('label', null, 'Nome', nome), h('label', null, 'Quantidade', qtd), h('label', null, 'Valor total', valor), h('label', null, 'Moeda', esc('moeda', [['orb', 'Gemas'], ['gold', 'Coins']])))], 'Anotar');
  if (!ok) return;
  const bruto = lerPreco(valor.value);
  if (!bruto) { recado('Diga o valor total.', 'atencao'); return; }
  if (await acao('anotar', { ...v, conta: v.conta ?? contaAtual(), nome: nome.value, qtd: Number(qtd.value) || 1, bruto })) recado('Anotado.', 'venda');
}

// ---- Preços ----
function abaMonitor() {
  const M = E.monitor;
  if (!E.dados.pokemon && !E.dados.itens) return h('div', null, h('h1', null, 'Preços'), semVendas());
  if (!M) return h('.vazio', null, 'Lendo as vendas…');
  const k = moedaMon;
  const itens = M.itens.filter((i) => i[k].justo);
  const esp = M.especies[k];
  return h('div', null,
    h('.linha.entre', null, h('div', null, h('h1', null, 'Preços do mercado'), h('.fraco', null, `${I(M.vendasDia.gold + M.vendasDia.orb)} vendas de Pokémon no último dia da planilha. Dados de ${M.horas < 48 ? `${Math.max(1, Math.round(M.horas))} horas` : `${Math.round(M.horas / 24)} dias`}.`)), escolhaMoeda()),
    h('h2', null, 'Itens'), itens.length ? h('.rola', null, h('table', null, h('thead', null, h('tr', null, h('th', null, 'Item'), h('th.n', null, 'Preço que vende'), h('th', null, 'Certeza'), h('th.n', null, 'Vendidos em 24 h'))),
      h('tbody', null, itens.slice(0, 40).map((i) => h('tr', null, h('td', null, i.nome), h('td.n', null, din(i[k].justo, k)), h('td', null, selo(i[k].confianca)), h('td.n', null, I(i[k].vendidosDia))))))) : h('.vazio', null, 'Ainda não há itens vendidos nesta moeda.'),
    h('h2', null, 'Pokémon mais vendidos'), h('p.fraco', null, 'Pokémon comum: sem shiny, sem TM e sem P5. O preço do meio é o dos de nível baixo, até 149.'), esp.length ? h('.rola', null, h('table', null, h('thead', null, h('tr', null, h('th', null, 'Pokémon'), h('th.n', null, 'Vendas em 24 h'), h('th.n', null, 'Preço do meio'), h('th.n', null, 'Contra ontem'), h('th.n', null, 'Maior venda'), h('th', null, ''))),
      h('tbody', null, esp.map((x) => h('tr', null, h('td', null, x.nome), h('td.n', null, I(x.vendas)), h('td.n', null, din(x.meio, k)), h('td.n', null, varia(x.variacao)), h('td.n', null, din(x.maior, k)), h('td', null, h('button.liso', { onclick: () => verNivel(x.e) }, 'Ver por nível'))))))) : h('.vazio', null, 'Ainda não há vendas suficientes nesta moeda.'));
}


function telaMercado() {
  return h('.larg', null, ({ radar: abaRadar, vender: abaVender, precificador: abaPrecificador, lucro: abaLucro, monitor: abaMonitor, nivel: abaNivel })[sub]());
}
