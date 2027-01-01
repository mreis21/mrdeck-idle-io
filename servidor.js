// Os times do servidor: para cada nível de treinador, do mais alto para o mais baixo, os melhores cinco que dá para juntar com os Pokémons
// que existem hoje, e até que nível cada time vence. Os dados vêm de pvp.json, que o MRdeck refaz todo dia.
'use strict';
const SV = { teto: 0 };
const faixasSv = () => GUIA?.guia.servidor?.l ?? [];
const linkSv = (teto) => `#comps/geral/servidor${teto ? `/${teto}` : ''}`;
const doMembro = (m) => ({ e: m[0], n: m[1], p: m[2], s: m[3], q: m[4], i: m[5], z: m[6] ? tiposE(m[0])[0] : null, f: m[6] === 1, ps: ESP[m[0]]?.[2] || 0, d: m[7] });
const pesoSv = (m) => m[1] * (m[3] ? 1.9 : 1) * [1, 1.05, 1.1, 1.25, 2][m[2] - 1] ** 0.6;
const semMega = (e) => nomeE(e).replace(/^Mega (.+?)( [XYZ])?$/, '$1$2');
const emOrdem = (t) => t.m.map((_, i) => i).sort((a, b) => pesoSv(t.m[b]) - pesoSv(t.m[a]));
const nomeSv = (t) => { const o = emOrdem(t); return `${nomeE(t.m[o[0]][0])} e ${nomeE(t.m[o[1]][0])}`; };
const quantas = (n, o) => (n >= 1e6 ? `${dec(n / 1e6, n >= 1e7 ? 0 : 1)} ${n >= 2e6 ? 'milhões' : 'milhão'} de ${o}` : `${I(n)} ${o}`);
function comLetra(f) { const tres = f.t.slice(0, 3); const topo = tres.reduce((s, x) => s + x.x, 0) / Math.max(1, tres.length); return f.t.map((t, i) => ({ t, f, pos: i + 1, k: letra(100 * (1 - t.x / topo)) })); }
// O anúncio de agora, se ele estiver à venda
let NO_RMT = null; function anuncioDe(m) { if (NO_RMT?.de !== L) { NO_RMT = { de: L, m: new Map() }; for (const r of L) if (r.a && r.i && r.q) NO_RMT.m.set(chaveK(r), r); } return NO_RMT.m.get(`${m[0]}|${m[5].join('.')}|${m[4]}`) ?? null; }

