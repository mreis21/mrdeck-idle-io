// ---- PvP: só o seu time. As cinco melhores posições para ele e o que faz ele melhorar ----
const daConta = () => E.pvp?.contas.find((x) => x.conta === contaAtual());
const TIT = {
  formacoes: ['As 5 melhores posições do seu time', 'São sempre os mesmos Pokémons do seu time: só muda a casa de cada um. A conta usa os times das suas últimas partidas.'],
  forca: ['Dicas de melhora', 'O que mais sobe o seu time, do que ajuda mais para o que ajuda menos.'],
  zmove: ['Z-Move', 'Qual tipo rende mais em cada um do seu time, Físico ou Especial, e em quem gastar primeiro.'],
  comparar: ['Testar e comparar', 'Antes de comprar, cole a ficha do anúncio e veja se vale o preço e se melhora o seu time.'],
};
function telaPvp() {
  const c = daConta();
  if (!c) return h('.vazio', null, 'Abrindo…');
  const conta = minhaConta(); const livre = sub === 'comparar';
  return h('.larg', null, h('h1', null, TIT[sub][0]), h('p.fraco', null, TIT[sub][1]), barraOcupado(),
    c.presos.length && !livre ? h('.aviso.ruim', null, h('b', null, `${juntar(c.presos)} ${c.presos.length > 1 ? 'estão anunciados' : 'está anunciado'} no mercado. `), `Enquanto isso o seu time luta com ${c.presos.length > 1 ? `${c.presos.length} a menos` : 'um a menos'}, e as posições são para quem ficou.`) : null,
    !c.time.length && !livre ? h('.cartao.convite', null, h('h2', null, `Esperando os Pokémons de ${conta.nome}`), h('p', null, conta.conectada ? 'Preciso de pelo menos três Pokémons a partir do nível 150 nesta conta para montar o time.' : 'Assim que esta conta abrir no jogo, o time entra aqui sozinho.')) : ({ formacoes: abaFormacoes, forca: abaForca, zmove: abaZmove, comparar: abaComparar })[sub](c));
}
const barraOcupado = () => (E.ocupado && E.ocupado.nome ? h('.cartao.ocupado', null, h('.linha.entre', null, h('span', null, `${E.ocupado.nome}${E.ocupado.conta ? ` (${nomeConta(E.ocupado.conta)})` : ''}…`), h('span.fraco', null, `${E.ocupado.pct ?? 0}%`)), h('.barra', null, (() => { const i = h('i'); i.style.width = `${E.ocupado.pct ?? 0}%`; return i; })())) : null);

