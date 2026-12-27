// ---- Meus Pokémon: as fichas coladas, em cartas, com plano e preço ----
const FM = { ver: 'todos', ordem: 'nivel', busca: '', mostrar: 60 };
const FICHA_NO_JOGO = ['Ficha do Pokémon', 'Copiar p/ ChatGPT'];
const ESTADOS = { pronto: ['bom', 'pode anunciar'], evoluir: ['bom', 'pode evoluir'], upar: ['', 'subindo'], fraco: ['ruim', 'não chega à nota 3,5'] };
let coladoMeus = '';
const precoCurto = (p) => (!p?.melhor || p[p.melhor].justo === null ? h('span.fraco', null, 'sem preço') : h('b', { class: p.melhor === 'orb' ? 'gema' : 'moeda', title: CONF[p[p.melhor].confianca]?.[1] ?? '' }, dinc(p[p.melhor].justo, p.melhor)));
const certeza = (p) => (p?.melhor && p[p.melhor].confianca === 'baixa' ? h('small.ruim', { title: 'Poucas vendas parecidas, ou preços que variam muito' }, 'preço incerto') : null);

async function colarFichas(texto) {
  if (!String(texto).trim()) { recado('Cole primeiro a ficha do Pokémon.', 'atencao'); return; }
  const r = await acao('colar', { id: contaAtual(), texto });
  if (!r) return;
  coladoMeus = '';
  contarFichas(r);
  for (const id of r.ids) { cartasProntas.delete(chaveCarta(contaAtual(), id)); cartasPedidas.delete(chaveCarta(contaAtual(), id)); }
  document.activeElement?.blur?.();
  desenhar(true);
}
const caixaDeColar = () => h('.cartao.cola', null, h('label.colar', null, h('span', null, `Colar em ${nomeConta(contaAtual())}. Pode colar várias fichas de uma vez, uma embaixo da outra.`),
  h('textarea', { rows: 3, spellcheck: false, placeholder: 'Clique aqui e aperte Ctrl+V', oninput: (e) => { coladoMeus = e.target.value; }, onpaste: (e) => { const t = e.target; setTimeout(() => { coladoMeus = t.value; colarFichas(coladoMeus); }, 0); } }, coladoMeus)),
h('p.fraco', { style: 'margin:8px 0 0' }, 'No jogo: ', caminhoJogo(...FICHA_NO_JOGO), ' O mesmo Pokémon colado de novo só atualiza o nível e a evolução.'));

