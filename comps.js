// O guia de comps: as melhores do Ranqueado de S+ a E, geral e por elo, com posição, papel de cada um e o que existe no servidor para montar.
// As notas vêm de pvp.json, que o MRdeck refaz com o que lê no tracker público do jogo. As contas de montar rodam no navegador (pasta sim/).
'use strict';
const ELOS_G = [['geral', 'Geral'], ['bronze', 'Bronze'], ['prata', 'Prata'], ['ouro', 'Ouro'], ['platina', 'Platina'], ['diamante', 'Diamante'], ['mestre', 'Mestre'], ['topo', 'Top 100']];
const ABAS_G = [['comps', 'Comps'], ['servidor', 'Times do servidor'], ['pokemons', 'Pokémons'], ['montar', 'Montar com gemas'], ['posicao', 'Posição e dicas']];
const LETRAS = [['S+', '#ffd25a'], ['S', '#ff9a4f'], ['A', '#e27bd9'], ['B', '#9f8cff'], ['C', '#5fc3da'], ['D', '#83bd69'], ['E', '#a2949a']];
const CORTES = { comp: [4, 8, 13, 19, 26, 36], poke: [12, 28, 48, 75, 105, 135] }; // a distância até as melhores do elo
const letra = (falta, q = 'comp') => { const i = CORTES[q].findIndex((c) => falta <= c); return i < 0 ? 6 : i; };
const PAPEL = { tank: ['Tanque', 'segura a pancada'], fighter: ['Linha de frente', 'aguenta e bate'], dps: ['Atacante', 'bate forte e cai rápido'], ranged: ['Atirador', 'bate de longe'] };
const FILAS_G = [[6, 2], [8, 1], [8, 1], [4, 3], [4, 3]];
const lugarDe = (casa) => { let k = casa; for (let f = 0; f < 5; f++) { const [n, de] = FILAS_G[f]; if (k < n) { const c = de + k; return { fila: f + 1, col: c, lado: c <= 3 ? 'na esquerda' : c >= 6 ? 'na direita' : 'no meio' }; } k -= n; } return null; };
const ondeFica = (casa) => { const l = lugarDe(casa); return l ? `${l.fila}ª fileira, ${l.lado}` : ''; };
// O que ele faz naquela casa: um tanque lá atrás está sendo protegido, e um atirador na frente está segurando
const fazAli = (papel, casa) => { const f = lugarDe(casa)?.fila ?? 1; return f === 1 && papel === 'ranged' ? 'segura a frente enquanto bate' : f === 1 ? (papel === 'dps' ? 'já chega batendo' : 'segura a pancada') : f >= 3 && papel !== 'ranged' ? 'entra depois, protegido' : PAPEL[papel][1]; };

// ---- Os dados do guia: o que o MRdeck acabou de mandar ou, sem ele, a edição que veio com o site ----
let GUIA = null; let pedindoGuia = null;
function abrirGuia() {
  const um = (u) => fetch(u, { signal: AbortSignal.timeout(15e3) }).then((r) => (r.ok ? r.json() : null)).then((j) => (j?.v === 1 ? j : null)).catch(() => null);
  return (pedindoGuia ??= Promise.all([um(`pvp.json?v=${VERSAO_SIM}`), NO_AR ? um(`${NOVOS}pvp.json`) : null]).then(([a, b]) => {
    if (!a && !b) { pedindoGuia = null; return null; } const g = b?.guia?.comps?.length && b.guia.em > (a?.guia?.em ?? 0) ? b.guia : a?.guia ?? b?.guia; const meta = { ...(a?.meta ?? {}) }; for (const [k, m] of Object.entries(b?.meta ?? {})) if (m?.l?.length && m.em > (meta[k]?.em ?? 0)) meta[k] = m;
    const outro = g === b?.guia ? a?.guia : b?.guia; if (g && !g.servidor && outro?.servidor) { g.servidor = outro.servidor; g.lutas ??= outro.lutas; }
    GUIA = { ...(a ?? {}), ...(b ?? {}), lidos: [a?.lidos, b?.lidos].filter(Boolean).sort((x, y) => y.partidas - x.partidas)[0], guia: g, meta, figs: { ...(a?.figs ?? {}), ...(b?.figs ?? {}) } }; return GUIA;
  }));
}
// Os times de quem o MRdeck já leu no tracker, para o nick abrir direto no simulador
let TIMES = null; const abrirTimes = () => (TIMES ??= (NO_AR ? fetch(`${NOVOS}times.json`, { signal: AbortSignal.timeout(15e3) }) : fetch('times.json')).then((r) => (r.ok ? r.json() : null)).then((j) => new Map((j?.j ?? []).map((x) => [limpa(x.n), x]))).catch(() => { TIMES = null; return new Map(); }));

