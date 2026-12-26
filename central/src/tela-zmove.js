// Aba Z-Move, time dos torneios, agenda do Ranqueado e o botão de apoio.
'use strict';
const cat = (fisico) => (fisico ? 'Físico' : 'Especial');
const zNome = (z) => [tipoChip(z.tipo, '.mini'), ` ${cat(z.fisico)}`];
let zRival = null; // { conta, nick, r | erro | pedindo }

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
    h('p.frase', null, r.nick ? `Contra ${r.nick}, hoje você ganha ` : 'Contra os times que você enfrenta, hoje você ganha ', h('b', null, pct(r.hoje)), (novo.length || troca.length) && r.total - r.hoje >= 0.01 ? [' das lutas. Com os melhores Z-Moves em todos: ', h('b', null, pct(r.total)), '.'] : novo.length ? ' das lutas.' : ' das lutas, e os Z-Moves do time já são os melhores.'),
    troca.length ? h('.aviso', null, h('b', null, 'De graça agora: '), troca.map((x, i) => [i ? '; ' : '', `${x.nome} para ${cat(x.troca.fisico)}`]), '. No jogo, abra a ficha dele e toque no selo do Z-Move (E ou F).') : null,
    r.ordem.length && r.total - r.hoje < 0.01 && !troca.length ? h('.aviso', null, 'Nenhum Z-Move muda o resultado aqui. A diferença está no nível ou na formação.') : r.ordem.length ? h('div', null, h('h2', null, 'Em quem gastar primeiro'),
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
// Dentro do painel de um adversário: o melhor Z-Move contra o time dele
function blocoZRival(c, nick) {
  const z = zRival?.conta === c.conta && zRival.nick === nick ? zRival : null;
  const pedir = async () => {
    zRival = { conta: c.conta, nick, pedindo: true }; desenhar(true);
    const r = await mandar('zmoves', { id: c.conta, nick });
    if (zRival?.nick !== nick || zRival.conta !== c.conta) return;
    zRival = { conta: c.conta, nick, r: r?.r, erro: r?.r ? null : r?.erro ?? 'Não deu para testar agora.' }; desenhar(true);
  };
  return h('div', null, h('h2', null, 'Melhor Z-Move contra este time'),
    z?.r ? painelZ(z.r) : z?.erro ? h('.aviso.ruim', null, z.erro) : h('.linha', null, h('button', { onclick: pedir, disabled: !!z?.pedindo }, z?.pedindo ? 'Testando…' : 'Descobrir'), h('span.fraco', null, 'Testa cada tipo, Físico e Especial, em cada Pokémon seu.')));
}

// ---- Time para torneio ----
const torneios = new Map(); // conta:modo -> resultado
function blocoTorneio(c) {
  const pedir = async (modo) => { recado('Montando o time. Leva alguns minutos; pode continuar usando.'); const x = await mandar('torneio', { id: c.conta, modo }); torneios.set(`${c.conta}`, x?.r ?? { erro: x?.erro ?? 'Não deu para montar agora.' }); if (x?.r) recado(`Time do ${x.r.nome} pronto.`, 'pvp'); desenhar(true); };
  const r = torneios.get(`${c.conta}`);
  return h('div', null, h('h2', null, 'Time para torneio'),
    h('p.fraco', null, 'O Showdown (toda quarta, 21:00) não aceita shiny, P5, lendário, Outland, Z-Move nem AoE, e o nível conta só até 150. O Amador (dia 15) não aceita shiny, P5 nem lendário.'),
    h('.linha', null, h('button', { onclick: () => pedir('showdown') }, 'Montar para o Showdown'), h('button', { onclick: () => pedir('amador') }, 'Montar para o Amador')),
    r?.erro ? h('.aviso.ruim', { style: 'margin-top:10px' }, r.erro) : r ? h('.duas', { style: 'margin-top:14px' }, h('div', null, tabuleiro(r.time.map((x) => ({ ...x, luta: true })), {}, false)),
      h('div', null, h('p.frase', null, `${r.nome}: ganha `, h('b', null, pct(r.chance)), ' das lutas simuladas com essas regras.'),
        h('table', null, h('tbody', null, r.time.map((x) => h('tr', null, h('td', null, comBoneco(x.especie, x.shiny, x.nome, h('small', null, `Nv ${I(x.nivel)}${x.lutaComo < x.nivel ? `, luta como ${I(x.lutaComo)}` : ''}, P${x.potencia}`))), h('td', null, `casa ${x.casa + 1}`))))),
        h('p.fraco', null, `${I(r.podem)} Pokémon desta conta ${r.podem === 1 ? 'pode' : 'podem'} entrar.${Object.keys(r.fora).length ? ` De fora: ${Object.entries(r.fora).map(([k, n]) => `${I(n)} ${k}`).join(', ')}.` : ''} Os adversários são os do seu Ranqueado, com as mesmas restrições. Monte este time no jogo, em Torneio.`))) : null);
}

// ---- Agenda do Ranqueado (horário de Brasília) ----
const HORA = 3600e3;
function agendaPvp(agora = Date.now()) {
  const br = new Date(agora - 3 * HORA); // relógio de Brasília lido em UTC
  const meiaNoite = Date.UTC(br.getUTCFullYear(), br.getUTCMonth(), br.getUTCDate());
  const fimDia = (d) => meiaNoite + d * 24 * HORA + 23 * HORA + 59 * 60e3 + 3 * HORA;
  let semana = fimDia((6 - br.getUTCDay() + 7) % 7);
  if (semana <= agora) semana += 7 * 24 * HORA;
  let mes = semana; // o último sábado do mês
  for (;;) { const p = new Date(mes + 7 * 24 * HORA - 3 * HORA); if (p.getUTCMonth() !== new Date(mes - 3 * HORA).getUTCMonth()) break; mes += 7 * 24 * HORA; }
  return { semana, mes };
}
const falta = (ms) => { const h1 = Math.floor(ms / HORA); return h1 >= 48 ? `${Math.floor(h1 / 24)} dias` : h1 >= 1 ? `${h1} h ${Math.floor((ms % HORA) / 60e3)} min` : `${Math.max(1, Math.floor(ms / 60e3))} min`; };
function blocoAgenda(c) {
  const agora = Date.now(); const { semana, mes } = agendaPvp(agora);
  const ult = c.ultimaPartida; const horas = ult ? (agora - ult) / HORA : null;
  const pr = Number(c.rank?.pontos) || 0;
  const cai = pr >= 1500 && horas !== null ? 24 - horas : null;
  return h('.agenda', null,
    h('span', null, 'A semana fecha em ', h('b', null, falta(semana - agora))), h('span', null, 'O mês fecha em ', h('b', null, falta(mes - agora))),
    horas === null ? null : horas >= 24 ? h('span.ruim', null, 'Sem partida há mais de 24 h: jogue uma para entrar no prêmio da semana') : cai !== null && cai < 8 ? h('span.ruim', null, `Jogue em até ${falta(cai * HORA)} para não cair dos 1.500 pontos`) : h('span.fraco', null, `Última partida ${quando(ult)}`));
}
