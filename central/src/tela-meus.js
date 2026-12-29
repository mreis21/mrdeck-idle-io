// ---- Meus Pokémons: todos da conta, em cartas, com o caminho e o preço de cada um ----
const FM = { ver: 'colecao', ordem: 'forte', tipo: '', busca: '', mostrar: 60 };
const ESTADOS = { pronto: ['bom', 'pode anunciar'], evoluir: ['bom', 'pode evoluir'], upar: ['', 'subindo'], fraco: ['ruim', 'não chega à nota 3,5'] };
const ONDE = { equipe: 'na Equipe', casa: 'na casa', colecao: null, depot: 'no Depot' };
const precoCurto = (p) => (!p?.melhor || p[p.melhor].justo === null ? h('span.fraco', null, 'sem preço') : h('b', { class: p.melhor === 'orb' ? 'gema' : 'moeda', title: CONF[p[p.melhor].confianca]?.[1] ?? '' }, dinc(p[p.melhor].justo, p.melhor)));
const certeza = (p) => (p?.melhor && p[p.melhor].confianca === 'baixa' ? h('small.ruim', { title: 'Poucas vendas parecidas, ou preços que variam muito' }, 'preço incerto') : null);
const mudaFiltro = (o) => { Object.assign(FM, o); sinal(); };