// Os desenhos de quem está no guia e ainda não apareceu no ranking
function figsDoGuia() { for (const [k, f] of Object.entries(GUIA?.figs ?? {})) D.figs[k] ??= f; }
const mediaDe = (h) => { const l = ELOS_G.slice(1, 7).map(([k]) => h[k]).filter((v) => v !== undefined); return l.length ? l.reduce((s, v) => s + v, 0) / l.length : null; };
// O que o tracker mostra em milhões de partidas: quanto cada espécie ganha no elo, em desvios da média de lá
const REAIS_G = new Map(); const desvio = (l) => { const m = l.reduce((s, v) => s + v, 0) / Math.max(1, l.length); return [m, Math.sqrt(l.reduce((s, v) => s + (v - m) ** 2, 0) / Math.max(1, l.length)) || 1]; };
function realDe(elo) {
  const q = GUIA.meta?.[elo === 'topo' ? 'mestre' : elo]; if (!q) return new Map(); const ja = REAIS_G.get(elo); if (ja?.em === q.em) return ja.m; const l = q.l.filter(([e, n]) => n > q.a * 0.00002 && (ESP[e]?.[3] === undefined)); const [m, d] = desvio(l.map((x) => x[2])); const r = new Map(l.map(([e, , v]) => [e, Math.max(-2, Math.min(2, (v - m) / d))])); REAIS_G.set(elo, { em: q.em, m: r }); return r;
}
// Junta as duas provas: dois terços das lutas simuladas e um terço do resultado de verdade
const juntaReal = (l, real) => { const [, d] = desvio(l.map((x) => x[0])); const [m, dz] = desvio(real); return l.map(([f], i) => f + 0.5 * d * Math.max(-2, Math.min(2, (real[i] - m) / dz))); };
const NOTAS_G = new Map();
function notasDoElo(elo) {
  const ja = NOTAS_G.get(elo); if (ja && ja.g === GUIA.guia) return ja.m; const l = GUIA.guia.comps.filter((c) => c.h[elo] !== undefined); const r = realDe(elo); const z = l.map((c) => { const v = c.t.map((e) => r.get(e)).filter((x) => x !== undefined); return v.length >= 2 ? v.reduce((s, x) => s + x, 0) / 5 : 0; });
  const f = r.size >= 20 ? juntaReal(l.map((c) => [c.h[elo]]), z) : l.map((c) => c.h[elo]); const m = new Map(l.map((c, i) => [c, f[i]])); NOTAS_G.set(elo, { g: GUIA.guia, m }); return m;
}
const folgaDe = (c, elo) => { if (elo !== 'geral') return notasDoElo(elo).get(c) ?? null; if (c.h.bronze === undefined) return null; return mediaDe(Object.fromEntries(ELOS_G.slice(1, 7).map(([k]) => [k, notasDoElo(k).get(c)]))); };
const ganhaDe = (c, elo) => (elo === 'geral' ? mediaDe(c.w) : c.w[elo]);
function compsDo(elo) { const l = GUIA.guia.comps.map((c) => ({ c, f: folgaDe(c, elo) })).filter((x) => x.f !== null).sort((a, b) => b.f - a.f); const tres = l.slice(0, 3); const topo = tres.reduce((s, x) => s + 100 + x.f, 0) / Math.max(1, tres.length); return l.map((x, i) => ({ ...x, pos: i + 1, k: letra(100 * (1 - (100 + x.f) / topo)) })); }
// Até que nível de adversário ela vence, partindo do nível comum do elo
const ateNivel = (f, elo) => { const v = NIVEL_ELO()[elo] * (1 + f / 100); return Math.round(v / (v >= 3000 ? 50 : 10)) * (v >= 3000 ? 50 : 10); };
const dizFolga = (f) => (G.elo !== 'geral' ? [h('small', null, 'vence até nível'), h('b', null, I(ateNivel(f, G.elo)))] : [h('b', null, `${f >= 1 ? '+' : ''}${Math.round(f)}%`), h('small', null, 'de nível')]);
const frasFolga = (f) => (G.elo !== 'geral' ? `Com os cinco no nível ${I(NIVEL_ELO()[G.elo])}, vence times comuns de até nível ${I(ateNivel(f, G.elo))}.` : f >= 2 ? `Vence times comuns de nível até ${Math.round(f)}% maior.` : f <= -2 ? `Só vence times comuns de nível ${Math.round(-f)}% menor.` : 'Empata com times comuns do mesmo nível.');

// ---- O tabuleiro ----
function mesa(time, casas, { tam = 44, novos = [], nomes = false, ao = null } = {}) {
  let k = 0; const cel = []; FILAS_G.forEach(([n, de], f) => { for (let c = 0; c < n; c++, k++) { const i = casas.indexOf(k); const x = i >= 0 ? time[i] : null; const corpo = x ? [boneco(deE(x), tam), nomes ? h('small', null, nomeE(x.e)) : null] : null; const a = { style: `grid-row:${f + 1};grid-column:${de + c}`, class: `${(f + c + de) % 2 ? 'cl' : ''} ${i >= 0 ? 'tem' : ''} ${i >= 0 && novos.includes(i) ? 'novo' : ''}` }; cel.push(x && ao ? h('button', { ...a, type: 'button', title: nomeE(x.e), 'aria-label': `${nomeE(x.e)}, ${ondeFica(k)}`, onclick: () => ao(i) }, corpo) : h('span', { ...a, title: x ? nomeE(x.e) : null }, corpo)); } });
  return h('figure.mesa', { style: `--casa:${tam + 10}px`, role: ao ? null : 'img', 'aria-label': `Posição no tabuleiro: ${time.map((x, i) => `${nomeE(x.e)} na ${ondeFica(casas[i])}`).join('; ')}` }, h('figcaption', null, 'O adversário fica deste lado'), h('div.casasg', null, cel));
}
const doGuia = (c) => c.t.map((e) => ({ e, s: 0 }));
const corDe = (c) => TIPOS[tiposE(c.t[c.d.reduce((m, x, i) => (x[0] > c.d[m][0] ? i : m), 0)])[0]][1];
const selo1 = (k) => h('span.letra', { style: `--l:${LETRAS[k][1]}` }, LETRAS[k][0]);

