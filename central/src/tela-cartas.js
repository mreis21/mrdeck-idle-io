// Cartas dos Pokémons: nota de 0 a 100, IVs, cor pela potência e moldura dourada para shiny.
const CORES_TIPO = { NORMAL: '#9a9a7a', FIRE: '#e8662a', WATER: '#4a86e8', ELECTRIC: '#d9a514', GRASS: '#4f9e3a', ICE: '#4fb3bf', FIGHTING: '#b8392f', POISON: '#94409a', GROUND: '#b98a3c', FLYING: '#7f78d8', PSYCHIC: '#e0487c', BUG: '#85961c', ROCK: '#93803a', GHOST: '#64509a', DRAGON: '#5a3ae0', DARK: '#5f4a3c', STEEL: '#7c7ca6', FAIRY: '#d070a0' };
const DIZ_IV = { topo: ', topado', alto: ', muito alto', nada: '. Ele quase não usa', pouco: '. Muda pouco a luta dele', ruim: ', baixo onde ele usa' };
// "bate de Ataque Especial": de onde sai o dano dele, ou do que ele vai virar
const doQueBate = (u) => { if (!u) return ''; const esp = u.ataque === 'especial'; const p = u.parte; return p >= 70 ? `${esp ? 'Ataque Especial' : 'Ataque'} (${p}% do dano)` : 'Ataque e Ataque Especial, quase meio a meio'; };
const ORDEM_IV = [['hp', 'HP'], ['atk', 'ATQ'], ['def', 'DEF'], ['spAtk', 'ATE'], ['spDef', 'DFE'], ['speed', 'VEL']];
const tipoChip = (t, cls = '') => h(`span.tipo${cls}`, { style: `background:${CORES_TIPO[t] ?? '#777'}` }, TIPOS_PT[t] ?? t);
const faixa = (n) => (n >= 80 ? 'craque' : n >= 65 ? 'forte' : n >= 50 ? 'bom' : n >= 35 ? 'comum' : 'fraco');

const classeGeral = (g) => (g >= 110 ? 'lenda mito' : g > 100 ? 'lenda' : '');
const notaGrande = (n, ger) => [h(`b.nt${n > 99 ? '.tres' : ''}`, null, String(n)), ger ? h('small.ger', { title: 'Nota geral: nível, shiny, potência, qualidade, IVs no lugar e espécie. Acima de 100 é Lenda, de 110 em diante é Mítico.' }, ger >= 110 ? 'MÍTICO' : ger > 100 ? 'LENDA' : 'GERAL') : null];
const cartasProntas = new Map(); // 'conta:id' → carta
const cartasPedidas = new Map();
const chaveCarta = (conta, id) => `${conta}:${id}`;

