// ---- Posição no ranking: coroa no 1º, medalha no 2º e no 3º e selo Top 5. Usado nas cartas, nas janelas e no perfil do treinador ----
const icoLugar = (pos, cls = '') => (pos >= 1 && pos <= 5 ? h(`span.icol.i${Math.min(pos, 4)}${cls}`, { 'aria-hidden': 'true' }) : null);
// A coroa na cabeça ou a medalha no pescoço, por cima do desenho de 80 pontos (o maior lado dele ocupa os 80)
function enfeite(especie, pos) {
  const c = CABECAS[especie]; if (!c || !(pos >= 1 && pos <= 3)) return null;
  const [w, a, meio, topo, pescoco] = c; const m = Math.max(w, a); const k = 80 / m; const [img, aw, ah] = ARTE[(pos === 1 ? 'coroa' : pos === 2 ? 'prata' : 'bronze') + (m < 34 ? 'p' : '')]; const kk = Math.max(k, (w * k) / 52);
  const x = (80 - w * k) / 2 + (meio + 0.5) * k - (aw * kk) / 2; const y = (80 - a * k) / 2 + (pos === 1 ? (topo + 2) * k - ah * kk : pescoco * k);
  return h('img.enfeite', { src: img, alt: '', style: `left:${x / 0.8}%;top:${y / 0.8}%;width:${(aw * kk) / 0.8}%` });
}
const comEnfeite = (b, e) => (e && b ? h('span.enfeitado', null, b, e) : b);
// Todos os lugares de um Pokémon, do mais geral para o mais específico
const lugaresDe = (ps) => (ps ? [{ onde: 'Geral', curto: 'geral', ...ps.geral }, ...ps.tipos.map((t) => ({ onde: `Tipo ${TIPOS_PT[t.tipo] ?? t.tipo}`, curto: TIPOS_PT[t.tipo] ?? t.tipo, cor: CORES_TIPO[t.tipo], ...t })), { onde: ps.especie.nome, curto: 'da espécie', ...ps.especie }] : []);
// O melhor lugar certo entre os cinco primeiros; empate fica com o mais geral
const melhorLugar = (ps) => lugaresDe(ps).filter((l) => l.certa && l.pos <= 5).sort((a, b) => a.pos - b.pos)[0] ?? null;
const fraseLugar = (l) => `${l.pos}º ${l.curto === 'geral' ? 'no geral' : l.curto === 'da espécie' ? 'da espécie' : `do tipo ${l.curto}`}`;
function seloTop(ps) { const l = melhorLugar(ps); return l ? h(`span.top5.t${Math.min(l.pos, 4)}`, { title: lugaresDe(ps).filter((x) => x.certa && x.pos <= 5).map(fraseLugar).join(', ') }, icoLugar(l.pos), h('span', null, l.pos > 3 ? 'Top 5 ' : `${l.pos}º `, l.curto)) : null; }
// De onde vem a nota geral: "Nível 36, shiny 30, P5 24…"
const PARTES_NOTA = [['nivel', 'nível'], ['shiny', 'shiny'], ['potencia', 'potência'], ['juntos', 'P5 e shiny juntos'], ['qualidade', 'qualidade'], ['ivs', 'IVs no lugar'], ['nascimento', 'nascimento'], ['especie', 'espécie']];
const pontosEmTexto = (o) => (o ? `Pontos: ${juntar(PARTES_NOTA.filter(([k]) => o[k]).map(([k, n]) => `${n} ${o[k]}`))}.` : '');
// O quadro com as posições. pedido: o que o motor precisa para conferir ({ k } ou { id, pokemon })
function quadroPosicoes(ps, pedido = null) {
  const caixa = h('.posicoes');
  const pintar = (p, aviso = null) => {
    const falta = lugaresDe(p).some((l) => !l.certa);
    caixa.replaceChildren(h('p.gerp', null, 'Nota geral ', h('b', { class: p.ger > 100 ? 'lendat' : '' }, String(p.ger)), p.ger >= 110 ? ', Mítico' : p.ger > 100 ? ', Lenda' : '', h('span.fraco', null, `. ${pontosEmTexto(p.pontos)}`)), h('.lugs', null, lugaresDe(p).map((l) => h(`.lug${l.certa && l.pos <= 5 ? `.t${Math.min(l.pos, 4)}` : ''}`, { style: l.cor ? `--cor:${l.cor}` : null }, icoLugar(l.certa ? l.pos : 0), h('b', null, `${I(l.pos)}º`), h('span', null, l.onde), l.certa ? (l.pos <= 5 ? h('small', null, 'Top 5') : null) : h('small.fraco', null, 'ou mais abaixo')))),
      h('p.fraco.notap', null, p.fora ? 'Ele não aparece nas listas do jogo, então este é o lugar que a nota dele teria. ' : 'Pela nota geral, entre os P5, os Shiny, os que estão à venda e os 50 do Pokémon Forte. ', !p.especie.certa && pedido ? h('button.liso', { onclick: conferir }, 'Conferir agora') : falta ? 'Os lugares com “ou mais abaixo” ficam certos quando as listas do jogo terminarem de ser lidas.' : null, aviso ? h('span.ruim', null, ` ${aviso}`) : null));
  };
  async function conferir() {
    caixa.querySelector('.notap')?.replaceChildren(h('span.gira', { 'aria-hidden': 'true' }), ' Lendo as listas do jogo, uma página por vez…');
    const r = await mandar('conferirPosicoes', pedido); pintar(r?.r ?? ps, r?.erro ?? null);
  }
  if (!ps) return null;
  pintar(ps);
  return caixa;
}