// ---- A página ----
let G = { elo: 'geral', aba: 'comps', quais: '' };
const abaAVista = () => setTimeout(() => { const b = $('.guia .abas2 [aria-selected="true"]'); const c = b?.closest('.abas2'); if (c && c.scrollWidth > c.clientWidth) c.scrollLeft = b.offsetLeft - 40; }, 30);
const linkG = (elo, aba) => `#comps/${elo}${aba && aba !== 'comps' ? `/${aba}` : ''}`;
function comps(arg) {
  const [e, a, extra] = String(arg ?? '').split('/'); G.elo = ELOS_G.some(([k]) => k === e) ? e : 'geral'; G.aba = ABAS_G.some(([k]) => k === a) ? a : 'comps'; SV.teto = G.aba === 'servidor' ? Number(extra) || 0 : 0; if (a === 'ver' && extra) setTimeout(() => { const c = GUIA?.guia.comps.find((x) => String(x.i) === extra); if (c && !$('#dlg').open) abrirComp(c); }, 60);
  if (!GUIA) { abrirGuia().then((g) => { if (location.hash.startsWith('#comps')) { if (g) desenhar(); else $('#conteudo').replaceChildren(h('div.vazio', null, h('p', null, 'O guia não carregou. Veja a internet e tente de novo.'), h('button', { type: 'button', onclick: () => desenhar() }, 'Tentar de novo'))); } }); return h('div.esperando', null, h('h1', null, 'Melhores comps do Ranqueado'), h('p', null, 'Carregando o guia…')); }
  figsDoGuia(); const l = compsDo(G.elo); const nomeElo = ELOS_G.find(([k]) => k === G.elo)[1];
  const elos = h('nav.elosg', { 'aria-label': 'Elo' }, ELOS_G.map(([k, n]) => h('a', { href: linkG(k, G.aba), 'aria-current': k === G.elo ? 'true' : null }, n)));
  abaAVista(); const noSv = G.aba === 'servidor' && faixasSv().length > 0; if (!faixasSv().some((f) => f.teto === SV.teto)) SV.teto = 0;
  const abas = h('div.abas2', null, h('div', { role: 'tablist', 'aria-label': 'Partes do guia' }, ABAS_G.filter(([k]) => k !== 'servidor' || faixasSv().length).map(([k, n]) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(G.aba === k), onclick: () => { const y = scrollY; history.replaceState(null, '', linkG(G.elo, k)); ultima = `comps/${G.elo}${k === 'comps' ? '' : `/${k}`}`; desenhar(); scrollTo(0, y); } }, n))));
  return [noSv ? capaSv(navSv()) : campeaDoElo(l, nomeElo, elos), h('div.simula.guia', null, abas, noSv ? telaSv() : G.aba === 'pokemons' ? pokesDoElo(nomeElo) : G.aba === 'montar' ? montarTela() : G.aba === 'posicao' ? posicaoEDicas() : camadas(l, nomeElo))];
}
const NIVEL_ELO = () => GUIA.guia.L; const textoElo = (k) => (k === 'geral' ? 'A média dos seis elos, para quem ainda está subindo.' : k === 'topo' ? 'Os 100 primeiros da tabela, todos de Mega shiny e nível acima de 10 mil.' : `Treinadores perto do nível ${I(NIVEL_ELO()[k])}.`);
// Em quantas lutas e partidas as notas se apoiam
const contasDoGuia = () => { const p = Object.values(GUIA.meta ?? {}).reduce((s, m) => s + (m.a || 0), 0) / 10; return [GUIA.guia.lutas ? quantas(GUIA.guia.lutas, 'lutas simuladas') : null, p > 1e6 ? `as vitórias de ${quantas(p, 'partidas do tracker')}` : null, GUIA.lidos?.partidas ? `${I(GUIA.lidos.partidas)} partidas lidas uma a uma` : null].filter(Boolean).join(', ').replace(/, ([^,]*)$/, ' e $1').replace(/^./, (x) => x.toUpperCase()) + '.'; };
function campeaDoElo(l, nomeElo, elos) {
  const { c, f } = l[0]; const g = GUIA.guia;
  return h('section.arena.guiah', { style: `--cor:${corDe(c)}` }, h('div.piso', { 'aria-hidden': 'true' }), h('div.dentro', null,
    h('div.fala', null, h('h1', null, 'Melhores comps do Ranqueado'), elos, h('p', null, textoElo(G.elo)), h('div.campea', null, selo1(0), h('div', null, h('h2', null, c.n), h('p', null, `A melhor ${G.elo === 'geral' ? 'na média' : `do ${nomeElo}`}. Ganha ${Math.round(ganhaDe(c, G.elo))} de cada 100 lutas no mesmo nível. ${frasFolga(f)}`))), h('p.botoes', null, h('button.cheio', { type: 'button', onclick: () => abrirComp(c) }, 'Ver a comp completa'), h('button', { type: 'button', onclick: () => montarEsta(c) }, 'Montar com gemas')), h('p.lido', null, `Refeito ${quando(g.em)}, e de novo todo dia. ${contasDoGuia()}`)),
    h('div.palcom', null, mesa(doGuia(c), c.c, { tam: matchMedia('(max-width: 640px)').matches ? 32 : 54, ao: () => abrirComp(c) }))));
}
function cartaComp({ c, f, k }) {
  const ordem = c.t.map((_, i) => i).sort((a, b) => c.c[a] - c.c[b]); const mega = c.t.some((e) => /^Mega /.test(nomeE(e)));
  return h('button.compc', { type: 'button', onclick: () => abrirComp(c), style: `--l:${LETRAS[k][1]}`, 'aria-label': `${c.n}: ${juntar(c.t.map(nomeE))}` }, h('span.cincoc', null, ordem.map((i) => h('span', null, boneco(deE({ e: c.t[i] }), 48)))), h('span.nomec', null, h('b', null, c.n), h('small', null, juntar(c.t.map((e) => nomeE(e).replace(/^Mega (.+?)( [XYZ])?$/, '$1$2'))))), h('span.folgac', null, dizFolga(f)), mega && G.elo !== 'topo' ? h('span.fita', null, 'Mega') : null);
}
function camadas(l, nomeElo) {
  const filtro = (k, t) => h('button', { type: 'button', 'aria-pressed': String(G.quais === k), onclick: () => { G.quais = k; const y = scrollY; desenhar(); scrollTo(0, y); } }, t); const temMega = l.some(({ c }) => c.t.some((e) => /^Mega /.test(nomeE(e)))) && G.elo !== 'topo';
  const serve = ({ c }) => { const m = c.t.some((e) => /^Mega /.test(nomeE(e))); const p = c.t.filter((e) => ESP[e]?.[2]).length; return G.quais === 'sem' ? !m : G.quais === 'com' ? m : G.quais === 'ps' ? p >= 4 : G.quais === 'pop' ? c.g === 'popular' : G.quais === 'mono' ? c.g === 'mono' : true; };
  const v = l.filter(serve);
  return [h('p.comoler', null, 'Todas lutaram com o mesmo nível, potência e IVs, então a nota compara só a escolha dos cinco e a posição. Dois terços dela vêm das lutas simuladas e um terço do quanto cada Pokémon ganha de verdade no tracker. ', G.elo === 'geral' ? [h('b', null, '+30% de nível'), ' quer dizer que ela vence times comuns com até 30% mais nível.'] : 'O número é até que nível de time comum ela vence.'),
    h('div.f3.filtrosg', null, h('fieldset.grupo', null, h('legend', null, 'Mostrar'), filtro('', 'Todas'), filtro('ps', '4 ou 5 passivas'), filtro('pop', 'Com Pokémons comuns'), G.elo === 'topo' ? null : filtro('mono', 'De um tipo só'), temMega ? [filtro('sem', 'Sem Mega'), filtro('com', 'Com Mega')] : null)),
    h('div.camadas', null, LETRAS.map(([n, cor], k) => { const x = v.filter((y) => y.k === k); return x.length ? h('section.camada', { style: `--l:${cor}`, 'aria-label': `Classe ${n}` }, h('h2', null, n), h('div.nac', null, x.map(cartaComp))) : null; })), v.length ? null : h('div.vazio', null, h('p', null, 'Nenhuma comp com esse filtro neste elo.')),
    h('p.fraco.rodape1', null, `As lutas são simuladas com as regras do jogo contra times que aparecem no ${G.elo === 'geral' ? 'Ranqueado' : nomeElo}. No jogo, nível, shiny e P5 pesam mais que a comp: um time comum bem mais forte ainda ganha de uma S+.`)];
}

