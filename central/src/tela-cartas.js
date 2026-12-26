'use strict';
// Cartas dos Pokémon: nota de 0 a 100, IVs, cor pela potência e moldura dourada para shiny.
const CORES_TIPO = { NORMAL: '#9a9a7a', FIRE: '#e8662a', WATER: '#4a86e8', ELECTRIC: '#d9a514', GRASS: '#4f9e3a', ICE: '#4fb3bf', FIGHTING: '#b8392f', POISON: '#94409a', GROUND: '#b98a3c', FLYING: '#7f78d8', PSYCHIC: '#e0487c', BUG: '#85961c', ROCK: '#93803a', GHOST: '#64509a', DRAGON: '#5a3ae0', DARK: '#5f4a3c', STEEL: '#7c7ca6', FAIRY: '#d070a0' };
const ORDEM_IV = [['hp', 'HP'], ['atk', 'ATQ'], ['def', 'DEF'], ['spAtk', 'ATE'], ['spDef', 'DFE'], ['speed', 'VEL']];
const tipoChip = (t, cls = '') => h(`span.tipo${cls}`, { style: `background:${CORES_TIPO[t] ?? '#777'}` }, TIPOS_PT[t] ?? t);
const faixa = (n) => (n >= 80 ? 'craque' : n >= 65 ? 'forte' : n >= 50 ? 'bom' : n >= 35 ? 'comum' : 'fraco');

const cartasProntas = new Map(); // 'conta:id' → carta
const cartasPedidas = new Map();
const chaveCarta = (conta, id) => `${conta}:${id}`;

// A carta. x: o que o motor manda em `cartas`; extra: selo em cima (entra, casa 5…)
// ref: nível médio do outro time, para mostrar a diferença. duelo: quanto ganha dos cinco do outro lado, no nível de hoje.
function carta(x, { extra = null, abre = true, cls = '', ref = null, duelo = null, conta = null, dele = false } = {}) {
  if (!x) return h(`.carta.vazia${cls}`, null, h('span.fraco', null, 'avaliando…'));
  return h(`${abre ? 'button' : 'div'}.carta.p${x.potencia}${x.shiny ? '.shiny' : ''}${cls}`, { title: abre ? `Ver de onde vem a nota ${x.nota}` : null, 'aria-label': `${x.nome}, nota ${x.nota}, potência ${x.potencia}${x.shiny ? ', shiny' : ''}`, onclick: abre ? () => abrirCarta(x, conta) : null },
    h('span.topo', null, h('span.lado', null, h('b.nt', null, String(x.nota)), h('span.pot', null, `P${x.potencia}`), x.shiny ? h('span.brilho', { title: 'Shiny' }) : null), boneco(x.especie, x.shiny, '.gr')),
    extra ? h('span.fita', null, extra) : null,
    h('span.nomec', null, x.nome), h('span.tipos', null, x.tipos.map((t) => tipoChip(t, '.mini'))),
    h('span.ivsc', null, ORDEM_IV.map(([k, n]) => h('span', { class: x.lugar?.[k] ?? '', title: `IV de ${IVS[k]}: ${x.ivs[k]} de 32` }, h('b', null, String(x.ivs[k])), n))),
    h('span.pe', null, `Nv ${I(x.nivel)}`, ref ? difNivel(x.nivel, ref, dele) : `  Q ${x.qualidade.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`),
    duelo === null ? null : h('span.duelo', { title: 'Quanto ele ganha dos cinco do outro time em duelos, com os níveis de hoje' }, 'duelos ', h('b', { class: duelo >= 0.55 ? (dele ? 'ruimc' : 'bomc') : duelo <= 0.45 ? (dele ? 'bomc' : 'ruimc') : '' }, pct(duelo))),
    x.zmove ? h('span.zc', { style: `background:${CORES_TIPO[x.zmove] ?? '#777'}`, title: `${x.zInicial ? 'TM do inicial' : 'Z-Move'} de ${TIPOS_PT[x.zmove] ?? x.zmove}, ${x.zFisico ? 'Físico' : 'Especial'}${x.aoe ? '. Também tem TM em área, que só vale na hunt' : ''}` }, `${x.zInicial ? 'TM' : 'Z'} ${TIPOS_PT[x.zmove] ?? x.zmove} ${x.zFisico ? 'Fís.' : 'Esp.'}`) : null,
    h('span.pas', null, x.passiva ? x.passiva : x.vira && x.vira.nota > x.nota ? `vira ${x.vira.nome}: ${x.vira.nota}` : ''));
}
// ▲ ou ▼ e quanto este nível passa do nível médio do outro time. Verde é sempre bom para você: no time dele, nível maior é vermelho.
const difNivel = (nivel, ref, dele = false) => { const d = nivel / ref - 1; return Math.abs(d) < 0.03 ? h('span.dif', null, ' igual') : h('span.dif', { class: d > 0 !== dele ? 'bomc' : 'ruimc', title: `Nível médio do outro time: ${I(ref)}` }, ` ${d > 0 ? '▲' : '▼'}${Math.round(Math.abs(d) * 100)}%`); };
const mediaNivel = (l) => { const v = l.filter(Boolean); return v.length ? Math.round(v.reduce((s, x) => s + x.nivel, 0) / v.length) : null; };
// Carta de uma espécie só (o Pokémon ideal, que você ainda não tem)
const cartaIdeal = (x, rotulo) => h('.carta.especie', null, h('span.topo', null, h('span.lado', null, h('b.nt', null, pct(x.chance))), boneco(x.especie, false, '.gr')),
  h('span.nomec', null, x.nome), h('span.tipos', null, x.tipos.map((t) => tipoChip(t, '.mini'))), h('span.pe', null, rotulo), h('span.pas', null, x.passiva ?? ''));