// ---- As cinco posições ----
const FO = {}; // conta -> qual das cinco está aberta
const cem = (v) => `${Math.round(v * 100)}`;
function timeEmCartas(c) {
  const ids = c.time.map((x) => x.id);
  pedirCartas(c.conta, ids);
  return h('div', null, h('h2', null, 'O seu time'), h('p.fraco', null, c.palpite ? `${c.time.length === 5 ? 'São os cinco mais fortes desta conta.' : `São os ${c.time.length} desta conta que já passaram do nível 150.`} Usa outro time? Abra o PvP no jogo uma vez e eu troco sozinho.` : 'É o time que está no PvP desta conta agora.'),
    h('.baralho', null, c.time.map((t) => carta(cartasProntas.get(chaveCarta(c.conta, t.id)) ?? null, { conta: c.conta }))));
}
// As últimas partidas da conta: quem mais aparece e contra quem o time mais perde
function quemEnfrenta(c) {
  const p = c.partidas; if (!p) return null;
  const chip = (x) => h('span', null, boneco(x.especie, false), h('b', null, x.nome), h('small.fraco', null, `${I(x.vezes)} ${x.vezes === 1 ? 'vez' : 'vezes'}, você ganha ${pct(x.vence)}`));
  return h('div', null, h('h2', null, 'Quem você enfrenta'), h('p.fraco', null, `Nas ${I(p.total)} partidas guardadas desta conta você ganhou ${I(p.vitorias)} (${pct(p.vitorias / p.total)}). Lidas do tracker ${quando(p.em)}.`),
    h('.duas', null, h('div', null, h('h3', null, 'Aparecem mais'), h('.contra', null, p.comuns.map(chip))), p.duros.length ? h('div', null, h('h3', null, 'Dão mais trabalho'), h('.contra', null, p.duros.map(chip))) : null));
}
function abaFormacoes(c) {
  const f = c.formacoes; const hr = c.hora;
  const indo = E.ocupado?.conta === c.conta && /^Procurando as 5/.test(E.ocupado.nome ?? '');
  const calcular = indo ? null : botao(f ? 'Calcular agora' : 'Calcular as 5 posições', async () => { recado('Calculando. Leva de 1 a 4 minutos; pode continuar usando.'); const x = await acao('formacoes', { id: c.conta }); if (x) recado('As 5 posições estão prontas.', 'pvp'); }, f && !f.outro ? '' : '.forte');
  const barra = h('.linha.entre.horap', null, h('span.fraco', null, indo ? 'Calculando agora. Leva de 1 a 4 minutos; pode continuar usando.' : f ? [`Feitas ${quando(f.em)}`, E.cfg.horaPvp ? `${f.reais ? `, com os times de ${I(f.reais)} partidas suas` : ''}. Confiro de 30 em 30 minutos.` : '.'] : E.cfg.horaPvp ? `A conta começa sozinha ${daqui(hr.proxima)}.` : 'O cálculo de 30 em 30 minutos está desligado.'),
    h('.linha', null, h('label.chave', null, h('input', { type: 'checkbox', checked: E.cfg.horaPvp, onchange: (e) => { const on = e.target.checked; e.target.blur(); acao('ajustar', { horaPvp: on }); } }), 'De 30 em 30 min'), calcular));
  if (!f) return h('div', null, barra, hr.erro ? h('.aviso.ruim', null, hr.erro) : null, h('.duas.formag', null, h('div', null, tabuleiro(c.time, {}, false, '.grande')), h('.cartao', null, h('h2', { style: 'margin-top:0' }, 'As 5 posições aparecem aqui'), h('p', null, indo || E.cfg.horaPvp ? 'Assim que a conta terminar. Enquanto isso, este é o seu time de agora.' : 'Clique em Calcular as 5 posições. Leva de 1 a 4 minutos, e você pode continuar usando. Este é o seu time de agora.'))), quemEnfrenta(c), timeEmCartas(c));
  const i = Math.min(FO[c.conta] ?? 0, f.lista.length - 1); const x = f.lista[i];
  const agora = new Map(c.time.map((t) => [t.id, t.casa])); const sei = !c.palpite && !f.outro;
  const noJogo = (y) => sei && y.time.every((t) => agora.get(t.id) === t.casa);
  const onde = (t) => { const de = agora.get(t.id); return !sei || de === undefined ? h('b.amar', null, ondeFica(t.casa)) : de === t.casa ? h('span.fraco', null, `já está certo: ${ondeFica(t.casa)}`) : [h('b.amar', null, ondeFica(t.casa)), h('span.fraco', null, ` (hoje na ${ondeFica(de)})`)]; };
  return h('div', null, barra, f.outro ? h('.aviso', null, indo ? 'O seu time mudou. Estou refazendo com o de agora.' : E.cfg.horaPvp ? 'O seu time mudou depois desta conta. Já vou refazer com o de agora.' : 'O seu time mudou depois desta conta. Clique em Calcular agora para refazer com o de hoje.') : f.lista[0].chance < 0.15 ? h('.aviso', null, h('b', null, 'Este time ainda está novo para o PvP. '), 'Mudar a posição ajuda pouco enquanto os níveis estão tão diferentes. ', h('button.liso', { onclick: () => irPara('pvp', 'forca') }, 'Ver o que melhorar')) : null,
    h('.cincof', { role: 'group', 'aria-label': 'Posições' }, f.lista.map((y, k) => h('button.umaf', { 'aria-pressed': String(k === i), onclick: () => { FO[c.conta] = k; desenhar(true); } }, h('span.numf', null, `${k + 1}ª`), h('b', { class: k === 0 ? 'bom' : '' }, noJogo(y) ? 'no jogo' : k === 0 ? 'a melhor' : `${cem(y.chance)} de 100`), h('small', null, y.frase)))),
    h('.duas.formag', null,
      h('div', null, tabuleiro(x.time.map((t) => ({ ...t, luta: true, casaAntes: sei ? agora.get(t.id) : t.casa })), {}, 'antes', '.grande')),
      h('.cartao.passosf', null, h('.placarf', null, h('div', null, h('.fraco', null, 'Vitórias no treino'), h('b.grande', null, cem(x.chance)), h('span.fraco', null, ' de cada 100')), f.hoje !== null && sei ? h('div', null, h('.fraco', null, 'Como está no jogo'), h('b.grande', null, cem(f.hoje)), h('span.fraco', null, ' de cada 100')) : null),
        noJogo(x) ? h('.aviso.ok', null, 'O seu time no jogo já está assim.') : null, h('b', null, 'Ponha assim no jogo'), h('ul.pecas', null, [...x.time].sort((p, q) => p.casa - q.casa).map((t) => h('li', null, boneco(t.especie, t.shiny, '.med'), h('div', null, h('b', null, t.nome), h('span.fraco', null, ` Nv ${I(t.nivel)}`), h('small', null, onde(t)))))),
        h('.ondeb', null, caminhoJogo('PvP', 'Equipe de PvP', 'Formações')), h('p.fraco.cinco5', null, 'O jogo guarda 5 formações: ponha uma destas em cada. Depois de mexer numa delas, ela só pode ser mudada de novo em 30 minutos; trocar de uma para outra não tem espera.'))),
    quemEnfrenta(c), timeEmCartas(c),
    h('p.fraco.rodape', null, 'O treino são lutas simuladas contra os times que você enfrentou (espécie e nível, do tracker) e outros comuns no Ranqueado. O tracker não mostra IVs nem a posição deles, então isso é sorteado. O número serve para comparar as cinco posições.'));
}