// ---- A comp por dentro ----
function porqueComp(c) {
  const l = []; const n = (i) => nomeE(c.t[i]); const mais = (j) => c.d.reduce((m, x, i) => (x[j] > c.d[m][j] ? i : m), 0); const bate = mais(0); const segura = mais(1);
  l.push(bate === segura ? [h('b', null, n(bate)), ` faz ${c.d[bate][0]}% do dano e ainda leva ${c.d[bate][1]}% dos golpes. É o centro do time.`] : [h('b', null, n(bate)), ` faz ${c.d[bate][0]}% do dano. `, h('b', null, n(segura)), ` leva ${c.d[segura][1]}% dos golpes para ele poder bater.`]);
  const ps = [...new Set(c.t.map((e) => ESP[e]?.[2] || 0).filter(Boolean))]; for (const p of ps.slice(0, 5)) { const q = c.t.filter((e) => ESP[e]?.[2] === p).map(nomeE); l.push([h('b', null, PASSIVAS[p - 1][1]), ` (${juntar(q)}): ${PASSIVAS[p - 1][3][0].toLowerCase()}${PASSIVAS[p - 1][3].slice(1)}`]); }
  if (c.pos[1] - c.pos[0] >= 3) l.push([`Usar esta posição, em vez da formação de costume, rende ${c.pos[1] - c.pos[0]}% a mais de vitórias.`]);
  return l;
}
function abrirComp(c) {
  const d = $('#dlg'); deOnde = document.activeElement; const lista = compsDo(G.elo); const eu = lista.find((x) => x.c === c) ?? { f: 0, k: 6, pos: 0 }; const zo = c.t.map((_, i) => i).sort((a, b) => c.zo[b] - c.zo[a]); const tam = matchMedia('(max-width: 640px)').matches ? 32 : 44; const ordem = c.t.map((_, i) => i).sort((a, b) => c.c[a] - c.c[b]); const maxd = Math.max(...c.d.map((x) => x[0])); const maxl = Math.max(...c.d.map((x) => x[1]));
  const outra = (id) => { const y = GUIA.guia.comps.find((x) => x.i === id); return y ? h('li', null, h('button.link', { type: 'button', onclick: () => abrirComp(y) }, y.n)) : null; };
  const barra = (v, m, t) => h('span.br', null, h('small', null, t), h('i', { style: `--v:${Math.round((100 * v) / m)}%` }), h('small', null, `${v}%`));
  const um = (i) => { const e = c.t[i]; const tr = c.tr[i] ?? []; return h('li.membro', { style: `--cor:${TIPOS[tiposE(e)[0]][1]}` }, h('span.pe1', null, boneco(deE({ e }), 60)), h('div', null, h('h3', null, nomeE(e)), h('p.mk', null, tiposE(e).map(tipoChip), chipPs(e)), h('p', null, h('b', null, `${ondeFica(c.c[i])[0].toUpperCase()}${ondeFica(c.c[i]).slice(1)}`), `: ${fazAli(c.pp[i], c.c[i])}.`), h('p', null, `Z-Move de ${TIPOS[c.z[i]][0]}`, zo[0] === i ? ', o primeiro a ganhar um.' : `, ${zo.indexOf(i) + 1}º na fila.`), tr.length ? h('p.fraco', null, 'Não tem? Use ', tr.map(([x, v], j) => [j ? ' ou ' : '', h('b', null, nomeE(x)), v <= -1 ? ` (${v}%)` : ''])) : null, h('div.brs', null, barra(c.d[i][0], maxd, 'Bate'), barra(c.d[i][1], maxl, 'Segura')))); };
  d.replaceChildren(h('article.fcomp', { style: `--cor:${corDe(c)}` }, h('button.fechar', { type: 'button', 'aria-label': 'Fechar', onclick: () => d.close() }, '×'),
    h('header', null, h('div', null, selo1(eu.k), h('div', null, h('h1', { id: 'tit' }, c.n), h('p', null, eu.pos ? `${eu.pos}ª de ${lista.length} ${G.elo === 'geral' ? 'na média dos elos' : `no ${ELOS_G.find(([k]) => k === G.elo)[1]}`}. ${frasFolga(eu.f)}` : ''))), mesa(doGuia(c), c.c, { tam })),
    h('div.corpoc', null, h('p.botoes', null, h('button.cheio', { type: 'button', onclick: () => montarEsta(c) }, 'Montar com gemas'), h('button', { type: 'button', onclick: () => noSimulador(c) }, 'Abrir no simulador'), h('button', { type: 'button', onclick: () => copiar(`${SITE}#comps/${G.elo}/ver/${c.i}`, 'Link da comp copiado') }, 'Copiar link')),
      h('section', null, h('h2', null, 'Por que funciona'), h('ul.pq', null, porqueComp(c).map((x) => h('li', null, x)))),
      h('section', null, h('h2', null, 'Quem faz o quê'), h('ol.membros', null, ordem.map(um))),
      h('section.fef', null, h('div.bom', null, h('h2', null, 'Ganha mais de'), c.b.length ? carinhas(c.b.map(([e, v]) => [e, v / 100])) : null, c.du?.g.length ? [h('p.fraco', null, 'Comps que ela vence'), h('ul.pq', null, c.du.g.map(outra))] : null), h('div.mau', null, h('h2', null, 'Sofre contra'), c.m.length ? carinhas(c.m.map(([e, v]) => [e, v / 100])) : null, c.du?.p.length ? [h('p.fraco', null, 'Comps que ganham dela'), h('ul.pq', null, c.du.p.map(outra))] : null)),
      c.nl || c.r ? h('section', null, h('h2', null, 'De onde vem a nota'), h('ul.pq', null, c.nl ? h('li', null, `${I(c.nl)} lutas simuladas só desta comp, contra times de cada elo.`) : null, h('li', null, 'O quanto cada um dos cinco ganha de verdade nas partidas do tracker, que pesa um terço.'), c.r ? h('li', null, `Nas partidas que lemos inteiras, ${plural(c.r[0], 'time usou', 'times usaram')} pelo menos quatro destes cinco e ${c.r[0] === 1 ? 'ganhou' : 'ganharam'} ${dec(c.r[1] / 10, 0)}% das vezes.${c.r[2] ? ` A maior vitória foi contra um time de nível médio ${I(c.r[2])}.` : ''}`) : null)) : null,
      h('section', null, h('h2', null, 'Em cada elo'), h('div.noselos', null, ELOS_G.filter(([k]) => folgaDe(c, k) !== null).map(([k, n]) => { const x = compsDo(k).find((y) => y.c === c); return h('span', null, selo1(x.k), h('b', null, n), h('small', null, `${Math.round(ganhaDe(c, k))}% no mesmo nível`)); }))))));
  d.setAttribute('aria-labelledby', 'tit'); if (!d.open) d.showModal(); d.scrollTop = 0; d.querySelector('.fcomp').scrollTop = 0;
}
const fichaGuia = (e, n, z) => ({ e, n, p: 5, s: 0, q: 1.35, i: [22, 22, 22, 22, 22, 22], z, ps: ESP[e]?.[2] || 0, sabido: true });
function noSimulador(c) { const n = CM.nivel || SM.nivel || (G.elo === 'geral' ? 2000 : NIVEL_ELO()[G.elo]); $('#dlg').close(); abrirTime('', n, c.t.map((e, i) => fichaGuia(e, n, c.z[i])), { de: 'mao' }); SM.casas = c.c; location.hash = '#time'; }