function abrirCarta(x, conta = null) {
  const d = $('#dlg');
  const linha = (nome, v, max, texto) => h('tr', null, h('th', { scope: 'row' }, nome), h('td', null, h('.trilhoc', null, (() => { const i = h('i'); i.style.width = `${Math.round((v / max) * 100)}%`; return i; })())), h('td.n', null, `${n1(v)} de ${max}`), h('td', null, texto));
  const p = x.partes;
  const trocar = ORDEM_IV.filter(([k]) => x.lugar?.[k] === 'ruim').map(([k]) => IVS[k]);
  d.replaceChildren(h('.verso', null, carta(x, { abre: false }), h('div', null,
    h('h1', null, `${x.nome}: ${x.nota} de 100`),
    h('table.contas', null, h('tbody', null,
      linha('Luta', p.luta, 50, `ganha ${pct(x.vence)} dos duelos no mesmo nível`),
      linha('IVs', p.ivs, 20, x.certos === null ? '' : `soma ${x.total} de 192; lugar melhor que ${x.certos}% dos jeitos possíveis`),
      linha('Qualidade', p.qualidade, 10, x.qualidade.toLocaleString('pt-BR', { minimumFractionDigits: 3 })),
      linha('Potência', p.potencia, 12, `P${x.potencia}`),
      linha('Shiny', p.shiny, 8, x.shiny ? 'sim' : 'não'))),
    x.passiva ? h('p', null, h('b', null, `Passiva ${x.passiva}. `), x.passivaVale > 0 ? `Ela já está na parte da luta, e vale ${x.passivaVale} ${x.passivaVale === 1 ? 'ponto' : 'pontos'} da nota.` : 'Ela já está na parte da luta, mas quase não muda os duelos dele.') : h('p.fraco', null, 'Esta espécie não tem passiva no PvP.'),
    x.vira ? h('p', null, `Evoluindo para ${x.vira.nome}, a nota vai para `, h('b', { class: x.vira.nota > x.nota ? 'bom' : '' }, String(x.vira.nota)), '.') : null,
    trocar.length ? h('p', null, `IV baixo onde faz falta: ${trocar.join(', ')}.`) : null,
    h('p.fraco', null, 'O nível e o refino não entram na nota: ela diz quanto o Pokémon vale por ele mesmo.'),
    conta && x.id ? h('p', { id: 'pesonivel' }, h('span.fraco', null, 'Vendo quanto o nível pesa no PvP…')) : null,
    h('.linha', null, h('button.forte', { onclick: () => d.close() }, 'Fechar')))));
  d.oncancel = null;
  d.showModal();
  pintarBonecos();
  if (conta && x.id) pesoDoNivel(conta, x);
}
// Na carta aberta: o que o nível de hoje faz contra quem você enfrenta
async function pesoDoNivel(conta, x) {
  const r = await mandar('nivelDaCarta', { id: conta, pokemon: x.id });
  const p = $('#pesonivel');
  if (!p) return;
  const v = r?.r;
  if (!v) { p.replaceChildren(h('span.fraco', null, r?.erro ?? 'Não deu para ver o peso do nível.')); return; }
  const t = textoTempo(v.tempo);
  p.replaceChildren(h('b', null, 'Nível no PvP. '), `Com o nível de hoje (${I(v.nivel)}) ele ganha ${pct(v.hoje)} dos duelos contra quem você enfrenta. No nível típico deles (${I(v.ref)}) ganharia ${pct(v.igual)}. No ${I(v.alvo)}, ${pct(v.mais)}${t ? `: ${t}` : ''}.`);
}
const textoTempo = (t) => { const c = tempo(t?.casa); const u = tempo(t?.hunt); return [c ? `${c} na casa` : null, u ? `${u} na hunt` : null].filter(Boolean).join(' ou '); };