// ---- Dicas de melhora ----
const ICONE_DICA = { nivel: 'Nível', evoluir: 'Evoluir', refino: 'Refino', zmove: 'Z-Move', categoria: 'De graça' };
// O tipo do Z-Move é o que a aba Z-Move achou, se ela já testou este time: as duas telas dizem a mesma coisa
function textoDica(c, x) {
  if (!x.z) return x.texto;
  const m = c.zmoves && !c.zmoves.velha ? c.zmoves.lista.find((y) => y.id === x.id)?.melhor : null;
  return m ? `Colocar um Z-Move ${cat(m.fisico)} de ${TIPOS_PT[m.tipo] ?? m.tipo}` : `${x.texto} de ${TIPOS_PT[x.z] ?? x.z}`;
}
function abaForca(c) {
  const f = c.forca;
  const medir = botao(f ? 'Ver de novo' : 'Ver o que melhora', async () => { recado('Testando o seu time. Leva menos de um minuto ou dois.'); const x = await acao('pvpForca', { id: c.conta }); if (x) recado('Dicas prontas.', 'pvp'); }, f && !f.velha ? '' : '.forte');
  if (!f) return h('div', null, h('.cartao', { style: 'margin:16px 0' }, h('p', null, 'Testa, em cada um dos seus cinco, subir de nível, evoluir, refinar e pôr Z-Move. Depois mostra o que mais aumenta as vitórias.'), medir), timeEmCartas(c));
  const max = Math.max(0.01, ...f.melhorias.map((x) => x.media));
  return h('div', null, f.velha ? h('.aviso', null, 'O seu time mudou depois destas dicas. Veja de novo para atualizar.') : null,
    h('.linha.entre.horap', null, h('span.fraco', null, `Feitas ${quando(f.em)}. Hoje o time ganha ${cem(f.chance)} de cada 100 lutas no treino.`), medir),
    f.melhorias.length ? h('ol.dicas5', null, f.melhorias.map((x, i) => { const p = f.pokemons.find((y) => y.id === x.id); return h('li.cartao', null, h('span.num5', null, String(i + 1)), p ? boneco(p.especie, p.shiny, '.med') : null, h('div', null, h('b', null, x.nome), h('span', null, textoDica(c, x)), x.tipo === 'nivel' && x.horas ? h('small.fraco', null, `${tempo(x.horas)} na casa`) : null), h('span.selo', null, ICONE_DICA[x.tipo] ?? ''), h('.ganho5', null, h('b.bom', null, `+${Math.max(1, Math.round(x.media * 100))}`), h('small.fraco', null, ' vitórias em 100'), barraDe(x.media, max))); })) : h('.vazio', null, 'Nenhuma mudança pequena faz diferença agora. O que resolve aqui é nível.'),
    h('h2', null, 'Quem mais segura o time'), h('p.fraco', null, 'Quantas vitórias em cada 100 o time perde sem ele. Quem está no fim é o primeiro a melhorar ou trocar.'),
    h('.rola', null, h('table', null, h('thead', null, h('tr', null, h('th', null, 'Pokémon'), h('th', null, 'Força sozinho, de 1 a 10'), h('th.n', null, 'Falta que faz'))), h('tbody', null, f.pokemons.map((x) => h('tr', null, h('td', null, comBoneco(x.especie, x.shiny, x.nome, h('small', null, `Nv ${I(x.nivel)}, P${x.potencia}${x.shiny ? ', shiny' : ''}`))), h('td', null, notaBarra(x.nota)), h('td.n', null, x.falta === null ? '–' : `${Math.round(x.falta * 100)} em 100`)))))));
}