function abaMeus() {
  const m = E.meus; const c = minhaConta();
  if (!m || m.conta !== c.id) return h('.vazio', null, 'Abrindo…');
  const n = m.contas;
  for (const x of m.lista) { const k = chaveCarta(c.id, x.id); const y = cartasProntas.get(k); if (y && y.especie !== x.especie) { cartasProntas.delete(k); cartasPedidas.delete(k); } else if (y) y.nivel = x.nivel; }
  pedirCartas(c.id, m.lista.slice(0, 60).map((x) => x.id));
  const opc = [['colecao', 'Coleção'], ['equipe', `Equipe (${n.equipe})`], ['time', `Time de PvP (${n.time})`], ['evoluir', `Podem evoluir (${I(n.evoluir)})`], ['pronto', `Podem ser anunciados (${I(n.pronto)})`], ['shiny', `Shiny (${I(n.shiny)})`], ['p5', `P5 (${I(n.p5)})`], ['todos', 'Todos']];
  return h('div', null, h('h1', null, `Pokémons de ${c.nome}`), h('p.fraco', null, m.total ? `${I(m.total)} na conta${c.conectada ? '' : ', da última vez que ela esteve ligada'}. Clique numa carta para ver a nota, o caminho e quanto ele passa a valer.` : 'Esperando o jogo mostrar os Pokémons desta conta.'),
    h('.linha', { style: 'margin:14px 0 8px' }, h('label', null, 'Mostrar ', h('select', { onchange: (e) => { mudaFiltro({ ver: e.target.value, mostrar: 60 }); e.target.blur(); } }, opc.map(([v, t]) => h('option', { value: v, selected: m.ver === v }, t)))),
      h('label', null, 'Ordem ', h('select', { onchange: (e) => { mudaFiltro({ ordem: e.target.value }); e.target.blur(); } }, [['forte', 'Mais fortes'], ['nivel', 'Maior nível'], ['nota', 'Maior nota'], ['valor', 'Maior preço']].map(([v, t]) => h('option', { value: v, selected: FM.ordem === v }, t)))),
      h('label', null, 'Tipo ', h('select', { onchange: (e) => { mudaFiltro({ tipo: e.target.value, mostrar: 60 }); e.target.blur(); } }, h('option', { value: '' }, 'todos'), Object.keys(CORES_TIPO).sort((a, b) => (TIPOS_PT[a] ?? a).localeCompare(TIPOS_PT[b] ?? b)).map((t) => h('option', { value: t, selected: FM.tipo === t }, TIPOS_PT[t] ?? t)))),
      h('input', { type: 'search', placeholder: 'Procurar pelo nome', 'aria-label': 'Procurar pelo nome', value: FM.busca, oninput: (e) => { FM.busca = e.target.value; clearTimeout(FM.t); FM.t = setTimeout(async () => { sinal(); setTimeout(() => { const p = e.target.selectionStart; desenhar(true); const i = $('input[type=search]'); i?.focus(); i?.setSelectionRange(p, p); }, 350); }, 250); } }),
      h('span.fraco', null, `${I(m.achados)} ${m.achados === 1 ? 'achado' : 'achados'}`)),
    legendaCartas(),
    m.lista.length ? h('.aptosl.esq', null, m.lista.map((x) => cartaMeu(c, x))) : h('.vazio', null, 'Nenhum Pokémon com esse filtro.'),
    m.achados > m.lista.length ? h('.linha', { style: 'margin-top:14px' }, h('button', { onclick: () => mudaFiltro({ mostrar: FM.mostrar + 60 }) }, `Mostrar mais ${Math.min(60, m.achados - m.lista.length)}`)) : null);
}
function cartaMeu(c, x) {
  const [cls, rot] = ESTADOS[x.plano.estado];
  return h('.apto', { class: x.noTime ? 'sim' : '' }, carta(cartasProntas.get(chaveCarta(c.id, x.id)) ?? null, { conta: c.id, extra: x.noTime ? 'no time' : ONDE[x.onde] }),
    h('.base', null, h('.linhap', null, precoCurto(x.preco), certeza(x.preco)), h('span.selo.estadom', { class: cls }, rot), h('small.fraco.duasl', null, x.plano.estado === 'pronto' && !x.plano.alvo && x.preco?.melhor ? `Rende mais vendendo em ${x.preco.melhor === 'orb' ? 'gemas' : 'coins'}.` : x.plano.estado === 'pronto' && !x.plano.alvo ? 'Ainda sem vendas parecidas na planilha.' : x.plano.frase)));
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
  const preco = (m) => (p?.[m]?.justo ? h('.cartao', null, h('.linha.entre', null, h('span.fraco', null, m === 'orb' ? 'Em gemas' : 'Em coins'), selo(p[m].confianca)), h('b', { class: m === 'orb' ? 'gema' : 'moeda' }, dinc(p[m].justo, m)), h('small.fraco', null, `para vender logo ${dinc(p[m].logo, m)}; você recebe ${dinc(p[m].recebe, m)}`)) : null);
  d.replaceChildren(h('.verso', null, h('div', null, carta(x, { abre: false })),
    h('div', null, contasDaNota(x), x.posicoes ? [h('h2', null, 'Posição no servidor'), quadroPosicoes(x.posicoes, { id: conta, pokemon: id })] : null,
      h('h2', null, 'O caminho dele'), h('p', null, r.plano.frase), r.plano.vira ? h('p.fraco', null, r.plano.vira.passos.map((q, i) => [i ? ', depois ' : '', `${q.nome} no nível ${I(q.nivel)} (${q.pedra})`]), r.plano.vira.nota ? `. Nota do jogo: ${n2n(r.plano.nota)} hoje, ${n2n(r.plano.vira.nota)} no fim.` : '.') : null,
      h('p', { id: 'pesonivel' }, h('button.liso', { onclick: (e) => { e.target.replaceWith(h('span.fraco', null, 'Simulando duelos…')); pesoDoNivel(conta, x); } }, 'Ver quanto o nível dele pesa no PvP')),
      h('h2', null, 'Quanto vale'), p && (p.gold.justo || p.orb.justo) ? [h('.numeros', null, preco('gold'), preco('orb')), porqueDoPreco(p)] : h('p.fraco', null, 'Ainda não há vendas guardadas para dar um preço.'),
      s?.linhas.length && s.linhas.some((l) => l.gold || l.orb) ? [h('p.fraco', null, 'Se ele subir de nível e evoluir no caminho:'), h('.rola', null, h('table', null, h('thead', null, h('tr', null, h('th', null, 'Nível'), h('th', null, 'Vira'), h('th.n', null, 'Coins'), h('th.n', null, 'Gemas'), h('th', null, 'Tempo'))), h('tbody', null, s.linhas.map((l) => h('tr', null, h('td', null, I(l.nivel)), h('td', null, l.nome), h('td.n', null, l.gold ? h(l.melhor === 'gold' ? 'b.moeda' : 'span', null, curto(l.gold)) : '–'), h('td.n', null, l.orb ? h(l.melhor === 'orb' ? 'b.gema' : 'span', null, I(l.orb)) : '–'), h('td', null, l.horas === null ? h('span.fraco', null, '–') : tempo(l.horas)))))))] : null,
      h('.linha', null, h('button.forte', { onclick: () => d.close() }, 'Fechar')))));
  pintarBonecos();
}
