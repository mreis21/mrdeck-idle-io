// ---- Z-Move ----
const cat = (fisico) => (fisico ? 'Físico' : 'Especial');
const zNome = (z) => [tipoChip(z.tipo, '.mini'), ` ${cat(z.fisico)}`];

function precoZ(p, pecas) {
  const l = [p?.gold ? `${curto(p.gold.justo * pecas)} de coins` : null, p?.orb ? `${I(p.orb.justo * pecas)} gemas` : null].filter(Boolean);
  return l.length ? ` Pelo preço das vendas, 10 peças saem por perto de ${l.join(' ou ')}.` : '';
}
function painelZ(r) {
  const troca = r.lista.filter((x) => x.troca);
  const novo = r.lista.filter((x) => x.melhor);
  const linha = (x) => h('tr', null,
    h('td', null, comBoneco(x.especie, x.shiny, x.nome, h('small', null, `Nv ${I(x.nivel)}, ataque ${I(x.atk)}, especial ${I(x.spAtk)}`))),
    h('td', null, x.tem ? [zNome(x.tem), x.tem.inicial ? h('small', null, 'TM do inicial, metade do poder') : null] : h('span.fraco', null, 'nenhum')),
    h('td', null, x.troca ? [h('b.bom', null, `Troque para ${cat(x.troca.fisico)}`), h('small', null, `de graça na ficha: ${pct(r.hoje)} para ${pct(x.troca.chance)}`)] : x.melhor ? zNome(x.melhor) : h('span.fraco', null, 'já está no melhor jeito')),
    h('td.n', null, x.melhor ? h('b', { class: x.melhor.vale ? 'bom' : 'fraco' }, x.melhor.vale ? pct(x.melhor.chance) : 'quase igual') : '–'));
  return h('div.zpainel', null,
    h('p.frase', null, 'No treino, hoje o seu time ganha ', h('b', null, pct(r.hoje)), (novo.length || troca.length) && r.total - r.hoje >= 0.01 ? [' das lutas. Com os melhores Z-Moves em todos: ', h('b', null, pct(r.total)), '.'] : novo.length ? ' das lutas.' : ' das lutas, e os Z-Moves do time já são os melhores.'),
    troca.length ? h('.aviso', null, h('b', null, 'De graça agora: '), troca.map((x, i) => [i ? '; ' : '', `${x.nome} para ${cat(x.troca.fisico)}`]), '. No jogo, abra a ficha dele e toque no selo do Z-Move (E ou F).') : null,
    r.ordem.length && r.total - r.hoje < 0.01 && !troca.length ? h('.aviso', null, 'Nenhum Z-Move muda o resultado aqui. A diferença está no nível ou na posição.') : r.ordem.length ? h('div', null, h('h2', null, 'Em quem gastar primeiro'),
      h('ol.zordem', null, r.ordem.map((o) => h('li', null, comBoneco(o.especie, o.shiny, h('span', null, h('b', null, o.nome), ' com ', zNome(o)), h('small', null, `${pct(o.antes)} para ${pct(o.chance)}${o.chance - o.antes < 0.01 ? ': quase não muda, pode esperar' : ''}`))))),
      h('p.fraco', null, `Cada Z-Move custa ${r.pecas} Fragmentos de Z-Move no Professor Carvalho. No mercado eles aparecem como “TM Disk Piece”.${precoZ(r.preco, r.pecas)} O Z-Move pronto não se vende e fica no Pokémon para sempre.`)) : null,
    h('h2', null, 'Pokémon por Pokémon'),
    h('.rola', null, h('table', null, h('thead', null, h('tr', null, h('th', null, 'Pokémon'), h('th', null, 'Z-Move de hoje'), h('th', null, 'O melhor para ele'), h('th.n', null, 'Vitórias com ele'))), h('tbody', null, r.lista.map(linha)))));
}
function abaZmove(c) {
  const z = c.zmoves;
  const medir = botao(z ? 'Testar de novo' : 'Achar os melhores Z-Moves', async () => { recado('Testando cada tipo em cada Pokémon. Leva 1 ou 2 minutos; pode continuar usando.'); const x = await acao('zmoves', { id: c.conta }); if (x) recado('Z-Moves testados.', 'pvp'); }, '.forte');
  return h('div', null,
    h('.linha', { style: 'margin:14px 0' }, medir, z ? h('span.fraco', null, `Testado ${quando(z.em)}.`) : null),
    z?.velha ? h('.aviso', null, 'Seu time mudou depois deste teste. Teste de novo para atualizar.') : null,
    z ? painelZ(z) : null,
    h('h2', null, 'Como funciona no PvP'),
    h('ul', null,
      h('li', null, 'O Z-Move tem poder 1.800 no PvP e carrega em 60 segundos. O golpe comum mais forte tem 600.'),
      h('li', null, 'O tipo precisa ser um dos tipos do Pokémon na hora de aplicar. Depois ele fica, mesmo se evoluir ou virar Mega.'),
      h('li', null, 'Especial usa o ataque especial contra a defesa especial. Físico usa o ataque contra a defesa. Trocar é de graça, com espera de 5 minutos.'),
      h('li', null, 'No PvP ele acerta um alvo só, e o TM em área (AoE) não muda nada. O AoE vale só na hunt.')));
}

// ---- Quanto falta para um horário ----
const HORA = 3600e3;
const falta = (ms) => { const h1 = Math.floor(ms / HORA); return h1 >= 48 ? `${Math.floor(h1 / 24)} dias` : h1 >= 1 ? `${h1} h ${Math.floor((ms % HORA) / 60e3)} min` : `${Math.max(1, Math.floor(ms / 60e3))} min`; };