function telaMeus() {
  const m = E.meus;
  const c = E.contas.find((x) => x.id === contaAtual());
  if (!m || m.conta !== c.id) return h('.vazio', null, 'Abrindo…');
  const topoM = h('.linha.entre', null, h('div', null, h('h1', null, `Pokémon de ${c.nome}`), h('.fraco', null, c.total ? `${I(c.total)} ${c.total === 1 ? 'ficha guardada' : 'fichas guardadas'} neste computador, ${c.noTime} no time de PvP.` : 'Nenhuma ficha ainda.')), h('button', { onclick: () => editarConta(c) }, 'Editar conta'));
  if (!m.lista.length) return h('.larg', null, topoM, caixaDeColar(), h('.vazio.convite', null, h('b', null, 'Comece pelos cinco do seu time de PvP.'), ' Depois cole os que você quer vender ou upar. Não precisa colar a Coleção inteira.'));
  const est = (x) => x.plano.estado;
  const FILTROS = { todos: ['Todos', () => true], time: ['No time', (x) => x.noTime], pronto: ['Podem ser anunciados', (x) => x.plano.apto && !x.noTime], evoluir: ['Podem evoluir', (x) => est(x) === 'evoluir'], upar: ['Subindo', (x) => est(x) === 'upar'] };
  const valor = (x) => { const p = x.preco; if (!p?.melhor) return -1; return p.melhor === 'orb' ? p.orb.justo * (E.dados.cambio ?? 1e6) : p.gold.justo; };
  const ORD = { nivel: (a, b) => b.nivel - a.nivel, valor: (a, b) => valor(b) - valor(a), nota: (a, b) => (cartasProntas.get(chaveCarta(c.id, b.id))?.nota ?? 0) - (cartasProntas.get(chaveCarta(c.id, a.id))?.nota ?? 0), novo: (a, b) => (b.em ?? 0) - (a.em ?? 0) };
  const q = FM.busca.trim().toLowerCase();
  const l = m.lista.filter(FILTROS[FM.ver][1]).filter((x) => !q || x.nome.toLowerCase().includes(q)).sort((a, b) => ORD[FM.ordem](a, b) || a.id - b.id);
  const ver = l.slice(0, FM.mostrar);
  for (const x of ver) { const k = chaveCarta(c.id, x.id); const y = cartasProntas.get(k); if (y && y.especie !== x.especie) { cartasProntas.delete(k); cartasPedidas.delete(k); } else if (y) y.nivel = x.nivel; }
  pedirCartas(c.id, ver.map((x) => x.id));
  return h('.larg', null, topoM, caixaDeColar(),
    h('.linha', { style: 'margin:16px 0 8px' }, grupo(Object.entries(FILTROS).map(([k, [n, f]]) => [k, `${n}${k === 'todos' ? '' : ` (${m.lista.filter(f).length})`}`]), FM.ver, (k) => { FM.ver = k; }),
      h('label', null, 'Ordem ', h('select', { onchange: (e) => { FM.ordem = e.target.value; e.target.blur(); desenhar(true); } }, [['nivel', 'Maior nível'], ['valor', 'Maior preço'], ['nota', 'Maior nota'], ['novo', 'Colado por último']].map(([v, n]) => h('option', { value: v, selected: FM.ordem === v }, n)))),
      h('input', { type: 'search', placeholder: 'Procurar pelo nome', 'aria-label': 'Procurar pelo nome', value: FM.busca, oninput: (e) => { FM.busca = e.target.value; clearTimeout(FM.t); FM.t = setTimeout(() => { const p = e.target.selectionStart; desenhar(true); const n = $('input[type=search]'); n?.focus(); n?.setSelectionRange(p, p); }, 200); } })),
    legendaCartas(),
    ver.length ? h('.aptosl.esq', null, ver.map((x) => cartaMeu(c, x))) : h('.vazio', null, 'Nenhum Pokémon com esse filtro.'),
    l.length > ver.length ? h('.linha', { style: 'margin-top:14px' }, h('button', { onclick: () => { FM.mostrar += 60; desenhar(true); } }, `Mostrar mais ${Math.min(60, l.length - ver.length)}`)) : null);
}
function cartaMeu(c, x) {
  const [cls, rot] = ESTADOS[x.plano.estado];
  const pode = x.nivel >= 150;
  return h('.apto', { class: x.noTime ? 'sim' : '' }, carta(cartasProntas.get(chaveCarta(c.id, x.id)) ?? null, { conta: c.id, extra: x.noTime ? 'no time' : null }),
    h('.base', null, h('.linhap', null, precoCurto(x.preco), certeza(x.preco)), h('span.selo.estadom', { class: cls }, rot), h('small.fraco.duasl', null, x.plano.estado === 'pronto' && x.preco?.melhor ? `Rende mais vendendo em ${x.preco.melhor === 'orb' ? 'gemas' : 'coins'}.` : x.plano.frase),
      h('.linha.doisb', null, x.noTime ? h('button', { onclick: () => acao('timeTirar', { id: c.id, pokemon: x.id }) }, 'Tirar do time') : h('button', { disabled: !pode, title: pode ? null : 'O Ranqueado pede nível 150', onclick: async () => { if (await acao('timePor', { id: c.id, pokemon: x.id })) recado(`${x.nome} entrou no time de ${c.nome}.`, 'pvp'); } }, 'Pôr no time'), h('button', { onclick: () => abrirPokemon(c.id, x.id) }, 'Abrir'))));
}