function capaSv(nav) {
  const fs = faixasSv(); const f = fs.find((x) => x.teto === SV.teto) ?? fs[0]; const { t, k } = comLetra(f)[0]; const g = GUIA.guia; const sv = g.servidor; const tam = matchMedia('(max-width: 640px)').matches ? 32 : 54;
  return h('section.arena.guiah', { style: `--cor:${TIPOS[tiposE(t.m[emOrdem(t)[0]][0])[0]][1]}` }, h('div.piso', { 'aria-hidden': 'true' }), h('div.dentro', null,
    h('div.fala', null, h('h1', null, 'Os melhores times do servidor'), nav, h('p', null, SV.teto ? `O melhor que um treinador de nível ${I(f.teto)} consegue pôr em campo, com Pokémons que existem hoje.` : 'Do maior nível para o menor, com Pokémons que existem hoje, de qualquer treinador.'),
      h('div.campea', null, selo1(k), h('div', null, h('h2', null, nomeSv(t)), h('p', null, 'Nas lutas simuladas, vence times de até nível ', h('b', null, I(t.x)), '.'))), h('p.botoes', null, h('button.cheio', { type: 'button', onclick: () => abrirTimeSv(f, t) }, 'Ver o time completo'), h('button', { type: 'button', onclick: () => simularSv(f, t) }, 'Abrir no simulador')),
      h('p.lido', null, `Refeito ${quando(sv.em)}, e de novo todo dia. ${contasDoGuia()}`)),
    h('div.palcom', null, mesa(t.m.map(doMembro), t.c, { tam, ao: () => abrirTimeSv(f, t) }))));
}
function navSv() {
  const campo = h('input', { type: 'text', inputmode: 'numeric', placeholder: 'Seu nível', 'aria-label': 'Seu nível de treinador', size: 9 }); const ir = (e) => { e.preventDefault(); const n = Number(campo.value.replace(/\D/g, '')); if (!n) return; const t = faixasSv().map((f) => f.teto).filter((x) => x <= n)[0] ?? faixasSv().at(-1).teto; location.hash = linkSv(t); };
  return [h('nav.elosg', { 'aria-label': 'Nível do treinador' }, h('a', { href: linkSv(0), 'aria-current': SV.teto ? null : 'true' }, 'Todos'), faixasSv().map((f) => h('a', { href: linkSv(f.teto), 'aria-current': SV.teto === f.teto ? 'true' : null }, I(f.teto)))), h('form.meunivel', { onsubmit: ir }, campo, h('button', null, 'Ir para o meu'))];
}
function cartaSv({ t, f, k }, selo = false) {
  const o = emOrdem(t); return h('button.compc.timesv', { type: 'button', onclick: () => abrirTimeSv(f, t), style: `--l:${LETRAS[k][1]}`, 'aria-label': `${juntar(t.m.map((m) => `${nomeE(m[0])} nível ${I(m[1])}`))}. Vence até o nível ${I(t.x)}` },
    h('span.cincoc', null, o.map((i) => { const m = t.m[i]; return h('span', null, boneco(deE({ e: m[0], s: m[3] }), 48), h('b', null, I(m[1])), h('small', null, `P${m[2]}`, m[3] ? h('i.brilho', { title: 'Shiny' }) : null)); })),
    h('span.nomec', null, h('b', null, selo ? h('i.letrinha', null, LETRAS[k][0]) : null, nomeSv(t)), h('small', null, juntar(o.slice(2).map((i) => semMega(t.m[i][0])))), t.g === 'popular' ? h('small.pop', null, 'Comp das mais usadas') : null), h('span.folgac', null, h('small', null, 'vence até'), h('b', null, I(t.x))));
}
const linhaReal = (r, i) => h('li', null, h('span.posf', null, `${i + 1}º`), h('div', null, h('a', { href: `#time/${encodeURIComponent(r.n)}` }, h('b', null, r.n)), h('small', null, `Nível ${I(r.l)}${r.ps ? `, ${I(r.ps)}º da tabela` : ''}`)), h('span.cincor', null, r.t.map((m) => h('span', { title: `${nomeE(m[0])}, nível ${I(m[1])}` }, boneco(deE({ e: m[0], s: m[2] }), 40), h('small', null, I(m[1]))))), h('div.vr', null, h('small', null, 'vence até'), h('b', null, I(r.x))));
function telaSv() {
  const fs = faixasSv(); const f = fs.find((x) => x.teto === SV.teto); const prova = GUIA.guia.servidor.prova;
  const ler = h('p.comoler', null, 'Um treinador só usa Pokémon até 5 níveis acima do dele, então cada faixa tem os seus melhores. O número é ', h('b', null, 'até que nível de adversário o time vence'), ', contra times que apareceram em partidas do Ranqueado.', prova ? ` Conferimos com ${prova.j} jogadores do tracker: na metade deles, esse número ficou a menos de ${prova.erro}% do nível que eles enfrentam de verdade.` : '');
  if (!f) return [ler, fs.map((x) => h('section.faixasv', null, h('header', null, h('h2', null, `Treinador nível ${I(x.teto)}`), h('a', { href: linkSv(x.teto) }, `Ver os ${x.t.length} times`)), h('div.nac', null, comLetra(x).slice(0, matchMedia('(max-width: 720px)').matches ? 2 : 4).map((y) => cartaSv(y, true)))))];
  const l = comLetra(f); return [ler, h('div.camadas', null, LETRAS.map(([n, cor], k) => { const x = l.filter((y) => y.k === k); return x.length ? h('section.camada', { style: `--l:${cor}`, 'aria-label': `Classe ${n}` }, h('h2', null, n), h('div.nac', null, x.map((y) => cartaSv(y)))) : null; })),
    f.reais?.length ? h('section.usados.reaisv', null, h('h2', null, 'Times de jogadores desta faixa'), h('p.fraco', null, 'Os mais bem colocados que já lemos no tracker, com o time da última partida. Toque no nome para abrir no simulador.'), h('ol', null, f.reais.map(linhaReal))) : null];
}
function simularSv(f, t) { if ($('#dlg').open) $('#dlg').close(); abrirTime('', f.teto, t.m.map((m) => { const { d, ...x } = doMembro(m); return { ...x, sabido: true }; }), { de: 'mao' }); SM.casas = t.c; location.hash = '#time'; }
function abrirTimeSv(f, t) {
  const d = $('#dlg'); deOnde = document.activeElement; const { k, pos } = comLetra(f).find((x) => x.t === t); const tam = matchMedia('(max-width: 640px)').matches ? 32 : 44; const ordem = t.m.map((_, i) => i).sort((a, b) => t.c[a] - t.c[b]); const r = t.r;
  const um = (i) => { const m = t.m[i]; const x = doMembro(m); const a = anuncioDe(m); const casa = ondeFica(t.c[i]); return h('li.membro', { style: `--cor:${TIPOS[tiposE(x.e)[0]][1]}` }, h('span.pe1', null, boneco(deE(x), 60)), h('div', null, h('h3', null, nomeE(x.e)), h('p.mk', null, h('b.nvsv', null, `Nv ${I(x.n)}`), marcas(x), chipPs(x.e)), h('p', null, h('b', null, `${casa[0].toUpperCase()}${casa.slice(1)}`), '.'), x.d ? h('p', null, 'De ', h('a', { href: `#treinador/${encodeURIComponent(x.d)}`, onclick: () => d.close() }, x.d), '.') : null, h('p', null, a ? ['À venda por ', din(a.a[0], a.a[1]), '.'] : h('span.fraco', null, 'Não está à venda agora.')))); };
  d.replaceChildren(h('article.fcomp', { style: `--cor:${TIPOS[tiposE(t.m[emOrdem(t)[0]][0])[0]][1]}` }, h('button.fechar', { type: 'button', 'aria-label': 'Fechar', onclick: () => d.close() }, '×'),
    h('header', null, h('div', null, selo1(k), h('div', null, h('h1', { id: 'tit' }, nomeSv(t)), h('p', null, `${pos}º de ${f.t.length} para treinador de nível ${I(f.teto)}. Vence times de até nível ${I(t.x)}.`))), mesa(t.m.map(doMembro), t.c, { tam })),
    h('div.corpoc', null, h('p.botoes', null, h('button.cheio', { type: 'button', onclick: () => simularSv(f, t) }, 'Abrir no simulador'), h('button', { type: 'button', onclick: () => copiar(`${SITE}${linkSv(f.teto)}`, 'Link copiado') }, 'Copiar link')),
      h('section', null, h('h2', null, 'Quem está no time'), h('ol.membros', null, ordem.map(um))),
      h('section', null, h('h2', null, 'De onde vem o número'), h('ul.pq', null, h('li', null, `${I(t.n)} lutas simuladas com a ficha de cada um como ela é hoje: nível, potência, IVs, qualidade e Z-Move.`), r ? h('li', null, `Nas partidas lidas no tracker, ${plural(r[0], 'time usou', 'times usaram')} pelo menos três destas espécies e ${r[0] === 1 ? 'ganhou' : 'ganharam'} ${dec(r[1] / 10, 0)}% das vezes.${r[2] ? ` A maior vitória foi contra um time de nível médio ${I(r[2])}.` : ''}`) : null, t.g === 'popular' ? h('li', null, 'É uma das comps que mais aparecem perto desse nível, montada com o melhor de cada espécie.') : h('li', null, 'Saiu de uma busca que troca um Pokémon por vez e fica com a troca quando o time ganha mais.'))))));
  d.setAttribute('aria-labelledby', 'tit'); if (!d.open) d.showModal(); d.scrollTop = 0;
}