// Pede as cartas que ainda não vieram e redesenha quando chegam
async function pedirCartas(conta, ids, repetir = false) {
  const faltam = ids.filter((id) => (repetir || !cartasProntas.has(chaveCarta(conta, id))) && Date.now() - (cartasPedidas.get(chaveCarta(conta, id)) ?? 0) > 30e3);
  if (!faltam.length) return;
  for (const id of faltam) cartasPedidas.set(chaveCarta(conta, id), Date.now());
  for (let i = 0; i < faltam.length; i += 24) {
    const r = await mandar('cartas', { id: conta, ids: faltam.slice(i, i + 24) });
    for (const x of r?.r ?? []) cartasProntas.set(chaveCarta(conta, x.id), x);
    if (r?.r?.length) desenhar();
  }
}
const mediaNotas = (l) => { const v = l.filter(Boolean); return v.length ? Math.round(v.reduce((s, x) => s + x.nota, 0) / v.length) : null; };

// ---- Aba Cartas: todos os Pokémon da conta ----
let listaCartas = null; // { conta, em, l: [{ id, nivel }] }
let formaCartas = { ordem: 'nota', passiva: false, p5: false, shiny: false, mostrar: 60 };
async function lerListaCartas(conta) {
  if (listaCartas?.conta === conta && Date.now() - listaCartas.em < 30e3) return;
  listaCartas = { conta, em: Date.now(), l: listaCartas?.conta === conta ? listaCartas.l : null };
  const r = await acao('cartasLista', { id: conta });
  if (Array.isArray(r)) { listaCartas = { conta, em: Date.now(), l: r }; desenhar(); }
}
function abaCartas(c) {
  lerListaCartas(c.conta);
  const l = listaCartas?.conta === c.conta ? listaCartas.l : null;
  if (!l) return h('.vazio', null, 'Lendo os Pokémon desta conta…');
  if (!l.length) return h('.vazio', null, 'Nenhum Pokémon nesta conta.');
  pedirCartas(c.conta, l.map((x) => x.id));
  const F = formaCartas;
  const caixa = (k, rot) => h('label.chave', null, h('input', { type: 'checkbox', checked: F[k], onchange: (e) => { F[k] = e.target.checked; desenhar(true); } }), rot);
  const prontas = l.map((x) => cartasProntas.get(chaveCarta(c.conta, x.id))).filter(Boolean);
  const noTime = new Set(c.time.map((x) => x.id));
  const ORD = { nota: (a, b) => b.nota - a.nota, nivel: (a, b) => b.nivel - a.nivel, vira: (a, b) => Math.max(b.nota, b.vira?.nota ?? 0) - Math.max(a.nota, a.vira?.nota ?? 0) };
  const ver = prontas.filter((x) => (!F.passiva || x.passiva) && (!F.p5 || x.potencia === 5) && (!F.shiny || x.shiny)).sort(ORD[F.ordem]);
  return h('div', null,
    h('.linha', { style: 'margin:14px 0' }, h('label', null, 'Ordem ', h('select', { onchange: (e) => { F.ordem = e.target.value; e.target.blur(); desenhar(true); } }, [['nota', 'Maior nota'], ['nivel', 'Maior nível'], ['vira', 'Maior nota depois de evoluir']].map(([v, n]) => h('option', { value: v, selected: F.ordem === v }, n)))),
      caixa('passiva', 'Só com passiva'), caixa('p5', 'Só P5'), caixa('shiny', 'Só shiny')),
    prontas.length < l.length ? h('p.fraco', null, `Avaliando: ${prontas.length} de ${l.length}.`) : h('p.fraco', null, `${ver.length} de ${l.length} Pokémon. Clique numa carta para ver de onde vem a nota.`),
    legendaCartas(),
    h('.baralho', null, ver.slice(0, F.mostrar).map((x) => carta(x, { conta: c.conta, extra: noTime.has(x.id) ? 'no time' : null }))),
    ver.length > F.mostrar ? h('.linha', { style: 'margin-top:14px' }, h('button', { onclick: () => { F.mostrar += 60; desenhar(true); } }, 'Mostrar mais')) : null);
}
const legendaCartas = () => h('p.legendac', null, 'Potência: ', [1, 2, 3, 4, 5].map((p) => h(`span.pote.p${p}`, null, `P${p}`)), h('span.pote.shiny', null, '★ shiny'), ' IV ', h('span.bomc', null, 'verde'), ' está alto e no lugar certo; ', h('span.ruimc', null, 'vermelho'), ' está baixo onde faz falta.');