// ---- Os Pokémons do elo ----
const POKES_G = new Map();
function pokesNota(elo) {
  const ja = POKES_G.get(elo); if (ja?.g === GUIA.guia) return ja.m; const l = Object.entries(GUIA.guia.pokes?.[elo] ?? {}).map(([e, v]) => [Number(e), v]); const r = realDe(elo); const com = l.filter(([e]) => r.has(e)); let f = new Map(l);
  if (com.length >= 20) { const v = juntaReal(com.map(([, x]) => [x]), com.map(([e]) => r.get(e))); com.forEach(([e], i) => f.set(e, v[i])); } POKES_G.set(elo, { g: GUIA.guia, m: f }); return f;
}
function pokesDoElo(nomeElo) {
  const m = GUIA.meta?.[G.elo === 'geral' ? 'diamante' : G.elo === 'topo' ? 'mestre' : G.elo]; const uso = new Map(); if (G.elo === 'geral') { let a = 0; for (const x of Object.values(GUIA.meta ?? {})) { a += x.a; for (const [e, n, v] of x.l) { const y = uso.get(e) ?? [0, 0]; y[0] += n; y[1] += n * v; uso.set(e, y); } } for (const [e, [n, v]] of uso) uso.set(e, [n / a, v / n / 1000]); } else for (const [e, n, v] of m?.l ?? []) uso.set(e, [n / m.a, v / 1000]);
  const l = (G.elo === 'geral' ? [...pokesNota('bronze').keys()].map((e) => [e, mediaDe(Object.fromEntries(ELOS_G.slice(1, 7).map(([k]) => [k, pokesNota(k).get(e)])))]) : [...pokesNota(G.elo)]).filter(([, v]) => v !== null && Number.isFinite(v)).sort((a, b) => b[1] - a[1]); const topo = l[0]?.[1] ?? 0;
  const usados = [...uso].sort((a, b) => b[1][0] - a[1][0]).slice(0, 12); const maior = usados[0]?.[1][0] ?? 1; const doPoke = ([e]) => { const u = uso.get(e); return h('button.pk', { type: 'button', onclick: () => abrirPoke(e, uso.get(e), nomeElo), title: `${nomeE(e)}${u ? `: ${dec(100 * u[0], 1)}% dos que entram em campo` : ''}` }, boneco(deE({ e }), 48), h('small', null, nomeE(e)), ESP[e]?.[2] ? h('i.pt', { style: `--cor:${TIPOS[PASSIVAS[ESP[e][2] - 1][2]][1]}`, title: PASSIVAS[ESP[e][2] - 1][1] }) : null); };
  const trio = GUIA.trios?.[G.elo];
  return [h('p.comoler', null, 'A letra junta quanto cada um rende nas lutas simuladas, com nível, potência e IVs iguais, e quanto ele ganha de verdade no tracker. O quadradinho colorido é a passiva. Toque em um para ver onde ele entra.'), h('div.camadas.pks', null, LETRAS.map(([n, cor], k) => { const x = l.filter(([, v]) => letra(topo - v, 'poke') === k); return x.length ? h('section.camada', { style: `--l:${cor}`, 'aria-label': `Classe ${n}` }, h('h2', null, n), h('div.nap', null, x.map(doPoke))) : null; })),
    usados.length ? h('section.usados', null, h('h2', null, `Os mais usados ${G.elo === 'geral' ? 'no Ranqueado' : `no ${nomeElo}`}`), h('p.fraco', null, `Direto do tracker do jogo, lido ${quando((m ?? Object.values(GUIA.meta)[0]).em)}. Quase todos ficam perto de 50% de vitórias porque os dois lados usam os mesmos.`), h('ol', null, usados.map(([e, [u, v]]) => h('li', null, boneco(deE({ e }), 40), h('b', null, nomeE(e)), h('span.barrau', null, h('i', { style: `width:${(100 * u) / maior}%` })), h('span', null, `${dec(100 * u, 1)}% em campo`), h('span', { class: v >= 0.52 ? 'otimo' : v < 0.48 ? 'baixo' : '' }, `ganha ${dec(100 * v, 1)}%`))))) : null,
    trio ? h('section.usados', null, h('h2', null, 'Trios que mais aparecem juntos'), h('ol', null, trio.map(([t, n, v]) => h('li', null, h('span.tr3', null, t.map((e) => boneco(deE({ e }), 40))), h('b', null, juntar(t.map(nomeE))), h('span', null, plural(n, 'time', 'times')), h('span', { class: v >= 530 ? 'otimo' : v < 470 ? 'baixo' : '' }, `ganha ${dec(v / 10, 1)}%`))))) : null];
}
function abrirPoke(e, u, nomeElo) {
  const d = $('#dlg'); deOnde = document.activeElement; const ps = passivaE(e); const com = compsDo(G.elo).filter(({ c }) => c.t.includes(e)).slice(0, 5); const casas = GUIA.guia.comps.flatMap((c) => c.t.map((x, i) => (x === e ? c.c[i] : null)).filter((x) => x !== null)); const onde = casas.length ? [...casas.reduce((m, k) => m.set(k, (m.get(k) ?? 0) + 1), new Map())].sort((a, b) => b[1] - a[1])[0][0] : null;
  const noRmt = L.filter((x) => x.a && finaisE(x.e).includes(e)).length;
  d.replaceChildren(h('article.fcomp.fpoke', { style: `--cor:${TIPOS[tiposE(e)[0]][1]}` }, h('button.fechar', { type: 'button', 'aria-label': 'Fechar', onclick: () => d.close() }, '×'), h('header', null, h('div', null, h('div', null, h('h1', { id: 'tit' }, nomeE(e)), h('p.mk', null, tiposE(e).map(tipoChip), chipPs(e)))), h('div.pe1', null, boneco(deE({ e }), 130))),
    h('div.corpoc', null, u ? h('p', null, `No ${G.elo === 'geral' ? 'Ranqueado' : nomeElo}, é ${dec(100 * u[0], 1)}% dos Pokémons que entram em campo e ganha ${dec(100 * u[1], 1)}% das lutas.`) : h('p', null, 'Pouco usado neste elo.'), ps ? h('p', null, h('b', null, `${ps[1]}: `), ps[3]) : null, onde !== null ? h('p', null, h('b', null, 'Onde pôr: '), `${ondeFica(onde)}.`) : null, com.length ? h('section', null, h('h2', null, 'Comps com ele'), h('div.nac', null, com.map(cartaComp))) : null,
      h('p.botoes', null, noRmt ? h('a.bt.cheio', { href: paraEndereco({ ...PADRAO, poke: nomeE(e), rmt: 'sim' }) }, `Ver à venda (${noRmt})`) : null, D.nomes[e] ? h('a.bt', { href: paraEndereco({ ...PADRAO, poke: nomeE(e) }) }, 'Ver os mais fortes') : null))));
  d.setAttribute('aria-labelledby', 'tit'); if (!d.open) d.showModal();
}

