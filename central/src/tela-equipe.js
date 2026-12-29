// ---- Subir a Equipe: o que fazer agora em cada conta, na ordem. Quem clica no jogo é a pessoa. ----
let revAberta = null; // conta com a lista inteira aberta
const precoDos = (p) => (!p?.melhor ? h('small.fraco', null, 'sem vendas parecidas') : h('.precod', null, [p.melhor, p.melhor === 'orb' ? 'gold' : 'orb'].map((m, i) => (p[m].justo ? h(i ? 'small' : 'b', { class: m === 'orb' ? 'gema' : 'moeda' }, copiavel(p[m].justo, dinc(p[m].justo, m), 'Preço copiado')) : null)), p[p.melhor].confianca === 'baixa' ? h('small.ruim', null, 'incerto') : null));
// a próxima evolução e, se houver mais de uma pela frente, onde ele termina
const viraDe = (x) => (x.prox === x.nome ? x.nome : `${x.prox} e depois ${x.nome}`);
const barraDe = (de, ate) => h('.barra', null, (() => { const i = h('i'); i.style.width = `${Math.max(4, Math.min(100, (de / ate) * 100))}%`; return i; })());

function vagaDaEquipe(r, v, nome) {
  const p = v.p; const sobe = p && v.reveza && !v.saiu; const sai = r.trocas.some((t) => t.vaga === v.vaga);
  const estado = !p ? h('small', { class: sai ? 'bom' : '' }, sai ? 'ponha o próximo' : 'vaga livre')
    : !v.reveza ? h('small', null, `Nv ${I(p.nivel)}`)
      : sobe && v.pl.alvo ? [barraDe(p.nivel, v.pl.alvo), h('small', null, `Nv ${I(p.nivel)} de ${I(v.pl.alvo)}`)]
        : sobe ? h('small.bom', null, `pode virar ${v.pl.vira.prox}`) : h('small', { class: sai ? 'bom' : '' }, sai ? 'pode sair' : 'não precisa subir');
  return h('.vaga5', { class: `${v.reveza ? 'roda' : 'fixa'} ${p ? '' : 'livre'}` }, h('.fig5', null, p ? boneco(p.especie, p.shiny, '.gr') : null), h('b', { title: p?.nome ?? '' }, p ? p.nome : 'Livre'), h('.est5', null, estado),
    h('button.troca5', { 'aria-pressed': String(v.reveza), title: v.reveza ? `Esta vaga de ${nome} é de quem está subindo. Clique para deixar fixa.` : `Quem está nesta vaga de ${nome} não sai. Clique para usar a vaga para subir outros.`, onclick: () => acao('revezarVaga', { id: r.conta, vaga: v.vaga, reveza: !v.reveza }) }, v.reveza ? 'Para subir' : 'Fixo'));
}
// Cada coisa a fazer, com o que clicar. Assim que você faz no jogo, ela some daqui sozinha.
function tarefasDa(r) {
  const l = r.evoluir.filter((x) => x.facil).map((x) => [boneco(x.especie, x.shiny), h('span', null, 'Evolua ', h('b', null, x.nome), ' para ', h('b', null, x.pl.vira.prox), x.pl.vira.pedra ? h('small', null, `usa 1 ${x.pl.vira.pedra}, que você tem`) : null)]);
  for (const t of r.trocas) l.push([boneco(t.entra.especie, t.entra.shiny), h('span', null, t.sai ? ['Tire ', h('b', null, t.sai.nome), ' da Equipe e ponha '] : ['Ponha na vaga livre ', ''], h('b', null, t.entra.nome), h('small', null, `${t.alvo ? `ele sobe do ${I(t.entra.nivel)} até o ${I(t.alvo)}` : ''}${t.guardar ? `. Antes, guarde ${t.sai.nome} na Coleção` : ''}`))]);
  return l.length ? h('ol.fazer5', null, l.slice(0, 8).map(([fig, t]) => h('li', null, fig, t))) : null;
}
function faltaPedra(r) {
  const pedras = new Map(); const raros = [];
  for (const x of r.evoluir) { if (x.raro) raros.push(x); else if (x.tem === false) { const k = x.pl.vira?.pedra ?? 'pedra'; pedras.set(k, [...(pedras.get(k) ?? []), x.nome]); } }
  const l = [...pedras].map(([p, n]) => h('li', null, 'Falta ', h('b', null, `${n.length} ${p}`), ` para evoluir ${juntar(n.slice(0, 3))}${n.length > 3 ? ` e mais ${n.length - 3}` : ''}.`));
  if (raros.length) l.push(h('li', null, h('b', null, juntar(raros.slice(0, 3).map((x) => `${x.nome}${x.shiny ? ' shiny' : ''}`))), `${raros.length > 3 ? ` e mais ${raros.length - 3}` : ''} já ${raros.length > 1 ? 'podem evoluir, mas são raros ou têm' : 'pode evoluir, mas é raro ou tem'} investimento. Pense antes: evoluir não tem volta.`));
  return l.length ? h('.precisa5', null, h('b', null, 'Bom saber desta conta'), h('ul', null, l)) : null;
}
function cartaoEquipe(r) {
  const c = E.contas.find((x) => x.id === r.conta); const aberto = revAberta === r.conta;
  const prontos = r.prontos.slice(0, aberto ? 40 : 3); const fila = r.fila.slice(r.trocas.length, r.trocas.length + 6); const resto = r.total - r.trocas.length - fila.length;
  return h('.cartao.revezar', { class: r.frase.tom === 'bom' ? 'ligado' : '' }, h('h2', { style: 'margin-top:0' }, c.nome), h('p.frase5', { class: r.frase.tom }, r.frase.texto), tarefasDa(r),
    h('.time5', null, r.equipe.map((v) => vagaDaEquipe(r, v, c.nome))),
    fila.length ? h('.prox5', null, h('span.fraco', null, 'Depois'), fila.map((x) => h('span.um5', { title: `${x.nome}, Nv ${I(x.nivel)}${x.pl.vira ? `: vira ${viraDe(x.pl.vira)}` : ''}` }, boneco(x.especie, x.shiny, '.peq'), x.nome)), resto > 0 ? h('span.fraco', null, `e mais ${I(resto)}`) : null) : null,
    faltaPedra(r),
    prontos.length ? h('.prontos5', null, h('.linha.entre', null, h('b', null, `Prontos para vender (${I(r.completos)})`), r.soma ? h('span.fraco', null, `perto de ${curto(r.soma)} coins`) : null),
      prontos.map((x) => h('.itemf', null, boneco(x.especie, x.shiny), h('.meiof', null, h('b', null, x.nome), h('small', null, `Nv ${I(x.nivel)}, nota ${n2n(x.nota ?? 0)}${x.potencia > 1 ? `, P${x.potencia}` : ''}${x.shiny ? ', shiny' : ''}`)), precoDos(x.preco)))) : null,
    aberto && r.fila.length ? h('.prontos5', null, h('b', null, `A fila inteira (${I(r.total)})`), r.fila.map((x, i) => h('.itemf', null, boneco(x.especie, x.shiny), h('.meiof', null, h('b', null, x.nome), h('small', null, `Nv ${I(x.nivel)} de ${I(x.pl.alvo)}${x.pl.vira ? `, para virar ${viraDe(x.pl.vira)}` : ', para poder anunciar'}`)), i ? h('button.liso', { onclick: () => acao('revezarFrente', { id: r.conta, pokemon: x.id }) }, 'pôr em 1º') : h('span.selo.bom', null, '1º'), h('button.liso', { title: 'Não quero subir este', onclick: () => acao('revezarQuieto', { id: r.conta, pokemon: x.id }) }, 'pular')))) : null,
    h('.linha', null, r.total || r.completos > 3 ? h('button.liso', { 'aria-expanded': String(aberto), onclick: () => { revAberta = aberto ? null : r.conta; desenhar(true); } }, aberto ? 'Mostrar menos' : 'Ver tudo') : null, r.quietos ? h('button.liso', { onclick: () => acao('revezarLiberar', { id: r.conta }) }, r.quietos === 1 ? 'Voltar o que você pulou' : `Voltar os ${I(r.quietos)} que você pulou`) : null));
}
function abaEquipe() {
  const l = E.revezar;
  if (!l) return h('.vazio', null, 'Abrindo…');
  return h('div', null, h('h1', null, 'Subir a Equipe'), h('p.fraco', null, 'O programa olha cada conta e diz o que fazer, na ordem. Você faz no jogo e a tarefa some daqui sozinha.'),
    h('.aviso', null, h('b', null, 'Por que ele não troca mais sozinho? '), 'Em 28/12 o jogo mudou os Termos: programa de fora só pode consultar. Se ele trocasse e evoluísse por você, a conta poderia ser suspensa.'),
    h('.revezares', null, l.map(cartaoEquipe)),
    h('.cartao.guia', null, h('b', null, 'Como funciona'), h('ul', null,
      h('li', null, h('b', null, 'Quer que alguém suba?'), ' Mande para a Coleção no jogo. Só entra na fila quem está lá e chega à nota 3,5, que é o mínimo para anunciar.'),
      h('li', null, h('b', null, 'Fixo'), ' é o forte que segura a hunt. ', h('b', null, 'Para subir'), ' é a vaga de quem ainda precisa de nível. Clique para trocar.'),
      h('li', null, 'Quando alguém chega no nível de evoluir, aparece um aviso no Windows.'))));
}