// ---- Testar um anúncio e comparar dois ----
const ANU = { texto: '', preco: '', moeda: 'orb', r: null };
const comp = { a: { texto: '', dono: '' }, b: { texto: '', dono: '' }, r: null };
function abaComparar(c) {
  const lado = (k, nome) => h('.cartao', null, h('label.colar', null, h('span', null, nome),
    h('textarea', { rows: 6, spellcheck: 'false', placeholder: 'Cole aqui a ficha copiada no jogo', oninput: (e) => { comp[k].texto = e.target.value; if (e.target.value.trim()) comp[k].dono = ''; } }, comp[k].texto)),
  h('label.colar', { style: 'margin-top:8px' }, h('span', null, 'ou um Pokémon seu'), h('select', { onchange: (e) => { comp[k].dono = e.target.value; if (e.target.value) comp[k].texto = ''; e.target.blur(); desenhar(true); } }, h('option', { value: '' }, 'escolher…'), (E.meusTodos ?? []).flatMap((k) => k.lista.map((p) => ({ ...p, conta: k.conta }))).map((p) => { const v = `${p.conta}:${p.id}`; return h('option', { value: v, selected: comp[k].dono === v }, `${p.nome} Nv ${I(p.nivel)} P${p.potencia}${p.shiny ? ' shiny' : ''} (${nomeConta(p.conta)})`); }))));
  const pega = (x) => { if (!x.dono) return { texto: x.texto }; const [conta, pokemonId] = x.dono.split(':').map(Number); return { conta, pokemonId }; };
  const ir = async () => {
    for (const [k, n] of [['a', 'primeiro'], ['b', 'segundo']]) if (!comp[k].dono && !comp[k].texto.trim()) { recado(`Falta o ${n} Pokémon.`, 'atencao'); return; }
    recado('Comparando. Leva menos de um minuto.');
    const r = await acao('comparar', { id: c.conta, a: pega(comp.a), b: pega(comp.b) });
    if (r) { comp.r = r; recado('Comparação pronta.', 'pvp'); desenhar(true); }
  };
  return h('div', null, blocoAnuncio(c), h('h2', null, 'Comparar dois Pokémons'), h('.dois', { style: 'margin:10px 0 16px' }, lado('a', 'Pokémon A'), lado('b', 'Pokémon B')), h('.linha', null, botao('Comparar', ir, '.forte'), comp.r ? h('button', { onclick: () => { comp.a = { texto: '', dono: '' }; comp.b = { texto: '', dono: '' }; comp.r = null; desenhar(true); } }, 'Limpar') : null), comp.r ? quadroComparar(comp.r) : null);
}
function quadroComparar(r) {
  const [A, B] = r.lados; const v = r.pvp;
  const linha = (rot, a, b, mostra, dica) => { const d = a === null || b === null || a === undefined || b === undefined ? 0 : a - b; const cel = (x, venceu) => h('td.n', { class: venceu ? 'venceu' : '' }, x === null || x === undefined ? '–' : mostra(x)); return h('tr', null, h('th', { scope: 'row', title: dica ?? null }, rot, dica ? h('small', null, dica) : null), cel(a, d > 0), cel(b, d < 0)); };
  const pve = [A.dano, B.dano];
  const nomeA = A.nome === B.nome ? `${A.nome} A` : A.nome; const nomeB = A.nome === B.nome ? `${B.nome} B` : B.nome;
  const frase = (rot, a, b, texto) => h('.cartao', null, h('.fraco', null, rot), h('b', null, Math.abs(a - b) < 1e-9 ? 'Empate' : a > b ? nomeA : nomeB), h('.fraco', null, texto));
  const bloco = (t, ls) => h('tbody', null, h('tr.titulo', null, h('th', { colSpan: 3 }, t)), ls);
  const S = [['hp', 'HP'], ['atk', 'Ataque'], ['def', 'Defesa'], ['spAtk', 'Ataque especial'], ['spDef', 'Defesa especial'], ['speed', 'Velocidade']];
  const vezes2 = Math.max(...pve) / Math.max(1, Math.min(...pve));
  return h('div', null,
    [A, B].flatMap((x, i) => x.avisos.length ? [h('.aviso', null, `${i ? nomeB : nomeA}: ficha ${x.avisos.join('; ')}.`)] : []),
    h('.numeros', null, frase('Mais forte no PvP', v.noTime ? v.noTime[0].chance : v.duelo, v.noTime ? v.noTime[1].chance : 1 - v.duelo, v.noTime ? `no seu time: ${pct(Math.max(v.noTime[0].chance, v.noTime[1].chance))} de vitórias contra ${pct(Math.min(v.noTime[0].chance, v.noTime[1].chance))}` : 'no duelo de um contra um'),
      frase('Bate mais no PvE', pve[0], pve[1], `${vezes2.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} vezes o dano do outro`)),
    h('.rola', null, h('table.versus', null, h('thead', null, h('tr', null, h('th', null, ''), h('th.n', null, nomeA, descr(A.ficha)), h('th.n', null, nomeB, descr(B.ficha)))),
      bloco('PvP', [linha('Alcance no tabuleiro', A.alcance, B.alcance, (x) => (x === 1 ? 'corpo a corpo' : `${x} casas`)), h('tr', null, h('th', { scope: 'row' }, 'Passiva'), [A, B].map((x) => h('td.n', null, x.passiva ?? 'nenhuma'))), linha('Duelo um contra um', v.duelo, 1 - v.duelo, pct), v.notas ? linha('Força contra seus adversários', v.notas[0], v.notas[1], (x) => `${n1(x)} de 10`) : null, v.noTime ? linha('Vitórias do seu time com ele', v.noTime[0].chance, v.noTime[1].chance, pct, `hoje: ${pct(v.hoje)}`) : null,
        v.noTime ? h('tr', null, h('th', { scope: 'row' }, 'Melhor lugar no time'), v.noTime.map((x) => h('td.n', null, x.sai ? `no lugar de ${x.sai}` : 'na vaga', x.ganho <= x.margem ? h('small', null, 'não melhora o time') : null))) : null]),
      bloco('PvE (hunts)', [
        linha('Dano por minuto', A.dano, B.dano, curto, 'contra o mesmo alvo'), linha('Quanto aguenta', A.resistencia, B.resistencia, curto, 'HP e defesas juntos')]),
      bloco('IVs e preço', [linha('IVs no lugar certo, dano', A.ivs?.pontosDano, B.ivs?.pontosDano, (x) => `${x} de 100`), linha('IVs no lugar certo, geral', A.ivs?.pontos, B.ivs?.pontos, (x) => `${x} de 100`),
        h('tr', null, h('th', { scope: 'row' }, 'Preço justo'), [A, B].map((x) => h('td.n', null, !x.preco ? '–' : null, x.preco?.gold.justo ? h('div', null, din(x.preco.gold.justo, 'gold')) : null, x.preco?.orb.justo ? h('div', null, din(x.preco.orb.justo, 'orb')) : null, x.preco && !x.preco.gold.justo && !x.preco.orb.justo ? 'sem vendas' : null)))]),
      bloco('Status no nível de agora', S.map(([k, n]) => linha(n, A.stats[k], B.stats[k], (x) => I(x)))))));
}