// ---- Posição e o que pesa mais ----
const PESA = { p5: ['Time todo P5 em vez de P4', 'O P5 dobra os atributos; o P4 soma 25%.'], comp: ['Usar a melhor comp em vez da mais usada', 'Charizard, Blastoise, Venusaur, Tyranitar e Abomasnow é a mais usada.'], z: ['Os cinco com Z-Move', 'Contra ninguém com Z-Move.'], qualidade: ['Qualidade 1,60 em vez de 1,35', 'Nos cinco.'], nivel25: ['25% mais nível no time todo', 'Por exemplo, do 2.000 para o 2.500.'], iv: ['IVs 30 em vez de 22', 'Em todos os atributos, nos cinco.'], p5um: ['Trocar um P4 por um P5', 'Só um dos cinco.'], passiva: ['Pôr uma Rain Dance no time', 'No lugar de quem menos ajuda.'], shiny1: ['Trocar um P5 por um shiny', 'Só um dos cinco. O shiny triplica os atributos.'], nivel10: ['10% mais nível no time todo', ''], z1: ['Um Z-Move', 'Em só um dos cinco.'], posicao: ['Arrumar a posição', 'Na média das comps. Em algumas chega a 10%.'] };
function posicaoEDicas() {
  const g = GUIA.guia; const calor = g.calor ?? {}; const pesa = [...(g.pesa ?? [])].filter(([k]) => PESA[k]).sort((a, b) => b[1] - a[1]); const maior = Math.max(1, ...pesa.map((x) => x[1]));
  const quadro = (k) => { const l = calor[k] ?? []; const m = Math.max(1, ...l); let i = 0; const cel = []; FILAS_G.forEach(([n, de], f) => { for (let c = 0; c < n; c++, i++) cel.push(h('span', { style: `grid-row:${f + 1};grid-column:${de + c};--q:${Math.round((100 * (l[i] ?? 0)) / m)}%`, class: (f + c + de) % 2 ? 'cl' : '' })); }); return h('div.calor', null, h('h3', null, PAPEL[k][0]), h('figure.mesa', { style: '--casa:30px' }, h('div.casasg', null, cel)), h('p', null, DICA[k])); };
  return [h('section', null, h('h2', null, 'Onde pôr cada um'), h('p.comoler', null, 'Quanto mais claro o quadrado, mais vezes ele foi a melhor casa nas comps deste guia. A primeira fileira encosta no adversário.'), h('div.calores', null, ['tank', 'fighter', 'dps', 'ranged'].map(quadro))),
    h('section', null, h('h2', null, 'O que mais aumenta as suas vitórias'), h('p.comoler', null, 'Medido em lutas, no nível do Diamante: um time que ganha metade das lutas, mudando uma coisa por vez.'), h('ol.pesa', null, pesa.map(([k, v]) => h('li', null, h('div', null, h('b', null, PESA[k][0]), PESA[k][1] ? h('small', null, PESA[k][1]) : null), h('span.barrau', null, h('i', { style: `width:${Math.max(2, (100 * v) / maior)}%` })), h('b.mais', null, `+${Math.round(v)}%`))))),
    h('section.passos', null, h('div', null, h('h2', null, 'Antes de tudo'), h('p', null, 'Suba o nível do time inteiro. Um Pokémon só entra até 5 níveis acima do treinador, então um que fica para trás é o buraco do time.')), h('div', null, h('h2', null, 'Depois'), h('p', null, 'Troque os comuns por P5 da comp que você escolheu e junte passivas diferentes. Duas iguais quase nunca somam.')), h('div', null, h('h2', null, 'Por último'), h('p', null, 'Z-Move na ordem que a comp mostra e a posição do tabuleiro. Confira tudo no ', h('a', { href: '#time' }, 'simulador'), '.')))];
}
const DICA = { tank: 'Tem muita vida e defesa. Na frente, ele encosta primeiro e puxa os golpes.', fighter: 'Aguenta e bate. Vai ao lado do tanque para não deixar passar.', dps: 'Bate muito e cai rápido. Um passo atrás, ele chega depois que a pancada já tem dono.', ranged: 'Ataca de longe. Do meio do tabuleiro ele alcança quase todo mundo e demora a apanhar.' };