// O time de hoje em cartas (na aba Meu time)
function timeEmCartas(c) {
  const ids = c.time.map((x) => x.id);
  if (!ids.length) return null;
  pedirCartas(c.conta, ids);
  const l = ids.map((id) => cartasProntas.get(chaveCarta(c.conta, id)) ?? null);
  const m = mediaNotas(l);
  return h('div', null, h('h2', null, m === null ? 'Seu time em cartas' : `Seu time em cartas: nota média ${m}`), h('.baralho', null, c.time.map((t, i) => carta(l[i], { conta: c.conta, extra: t.luta ? `casa ${t.casa + 1}` : 'fora da luta' }))));
}

// ---- Adversários em cartas ----
let rivalCartas = null; // nick aberto
const rivaisVistos = new Map(); // 'conta:nick' → { r } ou { pedindo } ou { erro }
async function verCartasDe(conta, nick) {
  const k = `${conta}:${nick}`;
  if (procura.nick !== nick) { rivalCartas = nick; procura.nick = null; }
  if (rivaisVistos.get(k)?.r || rivaisVistos.get(k)?.pedindo) { desenhar(true); return; }
  rivaisVistos.set(k, { pedindo: true });
  desenhar(true);
  const time = await mandar('rivalTime', { id: conta, nick });
  if (time?.r) { rivaisVistos.set(k, { pedindo: true, base: time.r }); desenhar(); }
  const r = await mandar('verRival', { id: conta, nick });
  rivaisVistos.set(k, r?.r ? { r: r.r } : { erro: r?.erro ?? 'Não deu para estudar esse adversário.', base: time?.r });
  desenhar();
}
const botaoCartas = (c, nick) => h('button', { 'aria-expanded': String(rivalCartas === nick), onclick: () => { if (rivalCartas === nick) { rivalCartas = null; desenhar(true); } else verCartasDe(c.conta, nick); } }, rivalCartas === nick ? 'Fechar cartas' : 'Ver cartas');