// Cola a ficha de um anúncio que está vendo no jogo
function blocoAnuncio(c) {
  const ir = async () => {
    if (!ANU.texto.trim()) { recado('Cole a ficha do anúncio.', 'atencao'); return; }
    recado('Avaliando. Leva menos de um minuto.');
    const r = await acao('testarAnuncio', { id: c.conta, texto: ANU.texto, preco: lerPreco(ANU.preco) ?? 0, moeda: ANU.moeda });
    if (r) { ANU.r = r; recado('Pronto.', 'pvp'); document.activeElement?.blur?.(); desenhar(true); }
  };
  const r = ANU.r;
  return h('.cartao', null, h('h2', { style: 'margin-top:0' }, 'Vale a pena comprar este?'),
    h('.anuncio', null, h('label.colar', null, 'Ficha do anúncio', h('textarea', { rows: 3, spellcheck: false, placeholder: 'No jogo, abra a ficha do Pokémon à venda, clique em Copiar p/ ChatGPT e cole aqui', oninput: (e) => { ANU.texto = e.target.value; } }, ANU.texto)),
      h('label', null, 'Preço pedido', h('.linha.junta', null, h('input', { value: ANU.preco, placeholder: 'ex.: 45 ou 30 mi', inputmode: 'decimal', oninput: (e) => { ANU.preco = e.target.value; }, onkeydown: (e) => { if (e.key === 'Enter') ir(); } }), h('select', { 'aria-label': 'Moeda', onchange: (e) => { ANU.moeda = e.target.value; } }, [['orb', 'gemas'], ['gold', 'coins']].map(([v, n]) => h('option', { value: v, selected: ANU.moeda === v }, n))))), botao('Avaliar', ir, '.forte')),
    r ? h('.verso.resposta', null, carta(r.carta), h('div', null, vereditos(r))) : null);
}
function vereditos(r) {
  const l = []; const b = r.compra; const m = r.time?.melhor;
  if (b && b.lucro !== null) l.push(h('p.frase', null, b.lucro > 0 && b.confianca !== 'baixa' ? h('b.bom', null, 'Dá lucro revendendo. ') : b.lucro > 0 ? h('b', null, 'Talvez dê lucro. ') : h('b.ruim', null, 'Não dá lucro revendendo. '), b.justo ? `O preço justo é ${dinc(b.justo, b.moeda)}${b.vender === 'orb' && b.moeda === 'gold' ? ', e rende mais vendendo em gemas' : ''}. Sobraria ${dinc(b.lucro, b.moeda)}, já sem a taxa e a diária.` : '', b.confianca === 'baixa' ? ' Há poucas vendas parecidas, então não confie muito.' : ''));
  else if (r.preco) l.push(h('p.frase', null, 'Preço justo: ', [r.preco.orb.justo ? din(r.preco.orb.justo, 'orb') : null, r.preco.orb.justo && r.preco.gold.justo ? ' ou ' : null, r.preco.gold.justo ? din(r.preco.gold.justo, 'gold') : null, !r.preco.orb.justo && !r.preco.gold.justo ? 'sem vendas parecidas' : null], '.'));
  if (r.time?.erro) l.push(h('p.fraco', null, r.time.erro));
  else if (m) l.push(h('p.frase', null, m.media > m.margem && m.media > 0.005 ? [h('b.bom', null, 'Melhora o seu time. '), `Vitórias de ${pct(r.time.atual)} para ${pct(m.chance)}${m.sai ? `, no lugar de ${m.sai}` : ', na vaga'}.`] : [h('b', null, 'Não melhora o seu time. '), `Hoje ele ganha ${pct(r.time.atual)}; com este, ${pct(m.chance)}.`], r.time.abaixoDoNivel ? ' Ainda está abaixo do nível 150 do Ranqueado.' : ''));
  else l.push(h('p.fraco', null, 'Ainda não sei o time desta conta, então não dá para dizer se ele melhora o PvP.'));
  if (r.plano.vira) l.push(h('p', null, r.plano.frase));
  if (r.avisos.length) l.push(h('p.fraco', null, `A ficha veio ${r.avisos.join('; ')}.`));
  return l;
}