// ---- Montar com o que existe no servidor ----
let CM = { nivel: 0, gemas: 2500, fonte: 'rmt', quando: 'treinar', comp: 0, res: null, pct: 0, giro: 0, erro: '' }; try { CM = { ...CM, ...JSON.parse(lerGuardado(localStorage, 'mrdeck-montar') ?? '{}') }; } catch { /* guardado estragado */ }
const guardarCM = () => guardar(localStorage, 'mrdeck-montar', JSON.stringify({ nivel: CM.nivel, gemas: CM.gemas, fonte: CM.fonte, quando: CM.quando }));
function montarEsta(c) { if ($('#dlg').open) $('#dlg').close(); CM.comp = c.i; CM.res = null; const y = `#comps/${G.elo}/montar`; if (location.hash === y) desenhar(); else location.hash = y; setTimeout(() => $('.guia .abas2')?.scrollIntoView(), 80); }
const megaDe = new Map(); const baseDaMega = (e) => { if (!megaDe.has(e)) { const n = /^Mega (.+?)(?: [XYZ])?$/.exec(nomeE(e))?.[1]; megaDe.set(e, n ? idsPorNome().get(limpa(n)) ?? 0 : 0); } return megaDe.get(e); };
async function montar() {
  const g = ++CM.giro; const vivo = () => g === CM.giro; CM.res = null; CM.erro = ''; CM.pct = 0.03; pintarMontar(); if (!TODOS && D.todos) { setTimeout(() => { if (vivo()) montar(); }, 600); return; }
  try {
    const pool = poolSim(); const teto = CM.nivel ? CM.nivel + 5 : Infinity; const depois = CM.quando === 'treinar' && CM.nivel > 0; const lista = compsDo(G.elo); const escolhidas = CM.comp ? lista.filter(({ c }) => c.i === CM.comp) : lista.slice(0, 18); if (CM.comp && !escolhidas.length) { const c = GUIA.guia.comps.find((x) => x.i === CM.comp); if (c) escolhidas.push({ c, f: 0, k: 6 }); }
    // quem serve para cada espécie: como está ou, treinando, já evoluído no nível do treinador
    const quer = new Set(escolhidas.flatMap(({ c }) => c.t.flatMap((e, i) => [e, ...(c.tr[i] ?? []).map(([x]) => x)]))); const por = new Map([...quer].map((e) => [e, []])); const limite = CM.gemas || Infinity;
    for (const r of L) {
      if (!r.i || !r.q || !ESP[r.e] || r.n > teto || (CM.fonte === 'rmt') !== !!r.a) continue; const custo = emGemas(r); if (custo === null ? limite < Infinity : custo > limite) continue;
      const alvos = depois ? [...finaisE(r.e), ...[...quer].filter((e) => baseDaMega(e) && finaisE(r.e).includes(baseDaMega(e)))] : [r.e]; for (const e of alvos) if (por.has(e)) { const x = paraMotor(r); por.get(e).push({ r, custo: custo ?? 0, falta: e !== r.e, x: { ...x, e, n: depois ? Math.max(teto, r.n) : r.n, z: x.z ? tiposE(e)[0] : null, ps: ESP[e]?.[2] || 0 } }); }
    }
    const todos = [...por].flatMap(([e, l]) => l.map((c) => ({ e, c }))); const partes = []; for (let i = 0; i < todos.length; i += 400) partes.push(todos.slice(i, i + 400)); const fs = (await Promise.all(partes.map((p) => pool.pede('triar', { l: p.map((y) => y.c.x), teto: 1 })))).flat(); if (!vivo()) return; todos.forEach((y, i) => { y.c.f = fs[i][0] ?? fs[i][1]; });
    // de cada espécie, só quem é mais forte que todos os mais baratos
    const fila = (l) => { const o = l.filter((c) => c.f !== null).sort((a, b) => a.custo - b.custo || b.f - a.f); const s = []; let m = -Infinity; for (const c of o) if (c.f > m + 0.01) { s.push(c); m = c.f; } return s.slice(-9); }; const boas = new Map([...por].map(([e, l]) => [e, fila(l)]));
    const times = escolhidas.map(({ c, f, k }) => {
      const ops = c.t.map((e, i) => { const l = boas.get(e).map((x) => ({ ...x, pena: 0 })); for (const [y, v] of c.tr[i] ?? []) for (const x of boas.get(y) ?? []) l.push({ ...x, pena: 0.05 + Math.max(0, -v) / 60, troca: true }); return l.sort((a, b) => b.f - b.pena - a.f + a.pena).slice(0, 12); }); if (ops.some((l) => !l.length)) return null;
      let m = null; const anda = (i, custo, soma, l) => { if (custo > limite) return; if (i === 5) { if (!m || soma > m.soma) m = { soma, custo, l }; return; } for (const x of ops[i]) if (!l.some((y) => y.r === x.r || y.x.e === x.x.e)) anda(i + 1, custo + x.custo, soma + x.f - x.pena, [...l, x]); }; anda(0, 0, 0, []); return m ? { ...m, c, k, est: m.soma / 5 + Math.log(1 + f / 100) * 0.5 } : null;
    }).filter(Boolean).sort((a, b) => b.est - a.est).slice(0, 8); CM.pct = 0.3; pintarMontar(); if (!times.length) { CM.res = []; pintarMontar(); return; }
    SM.giro++; SM.parado = !SM.res; VP.giro++; DONO = 'montar'; let nivelRef = CM.nivel || Math.round(times[0].l.reduce((s, x) => s + x.x.n, 0) / 5); const N = 240;
    // sem nível de treinador, os melhores do servidor ganhariam de todo mundo: sobe o nível dos adversários até a luta apertar
    for (let volta = 0; volta < 6; volta++) {
      await pool.todos('banco', { meu: [{ n: nivelRef }], reais: [], k: 1 }); if (!vivo()) return; let n = 0;
      await Promise.all(times.map(async (t) => { const p = await Promise.all([0, 80, 160].map((ini) => pool.pede('nasCasas', { t: t.l.map((x) => enxuto(x.x)), casas: t.c.c, n: 80, ini }))); t.v = p.reduce((s, v) => s + v, 0) / N; if (vivo()) { CM.pct = Math.min(0.98, 0.3 + (0.7 * ++n) / times.length); const b = $('#cm-pct'); if (b) b.style.width = pctg(CM.pct); } })); if (!vivo()) return;
      if (CM.nivel || Math.max(...times.map((t) => t.v)) < 0.93) break; nivelRef = Math.round((nivelRef * 1.6) / 100) * 100;
    }
    // quem entrou no lugar de outro pode pedir outra casa: procura a posição de cada time pronto e fica com ela se ganhar mais
    const cinco = times.sort((a, b) => b.v - a.v).slice(0, 5); await Promise.all(cinco.map(async (t) => { const time = t.l.map((x) => enxuto(x.x)); t.casas = t.c.c; const m = await pool.pede('posicao', { t: time, de: t.c.c, passos: 26, semente: 5 }); if (m.join() === t.c.c.join()) return; const v = (await pool.pede('nasCasas', { t: time, casas: m, n: N, ini: 0 })) / N; if (v > t.v + 0.01) { t.v = v; t.casas = m; } })); if (!vivo()) return;
    CM.res = cinco.sort((a, b) => b.v - a.v); CM.ref = nivelRef; pintarMontar();
  } catch (e) { if (vivo()) { CM.erro = e.message; pintarMontar(); } }
}
function montarTela() {
  const nivel = h('input', { type: 'text', inputmode: 'numeric', autocomplete: 'off', value: CM.nivel ? I(CM.nivel) : '', placeholder: '3.200', id: 'cm-nivel' }); const gemas = h('input', { type: 'text', inputmode: 'text', autocomplete: 'off', value: CM.gemas ? I(CM.gemas) : '', placeholder: 'sem limite', id: 'cm-gemas' }); const sel = h('select', null, h('option', { value: 0 }, 'A que der o time mais forte'), compsDo(G.elo).map(({ c, k }) => h('option', { value: c.i, ...(CM.comp === c.i ? { selected: true } : {}) }, `${LETRAS[k][0]}  ${c.n}`)));
  const op = (k, v, t) => h('button', { type: 'button', 'aria-pressed': String(CM[k] === v), onclick: (e) => { CM[k] = v; for (const b of e.target.parentNode.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b === e.target)); } }, t);
  const ir = (e) => { e.preventDefault(); CM.nivel = Number(nivel.value.replace(/\D/g, '')) || 0; CM.gemas = gemas.value.trim() ? lerNumero(gemas.value) || 0 : 0; CM.comp = Number(sel.value); guardarCM(); montar(); };
  return [h('p.comoler', null, 'O site monta a comp com Pokémons que existem no servidor agora, com o dono e o preço de cada um, e testa o time pronto em lutas.'), h('form.querer.montar', { onsubmit: ir }, h('div.linhac', null, h('label', null, 'Nível do treinador', nivel), h('label', null, 'Gemas para os cinco', gemas), h('label.largo', null, 'Comp', sel)), h('div.f3', null, h('fieldset.grupo', null, h('legend', null, 'Onde procurar'), op('fonte', 'rmt', 'No RMT'), op('fonte', 'fora', 'Com outros jogadores')), h('fieldset.grupo', null, h('legend', null, 'Você quer'), op('quando', 'agora', 'Usar agora'), op('quando', 'treinar', 'Treinar até o meu nível')), h('button.cheio', null, 'Montar times'))), h('div', { id: 'cm-res' }, montarRes())];
}
const pintarMontar = () => { const el = $('#cm-res'); if (el) el.replaceChildren(...[montarRes()].flat(9).filter(Boolean)); };
function montarRes() {
  if (CM.erro) return h('p.nota1', null, CM.erro); if (!CM.res) return CM.pct ? h('div.contando', { role: 'status' }, h('p', null, !TODOS && D.todos ? 'Esperando a lista do RMT chegar…' : 'Montando e testando os times…'), h('span.barra', null, h('i', { id: 'cm-pct', style: `width:${pctg(Math.max(0.03, CM.pct))}` }))) : null;
  if (!CM.res.length) return h('div.vazio', null, h('p', null, `Com ${CM.gemas ? moeda(true, CM.gemas) : 'esses filtros'}, não dá para fechar os cinco ${CM.comp ? 'dessa comp' : 'de nenhuma comp'} ${CM.fonte === 'rmt' ? 'só com o RMT' : ''}.`), h('p.fraco', null, CM.quando === 'agora' ? 'Tente “Treinar até o meu nível”: os de nível baixo saem bem mais baratos.' : 'Tente mais gemas ou outra comp.'));
  const fraco = CM.res[0].v < 0.35 && CM.quando === 'agora' && CM.nivel; return [fraco ? h('p.nota1', null, 'Com esse valor, os que já estão prontos ainda ficam fracos para o seu nível. Comprando de nível baixo e treinando, o mesmo dinheiro rende bem mais. ', h('button.link', { type: 'button', onclick: () => { CM.quando = 'treinar'; guardarCM(); desenhar(); montar(); } }, 'Ver para treinar')) : null, h('ol.montados', null, CM.res.map((t, i) => { const time = t.l.map((x) => ({ e: x.x.e, s: x.x.s })); return h('li', { style: `--l:${LETRAS[t.k][1]}` }, h('div.ladom', null, mesa(time, t.casas, { tam: 30 })), h('div.quemm', null, i === 0 && CM.res.length > 1 ? h('span.fita', null, 'O mais forte') : null, h('h3', null, selo1(t.k), t.c.n), h('ul', null, t.l.map((x) => h('li', null, h('button', { type: 'button', onclick: () => abrir(x.r), 'aria-label': `Ver a ficha de ${x.r.nome}` }, boneco(deE({ e: x.x.e, s: x.x.s }), 40)), h('span', null, h('b', null, x.falta ? `${nomeE(x.r.e)} que vira ${nomeE(x.x.e)}` : nomeE(x.x.e)), h('small', null, `P${x.x.p}${x.x.s ? ' shiny' : ''}, nível ${I(x.r.n)}, de `, x.r.d ? h('a', { href: `#treinador/${encodeURIComponent(x.r.d)}` }, x.r.d) : 'dono não mostrado')), x.r.a ? din(x.r.a[0], x.r.a[1]) : x.r.v ? h('small', null, 'vale perto de ', din(x.r.v[0], redondo(x.r.v[1]))) : h('small', null, 'sem preço'))))), h('div.ganho', null, h('b', null, pctg(t.v)), h('span', null, 'de vitórias'), h('small', null, CM.quando === 'treinar' && CM.nivel ? `com os cinco no nível ${I(CM.nivel + 5)}` : `contra times comuns do nível ${I(CM.ref)}`), h('p.tot', null, h('small', null, CM.fonte === 'rmt' ? 'Total' : 'Valor somado'), h('b', null, moeda(true, Math.round(t.custo)))), h('button', { type: 'button', onclick: () => { const n = CM.nivel || Math.max(...t.l.map((x) => x.x.n)); abrirTime('', n, t.l.map((x) => ({ ...x.x, certo: true, sabido: true })), { de: 'mao' }); SM.casas = t.casas; location.hash = '#time'; } }, 'Abrir no simulador'))); })), h('p.fraco.rodape1', null, 'O preço em coins entra convertido pelo câmbio do RMT. Anúncio pode ser vendido a qualquer hora, então confira no jogo antes de juntar as gemas.')];
}
Object.assign(PAGINAS, { comps }); ABAS.splice(1, 0, ['comps', 'Comps']);