// Tudo de um Pokémon: nota, plano, quanto vale hoje e quanto passa a valer subindo
async function abrirPokemon(conta, id) {
  const d = $('#dlg');
  d.replaceChildren(h('.vazio', null, 'Abrindo…'), h('.linha', null, h('button', { onclick: () => d.close() }, 'Fechar')));
  d.oncancel = null;
  if (!d.open) d.showModal();
  const r = await acao('verPokemon', { id: conta, pokemon: id });
  if (!r) { d.close(); return; }
  if (!d.open) return;
  const x = r.carta; const p = r.preco; const s = r.subir;
  const nivel = h('input', { inputmode: 'numeric', value: String(x.nivel), 'aria-label': 'Nível', style: 'width:96px' });
  const mudar = async () => { const v = Number(nivel.value.replace(/\D/g, '')); if (!(v > 0) || v === x.nivel) return; await acao('nivelar', { id: conta, pokemon: id, nivel: v }); cartasProntas.delete(chaveCarta(conta, id)); cartasPedidas.delete(chaveCarta(conta, id)); abrirPokemon(conta, id); };
  nivel.onkeydown = (e) => { if (e.key === 'Enter') mudar(); };
  const preco = (m) => (p?.[m]?.justo ? h('.cartao', null, h('.linha.entre', null, h('span.fraco', null, m === 'orb' ? 'Em gemas' : 'Em coins'), selo(p[m].confianca)), h('b', { class: m === 'orb' ? 'gema' : 'moeda' }, dinc(p[m].justo, m)), h('small.fraco', null, `para vender logo ${dinc(p[m].logo, m)}; você recebe ${dinc(p[m].recebe, m)}`)) : null);
  d.replaceChildren(h('.verso', null, h('div', null, carta(x, { abre: false }), h('.linha.nivelar', null, h('label', null, 'Nível ', nivel), h('button', { onclick: mudar }, 'Mudar'))),
    h('div', null, contasDaNota(x),
      h('h2', null, 'O caminho dele'), h('p', null, r.plano.frase), r.plano.vira ? h('p.fraco', null, r.plano.vira.passos.map((q, i) => [i ? ', depois ' : '', `${q.nome} no nível ${I(q.nivel)} (${q.pedra})`]), r.plano.vira.nota ? `. Nota do jogo: ${n2n(r.plano.nota)} hoje, ${n2n(r.plano.vira.nota)} no fim.` : '.') : null,
      h('p', { id: 'pesonivel' }, h('button.liso', { onclick: (e) => { e.target.replaceWith(h('span.fraco', null, 'Simulando duelos…')); pesoDoNivel(conta, x); } }, 'Ver quanto o nível dele pesa no PvP')),
      h('h2', null, 'Quanto vale'), p && (p.gold.justo || p.orb.justo) ? h('.numeros', null, preco('gold'), preco('orb')) : h('p.fraco', null, 'Ainda não há vendas guardadas para dar um preço. Solte a planilha do jogo.'),
      s?.linhas.length && s.linhas.some((l) => l.gold || l.orb) ? [h('p.fraco', null, 'Se ele subir de nível e evoluir no caminho:'), h('.rola', null, h('table', null, h('thead', null, h('tr', null, h('th', null, 'Nível'), h('th', null, 'Vira'), h('th.n', null, 'Coins'), h('th.n', null, 'Gemas'), h('th', null, 'Tempo na casa'))), h('tbody', null, s.linhas.map((l) => h('tr', null, h('td', null, I(l.nivel)), h('td', null, l.nome), h('td.n', null, l.gold ? h(l.melhor === 'gold' ? 'b.moeda' : 'span', null, curto(l.gold)) : '–'), h('td.n', null, l.orb ? h(l.melhor === 'orb' ? 'b.gema' : 'span', null, I(l.orb)) : '–'), h('td', null, l.horas === null ? h('button.liso', { onclick: () => { d.close(); editarConta(E.contas.find((c) => c.id === conta)); } }, 'dizer o XP por hora') : tempo(l.horas)))))))] : null,
      h('.linha', null, h('button.liso', { onclick: async () => { d.close(); if (await perguntar(`Tirar ${x.nome} do MRdeck?`, ['Só apaga a ficha daqui. No jogo nada muda.'], 'Tirar', '.perigo')) { await acao('tirar', { id: conta, pokemon: id }); recado(`${x.nome} saiu do MRdeck.`); } } }, 'Tirar daqui'), h('button.forte', { onclick: () => d.close() }, 'Fechar')))));
  pintarBonecos();
}

// ---- Contas ----
async function editarConta(c) {
  const nome = h('input', { value: c?.nome ?? '', maxLength: 24, placeholder: 'igual ao nick no jogo' });
  const nivel = h('input', { inputmode: 'numeric', value: c?.nivel ?? '', placeholder: 'opcional' });
  const xp = h('input', { inputmode: 'decimal', value: c?.xpHora ? curto(c.xpHora) : '', placeholder: 'opcional, ex.: 12,5 mi' });
  const partes = [h('.campos.um', null, h('label', null, 'Nick da conta', nome), h('label', null, 'Nível de treinador', nivel), h('label', null, 'XP por hora do posto da casa', xp)),
    h('p.fraco', null, 'O nick liga as suas compras e vendas da planilha a esta conta. O nível diz até onde o jogo deixa usar cada Pokémon. O XP por hora serve para calcular os dias: pegue no Hunt Analyser e aplique a parte da sua casa (Comum 25%, Incomum 40%, Rara 75%, Mítica e Lendária 100%).'),
    c && E.contas.length > 1 ? h('button.liso', { onclick: async () => { $('#dlg').close(); if (await perguntar(`Apagar ${c.nome} do MRdeck?`, [`As ${I(c.total)} fichas dela saem daqui. No jogo nada muda.`], 'Apagar', '.perigo')) { await acao('contaApagar', { id: c.id }); recado(`${c.nome} saiu do MRdeck.`); } } }, 'Apagar esta conta daqui') : null].filter(Boolean);
  if (!await perguntar(c ? `Conta ${c.nome}` : 'Nova conta', partes, 'Salvar')) return;
  if (!nome.value.trim()) { recado('A conta precisa de um nome.', 'atencao'); return; }
  let id = c?.id;
  if (!id) { const r = await acao('contaNova', { nome: nome.value }); if (!r) return; id = r.id; }
  await acao('contaEditar', { id, nome: nome.value, nivel: nivel.value.replace(/\D/g, ''), xpHora: lerPreco(xp.value) ?? 0 });
  trocarConta(id);
  recado('Conta salva.');
}