function painelIdeal(ideal, contra, ganha) {
  const m = ideal.molde;
  const bate = (t) => (t.quantos ? `forte contra ${t.quantos} de ${t.de}${t.bate.length && t.de <= 5 ? ` (${t.bate.join(', ')})` : ''}` : 'vai bem no conjunto, mesmo sem vantagem de tipo');
  return h('.ideal', null, h('p.frase', null, 'Tipo ideal: ', ideal.tipos.map((t, i) => [i ? ' ' : '', tipoChip(t.tipo)]), ideal.passivas.length ? [' com passiva ', h('b', null, ideal.passivas.join(' ou '))] : null, '.'),
    h('ul', null, ideal.tipos.map((t) => h('li', null, h('b', null, TIPOS_PT[t.tipo] ?? t.tipo), `: ${bate(t)}.`))),
    h('p.fraco', null, `${ideal.sai ? `Testado no lugar de ${ideal.sai}` : 'Testado na vaga livre'}, com nível ${I(m.nivel)}, P${m.potencia} e qualidade ${m.qualidade.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}, parecido com o seu time. ${ganha ? 'Você já ganha quase sempre; estes são os que mais sobram nos duelos.' : `O número é a chance de vitória ${contra}.`}`),
    h('.baralho', null, ideal.exemplos.map((x) => cartaIdeal(ganha ? { ...x, chance: x.duelo } : x, ganha ? 'dos duelos' : 'de vitórias'))),
    h('.linha', { style: 'margin-top:12px' }, ideal.tipos.map((t) => h('button', { onclick: () => { formaReforco.tipo = t.tipo; reforcos = null; irPara('reforcos'); } }, `Procurar ${TIPOS_PT[t.tipo] ?? t.tipo} à venda`))));
}
function painelRival(c, nick) {
  const v = rivaisVistos.get(`${c.conta}:${nick}`);
  const base = v?.r ?? v?.base; // o time dele chega antes do estudo
  const time = v?.r?.time ?? v?.base?.cartas;
  const m = time ? mediaNotas(time) : null;
  const r = v?.r;
  const daqui = E.pvp.ocupado?.conta === c.conta ? E.pvp.ocupado : null;
  return h('.painelr', null,
    h('h2', null, m === null ? `Time de ${nick}` : `Time de ${nick}: nota média ${m}, nível médio ${I(mediaNivel(time))}`),
    base?.procurado ? h('p.fraco', null, deOnde(base.procurado)) : null,
    time ? h('.baralho', null, time.map((x, i) => carta(x, { extra: `casa ${x.casa + 1}${base.casasReais ? '' : '?'}`, dele: true, ref: r?.niveis?.meu ?? null, duelo: r?.duelosDele?.[i] ?? null }))) : h('.vazio', null, 'Montando as cartas…'),
    time && !r ? arena(daCasa(c.time), deleNaArena(time, base), base.casasReais) : null,
    v?.erro ? h('.aviso.ruim', null, v.erro, ' ', h('button', { onclick: () => { rivaisVistos.delete(`${c.conta}:${nick}`); verCartasDe(c.conta, nick); } }, 'Tentar de novo')) : null,
    v?.pedindo ? h('.vazio', null, `Procurando a melhor formação contra ele${daqui ? `: ${daqui.pct}%` : ''}. Leva perto de meio minuto.`) : null,
    r ? [
      blocoNiveis(r.niveis, r.hoje, 'dele'),
      h('h2', null, r.muda ? 'Sua melhor formação contra ele' : 'Seu time de hoje já é a melhor formação contra ele'),
      h('p.frase', null, r.muda ? [`Ganha `, h('b.bom', null, pct(r.melhor)), ` das lutas simuladas. Hoje você ganha ${pct(r.hoje)}.`] : ['Ganha ', h('b', null, pct(r.hoje)), ' das lutas simuladas.'], r.saem.length ? ` Sai: ${r.saem.join(', ')}.` : ''),
      h('.formacao', null, arena(r.formacao.map((x) => ({ id: x.id, nome: x.carta?.nome, especie: x.carta?.especie, shiny: x.carta?.shiny, casa: x.casa })), deleNaArena(time, base), base.casasReais),
        h('.baralho', null, r.formacao.map((x) => carta(x.carta, { conta: c.conta, extra: `${x.novo ? 'entra, ' : ''}casa ${x.casa + 1}`, ref: r.niveis?.dele ?? null, duelo: x.duelo ?? null })))),
      h('p.fraco', null, 'O jogo só mostra o adversário quando a partida começa, então esta formação serve de referência: não dá para trocar no meio da fila.'),
      h('h2', null, 'O Pokémon ideal para vencer este time'), painelIdeal(r.ideal, 'contra ele', r.hoje > 0.95),
      blocoZRival(c, nick),
    ] : null);
}
const deOnde = (p) => `${{ perfil: 'Time de agora, lido do perfil dele no jogo', tracker: 'Time da última partida dele no tracker do site: espécie, nível e shiny são certos; IVs, qualidade e potência são estimados', partida: 'Time da última partida contra você' }[p.fonte]}, ${quando(p.em)}.${p.stats ? ` ${p.stats.pontos ? `${I(p.stats.pontos)} pontos no Ranqueado. ` : ''}Venceu ${p.stats.vitorias} das últimas ${p.stats.partidas} partidas.` : ''}`;
const daCasa = (time) => time.filter((x) => x.luta).map((x) => ({ id: x.id, nome: x.nome, especie: x.especie, shiny: x.shiny, casa: x.casa }));
const deleNaArena = (time, base) => time.map((x, i) => ({ id: `d${i}`, nome: x.nome, especie: x.especie, shiny: x.shiny, casa: base.casas[i] }));
// O tabuleiro inteiro: o time dele em cima, virado para o seu, embaixo
const INICIO_FILEIRA = FILEIRAS.map((_, f) => FILEIRAS.slice(0, f).reduce((s, n) => s + n, 0));
function arena(meus, deles, reais) {
  const casa = (l, k, cls) => { const p = l.find((x) => x.casa === k); return h(`.casa${cls}`, { class: p ? `tem ${bonecosProntos.has(chaveBoneco(p.especie, p.shiny)) ? 'comboneco' : ''}` : '', title: p ? `${p.nome ?? 'Pokémon'} na casa ${k + 1}` : `casa ${k + 1}` }, p ? [boneco(p.especie, p.shiny), h('span.nm', null, p.nome ?? '?')] : ''); };
  const fila = (l, f, cls, virada) => h('.f', null, Array.from({ length: FILEIRAS[f] }, (_, j) => casa(l, INICIO_FILEIRA[f] + (virada ? FILEIRAS[f] - 1 - j : j), cls)));
  return h('.arena.tab.mini', null, h('.fraco.lado1', null, reais ? 'time dele, nas casas que vi na partida' : 'time dele, casas prováveis'),
    [4, 3, 2, 1, 0].map((f) => fila(deles, f, '.dele', true)), h('.meio'), [0, 1, 2, 3, 4].map((f) => fila(meus, f, '', false)), h('.fraco.lado1', null, 'seu time'),
    reais ? null : h('p.fraco', null, 'O jogo não mostra a casa de quem você ainda não enfrentou. Aqui está onde ele costuma pôr cada um sozinho: a fileira bate em 6 de cada 10. Depois da primeira partida contra ele, fica a posição de verdade.'));
}
// Diferença de nível: o que ela tira ou dá, quanto falta e quem upar primeiro
function blocoNiveis(n, hoje, quem) {
  if (!n) return null;
  const d = n.dele / n.meu - 1;
  const p = n.delePvp / n.meuPvp - 1;
  const peso = hoje - n.igual;
  const alguem = quem === 'dele' ? 'o dele' : 'o deles';
  return h('.niveis', null, h('h2', null, 'Diferença de nível'),
    h('p.frase', null, `Seu nível médio é ${I(Math.round(n.meu))} e ${alguem} é ${I(Math.round(n.dele))}`, Math.abs(d) < 0.03 ? ', praticamente igual.' : [': ', h('b', { class: d > 0 ? 'ruim' : 'bom' }, `${Math.round(Math.abs(d) * 100)}% ${d > 0 ? 'acima' : 'abaixo'} do seu`), '.']),
    h('ul', null,
      Math.abs(d) < 0.03 ? null : h('li', null, `O jogo encurta os níveis no PvP: dentro da luta essa diferença vira ${Math.round(Math.abs(p) * 100)}%.`),
      h('li', null, `Com o seu time no nível ${quem === 'dele' ? 'dele' : 'deles'}, você ganharia `, h('b', null, pct(n.igual)), ` das lutas. Hoje ganha ${pct(hoje)}. `, Math.abs(peso) < 0.03 ? 'O nível quase não pesa aqui: o que decide é o time e a posição.' : peso < 0 ? `A diferença de nível te custa ${Math.round(-peso * 100)}% das lutas.` : `Seu nível maior te dá ${Math.round(peso * 100)}% das lutas.`),
      h('li', null, hoje < 0.5 ? (n.vira ? `Para passar da metade das lutas só com nível, seu time precisa de uns ${Math.round((n.vira - 1) * 100)}% a mais: perto do nível ${I(Math.round(n.meu * n.vira))} de média.` : `Só com nível não resolve: nem com ${Math.round((n.limite - 1) * 100)}% a mais você passaria da metade. Troque alguém do time.`)
        : (n.vira ? `Você ainda ganha mais da metade mesmo com até ${Math.round((1 - n.vira) * 100)}% menos nível.` : 'Você ganharia mais da metade mesmo com metade do nível.')),
      n.upar.length ? n.upar.map((u, i) => h('li', null, i ? 'Depois ' : 'Quem mais vale upar: ', h('b', null, u.nome), `, do ${I(u.de)} para o ${I(u.para)}: vai para ${pct(u.chance)}${textoTempo(u.tempo) ? `. Leva ${textoTempo(u.tempo)}` : ''}.`)) : h('li', null, 'Subir 30% o nível de um Pokémon só não muda quase nada aqui.')));
}
// Suas partidas de verdade, por diferença de nível
function blocoPorNivel(c) {
  const x = c.porNivel;
  if (!x) return null;
  const nome = { acima: 'Time dele mais de 20% acima do seu', parecido: 'Nível parecido', abaixo: 'Time dele mais de 20% abaixo do seu' };
  return h('div', null, h('h2', null, 'Suas partidas por diferença de nível'),
    h('p.fraco', null, `Nas últimas ${I(x.total)} partidas com o time guardado. Seu nível médio de hoje: ${I(Math.round(x.meu))}. O típico de quem você enfrenta: ${I(Math.round(x.dele))}.`),
    h('.rola', null, h('table', null, h('thead', null, h('tr', null, h('th', null, 'Adversário'), h('th.n', null, 'Partidas'), h('th.n', null, 'Suas vitórias'))),
      h('tbody', null, x.faixas.map((f) => h('tr', null, h('td', null, nome[f.k]), h('td.n', null, I(f.n)), h('td.n', null, f.n ? h('span', { class: f.v / f.n >= 0.55 ? 'bom' : f.v / f.n <= 0.45 ? 'ruim' : '' }, `${pct(f.v / f.n)}`) : '–')))))));
}