// A carta. x: o que o motor manda em `cartas`; extra: selo em cima (entra, casa 5…)
// ger: a nota geral do Ranking (conta o nível), no lugar da nota da carta; acima de 100 é carta de lenda
function carta(x, { extra = null, abre = true, cls = '', conta = null, ger = null, lugar = 0 } = {}) {
  if (!x) return h(`.carta.vazia${cls}`, null, h('span.fraco', null, 'avaliando…'));
  return h(`${abre ? 'button' : 'div'}.carta.p${x.potencia}${x.shiny ? '.shiny' : ''}${ger > 100 ? '.lenda' : ''}${ger >= 110 ? '.mito' : ''}${cls}`, { title: abre ? `Ver de onde vem a nota ${x.nota}` : null, 'aria-label': `${x.nome}, nota ${ger ?? x.nota}, potência ${x.potencia}${x.shiny ? ', shiny' : ''}`, onclick: abre ? () => (conta && x.id ? abrirPokemon(conta, x.id) : abrirCarta(x)) : null },
    h('span.topo', null, h('span.lado', null, notaGrande(ger ?? x.nota, ger), h('span.pot', null, `P${x.potencia}`), x.shiny ? h('span.brilho', { title: 'Shiny' }) : null, (() => { const l = ger ? null : melhorLugar(x.posicoes); return l ? icoLugar(l.pos, '.nac') : null; })()), comEnfeite(boneco(x.especie, x.shiny, '.gr'), enfeite(x.especie, lugar))),
    extra ? h('span.fita', null, extra) : null,
    h('span.nomec', null, x.nome), h('span.tipos', null, x.tipos.map((t) => tipoChip(t, '.mini'))),
    h('span.ivsc', null, ORDEM_IV.map(([k, n]) => h('span', { class: `iv-${x.lugar?.[k] ?? 'meio'}`, title: `IV de ${IVS[k]}: ${x.ivs[k]} de 32${DIZ_IV[x.lugar?.[k]] ?? ''}` }, h('b', null, String(x.ivs[k])), n))),
    h('span.pe', null, `Nv ${I(x.nivel)}`, `  Q ${x.qualidade.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`),
    x.zmove ? h('span.zc', { style: `background:${CORES_TIPO[x.zmove] ?? '#777'}`, title: `${x.zInicial ? 'TM do inicial' : 'Z-Move'} de ${TIPOS_PT[x.zmove] ?? x.zmove}, ${x.zFisico ? 'Físico' : 'Especial'}${x.aoe ? '. Também tem TM em área, que só vale na hunt' : ''}` }, `${x.zInicial ? 'TM' : 'Z'} ${TIPOS_PT[x.zmove] ?? x.zmove} ${x.zFisico ? 'Fís.' : 'Esp.'}`) : null,
    h('span.pas', null, x.passiva ? x.passiva : x.vira && x.vira.nota > x.nota ? `vira ${x.vira.nome}: ${x.vira.nota}` : ''));
}
function abrirCarta(x) {
  const d = $('#dlg');
  d.replaceChildren(h('.verso', null, carta(x, { abre: false }), h('div', null, contasDaNota(x), x.posicoes ? [h('h2', null, 'Posição no servidor'), quadroPosicoes(x.posicoes)] : null, h('.linha', null, h('button.forte', { onclick: () => d.close() }, 'Fechar')))));
  d.oncancel = null;
  d.showModal();
  pintarBonecos();
}
function contasDaNota(x) {
  const linha = (nome, v, max, texto) => h('tr', null, h('th', { scope: 'row' }, nome), h('td', null, h('.trilhoc', null, (() => { const i = h('i'); i.style.width = `${Math.round((v / max) * 100)}%`; return i; })())), h('td.n', null, `${n1(v)} de ${max}`), h('td', null, texto));
  const p = x.partes;
  const trocar = ORDEM_IV.filter(([k]) => x.lugar?.[k] === 'ruim').map(([k]) => IVS[k]);
  return h('div', null,
    h('h1', null, `${x.nome}: ${x.nota} de 100`),
    h('table.contas', null, h('tbody', null,
      linha('Luta', p.luta, 50, `ganha ${pct(x.vence)} dos duelos no mesmo nível`),
      linha('IVs', p.ivs, 20, x.certos === null ? '' : `soma ${x.total} de 192; lugar melhor que ${x.certos}% dos jeitos possíveis`),
      linha('Qualidade', p.qualidade, 10, x.qualidade.toLocaleString('pt-BR', { minimumFractionDigits: 3 })),
      linha('Potência', p.potencia, 12, `P${x.potencia}`),
      linha('Shiny', p.shiny, 8, x.shiny ? 'sim' : 'não'))),
    x.passiva ? h('p', null, h('b', null, `Passiva ${x.passiva}. `), x.passivaVale > 0 ? `Ela já está na parte da luta, e vale ${x.passivaVale} ${x.passivaVale === 1 ? 'ponto' : 'pontos'} da nota.` : 'Ela já está na parte da luta, mas quase não muda os duelos dele.') : h('p.fraco', null, 'Esta espécie não tem passiva no PvP.'),
    x.usa ? h('p', null, h('b', null, x.usa.vira ? `Vira ${x.usa.vira.nome}, que bate de ` : 'Bate de '), `${doQueBate(x.usa)}. `, ['atk', 'spAtk'].filter((k) => x.lugar?.[k] === 'nada' && x.ivs[k] >= 22).map((k) => `O ${x.ivs[k]} de ${IVS[k]} não ajuda, porque ele quase não usa. `), trocar.length ? `IV baixo onde faz falta: ${trocar.join(', ')}.` : 'Nenhum IV baixo onde ele usa.') : null,
    h('p.fraco', null, 'O nível e o refino não entram na nota: ela diz quanto o Pokémon vale por ele mesmo.'));
}
// Na carta aberta: o que o nível de hoje faz nos duelos
async function pesoDoNivel(conta, x) {
  const r = await mandar('nivelDaCarta', { id: conta, pokemon: x.id });
  const p = $('#pesonivel');
  if (!p) return;
  const v = r?.r;
  if (!v) { p.replaceChildren(h('span.fraco', null, r?.erro ?? 'Não deu para ver o peso do nível.')); return; }
  const t = textoTempo(v.tempo);
  p.replaceChildren(h('b', null, 'Nível no PvP. '), `Com o nível de hoje (${I(v.nivel)}) ele ganha ${pct(v.hoje)} dos duelos de treino. No nível do meio do treino (${I(v.ref)}) ganharia ${pct(v.igual)}. No ${I(v.alvo)}, ${pct(v.mais)}${t ? `: ${t}` : ''}.`);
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

const legendaCartas = () => h('p.legendac', null, 'Potência: ', [1, 2, 3, 4, 5].map((p) => h(`span.pote.p${p}`, null, `P${p}`)), h('span.pote.shiny', null, '★ shiny'), ' IV ', h('b.ivl.iv-topo', null, '32'), ' topado, ', h('b.ivl.iv-alto', null, '28'), ' muito alto, ', h('span.ruimc', null, 'vermelho'), ' baixo onde faz falta, ', h('span.apagado', null, 'apagado'), ' ele quase não usa.');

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