// Nas tabelas: o nível médio do time dele perto do seu
function nivelDoTime(c, time) {
  const m = (l) => { const v = l.map((t) => t.nivel).filter((n) => n > 0); return v.length ? v.reduce((s, n) => s + n, 0) / v.length : null; };
  const [dele, meu] = [m(time), m(c.time.filter((t) => t.luta))];
  return dele ? h('small.nivelt', null, `Nível médio ${I(dele)}`, meu ? difNivel(dele, meu, true) : '') : null;
}

// ---- Procurar jogador pelo nick ----
let procura = { texto: '', nick: null, erro: null, buscando: false };
async function procurarJogador(c) {
  const texto = procura.texto.trim();
  if (!texto || procura.buscando) return;
  Object.assign(procura, { buscando: true, erro: null, nick: null });
  rivalCartas = null;
  desenhar(true);
  const r = await mandar('acharJogador', { id: c.conta, nick: texto });
  procura.buscando = false;
  if (!r?.r) { procura.erro = r?.erro ?? 'Não deu para procurar agora.'; desenhar(true); return; }
  procura.nick = r.r.nick;
  rivaisVistos.delete(`${c.conta}:${procura.nick}`);
  verCartasDe(c.conta, procura.nick);
}
function blocoProcura(c) {
  const nicks = [...new Set([...(c.rivais ?? []).map((x) => x.nick), ...(c.analise?.confrontos ?? []).map((x) => x.nick)])].slice(0, 200);
  return h('div', null, h('h2', null, 'Procurar jogador'),
    h('p.fraco', null, 'Escreva o nick de qualquer jogador para ver o time de PvP dele em cartas, a diferença de nível, a sua melhor formação e o Pokémon ideal contra ele.'),
    h('form.linha', { style: 'margin-top:10px', onsubmit: (e) => { e.preventDefault(); procurarJogador(c); } },
      h('input', { type: 'text', 'aria-label': 'Nick do jogador', placeholder: 'Nick do jogador', maxLength: 80, value: procura.texto, list: 'nicks', autocomplete: 'off', spellcheck: false, oninput: (e) => { procura.texto = e.target.value; } }),
      h('datalist', { id: 'nicks' }, nicks.map((n) => h('option', { value: n }))),
      h('button.forte', { type: 'submit', disabled: procura.buscando }, procura.buscando ? 'Procurando…' : 'Procurar'),
      procura.nick ? h('button', { type: 'button', onclick: () => { procura.nick = null; desenhar(true); } }, 'Fechar') : null),
    procura.erro ? h('.aviso.ruim', { style: 'margin-top:10px' }, procura.erro) : null,
    procura.nick ? h('.caixar', null, painelRival(c, procura.nick)) : null);
}
// O que mais falta ao time contra todo mundo
function blocoIdeal(c) {
  const x = c.ideal;
  const velho = x && x.time !== c.time.filter((t) => t.luta).map((t) => `${t.id}:${t.casa}`).join();
  const b = botao(x ? 'Procurar de novo' : 'Descobrir', async () => { recado('Testando perto de 400 espécies no seu time. Leva perto de um minuto.'); if (await acao('verIdeal', { id: c.conta })) recado('Pronto.', 'pvp'); }, x && !velho ? '' : '.forte');
  return h('div', null, h('h2', null, 'Que Pokémon falta no seu time'),
    x && !velho ? [h('p.fraco', null, `Contra ${I(x.adversarios)} times que você enfrentou. Hoje seu time ganha ${pct(x.hoje)} na simulação. Feito ${quando(x.em)}.`), painelIdeal(x.ideal, 'contra todos eles', false), blocoNiveis(x.niveis, x.hoje, 'deles')]
      : h('p.fraco', null, velho ? 'Seu time mudou depois da última vez.' : 'Testa cada espécie no lugar de quem menos ajuda hoje, contra os times que você enfrentou, e diz que tipo ganharia mais.'),
    h('.linha', { style: 'margin-top:10px' }, b));
}

// ---- Nota nas listas ----
const notasProntas = new Map();
const notasPedidas = new Map();
const fichasDeNota = new Map();
const chaveNota = (f) => [f.speciesId, f.potencia, f.quality, f.shiny ? 1 : 0, Object.values(f.ivs ?? {}).join('.'), f.tmElemental ?? '', f.tmAoe ? 1 : 0].join('|');
function seloNota(f) {
  if (!f?.speciesId || !f.ivs) return null;
  const k = chaveNota(f);
  fichasDeNota.set(k, f);
  const n = notasProntas.get(k);
  return h('span.n100', { 'data-n': k, class: n ? faixa(n) : '', title: 'Nota de 0 a 100, a mesma da carta' }, n ? String(n) : null);
}
async function pintarNotas() {
  const faltam = [...new Set([...document.querySelectorAll('.n100:empty')].map((x) => x.dataset.n))].filter((k) => Date.now() - (notasPedidas.get(k) ?? 0) > 60e3);
  for (let i = 0; i < faltam.length; i += 24) {
    const lote = faltam.slice(i, i + 24);
    for (const k of lote) notasPedidas.set(k, Date.now());
    const r = await mandar('notas', { l: lote.map((k) => fichasDeNota.get(k)) });
    (r?.r ?? []).forEach((n, j) => { if (n) { notasProntas.set(lote[j], n); for (const el of document.querySelectorAll('.n100:empty')) if (el.dataset.n === lote[j]) { el.textContent = String(n); el.classList.add(faixa(n)); } } });
  }
}
