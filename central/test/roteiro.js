// O caminho inteiro de quem usa: planilha, fichas, time, formações, adversário, anúncio, itens e rotina.
const assert = require('assert');
const { textoDaFicha, planilha } = require('./ajuda');
const { nomeDe } = require('../src/motor-pvp');
const J = require('../src/nota-jogo');
const EU = process.env.EU ?? 'Treinador1'; // o nick da primeira conta (com DADOS, o que está guardado lá)
let semente = 7; const rnd = () => (semente = (semente * 16807) % 2147483647) / 2147483647;
const iv = () => Object.fromEntries(['hp', 'atk', 'def', 'spAtk', 'spDef', 'speed'].map((k) => [k, 8 + Math.floor(rnd() * 25)]));
const F = (speciesId, level, extra = {}) => { const f = { speciesId, level, quality: 1.5, potencia: 4, shiny: false, ivs: iv(), refino: {}, ...extra }; f.nota = J.notaDe(f); return f; };
const TIME = [F(248, 2100, { tmElemental: 'ROCK', tmFisico: true }), F(6, 2300, { shiny: true, potencia: 2 }), F(130, 1900), F(94, 2050, { tmElemental: 'GHOST' }), F(143, 2200, { refino: { hp: 12 } })];
const BANCO = [F(149, 2150, { potencia: 5 }), F(65, 1700), F(4, 20, { quality: 1.75 }), F(5, 90, { quality: 1.7 }), F(16, 12, { quality: 0.9, potencia: 1 }), F(445, 300, { potencia: 5 })];
const RIVAL = [F(248, 2600), F(376, 2500), F(658, 2400, { shiny: true, potencia: 1 }), F(448, 2550), F(143, 2300)];

function vendas(agora) { // um mercado de mentira com regra conhecida: preço cresce com nível e nota
  const l = []; const esp = [130, 6, 248, 149, 94, 143, 65, 5, 9, 3];
  for (let i = 0; i < 4200; i++) {
    const e = esp[Math.floor(rnd() * esp.length)]; const nivel = Math.round(60 * 40 ** rnd()); const nota = 3.5 + rnd() * 1.4; const orb = rnd() < 0.4;
    const barato = i % 9 === 0 ? 0.62 : 1;
    const justo = 18e6 * (1 + esp.indexOf(e) / 8) * (nivel / 60) ** 0.45 * 1.25 ** ((nota - 3.5) * 4) * (0.93 + rnd() * 0.14) * barato;
    l.push({ em: agora - i * 40e3, tipo: 'Pokemon', item: `${nomeDe(e)} Nv ${nivel}`, moeda: orb ? 'orb' : 'gold', total: orb ? Math.max(2, Math.round(justo / 8e6)) : Math.round(justo), nivel, nota, iv: 90 + Math.floor(rnd() * 70), potencia: 1 + Math.floor(rnd() * 3), qualidade: 1 + rnd() * 0.7 });
  }
  for (let i = 0; i < 700; i++) for (const [nome, g, o] of [['Boss Token', 72e6, 9], ['Fire Stone', 90e3, 0]]) { const orb = o && i % 2; const q = 1 + (i % 4); l.push({ em: agora - i * 200e3, tipo: 'Item', item: nome, qtd: q, moeda: orb ? 'orb' : 'gold', total: orb ? o * q : Math.round(g * q * (0.95 + rnd() * 0.1)) }); }
  l.push({ em: agora - 7200e3, tipo: 'Pokemon', item: 'Gyarados Nv 700', moeda: 'gold', total: 40e6, nivel: 700, nota: 4.2, iv: 133, potencia: 2, qualidade: 1.44, vendedor: 'alguem', comprador: EU }, { em: agora - 600e3, tipo: 'Pokemon', item: 'Gyarados Nv 705', moeda: 'gold', total: 60e6, nivel: 705, nota: 4.2, iv: 133, potencia: 2, qualidade: 1.44, vendedor: EU.toUpperCase(), comprador: 'outro' });
  return l;
}

module.exports = async ({ T, texto, clicar, foto, inteira, ir, ok, ate, dorme, arquivos, programa, tamanho, reabrir }) => {
  const colarNaTela = (t) => T(`(() => { document.activeElement?.blur?.(); const d = new DataTransfer(); d.setData('text', ${JSON.stringify(t)}); document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true })); return true; })()`);
  const recado = () => T('document.querySelector("#recado").textContent');
  const real = /19\.\d{3} vendas de Pokémon|vendas de Pokémon e/.test(await texto());
  assert(/Como abastecer o MRdeck/.test(await texto())); ok('abre no Início'); await foto('01-inicio');
  if (await T('E.contas.length') === 1) { await T(`acao('contaEditar', { id: E.contas[0].id, nome: ${JSON.stringify(EU)}, nivel: 2600 })`); await T("acao('contaNova', { nome: 'Treinador2' })"); } else await T("acao('contaEditar', { id: E.contas[0].id, nivel: 2600, xpHora: 12e6 })");
  await ate(() => T("E.contas.length > 1 && E.contas[0].nivel === 2600"), 3000, 'contas'); await T('trocarConta(E.contas[0].id)');

  // planilha solta na janela
  const antes = await T('E.dados.pokemon');
  if (!real) { await ir('mercado', 'radar'); assert(/Primeiro, a planilha de preços/.test(await texto())); await foto('02-sem-precos'); }
  const csv = planilha(vendas(Date.now()));
  await T(`(() => { const d = new DataTransfer(); d.items.add(new File([${JSON.stringify(csv)}], 'pokeidle-tabela-de-precos-tudo-2026-12-27.csv', { type: 'text/csv' })); document.dispatchEvent(new DragEvent('dragenter', { dataTransfer: d, bubbles: true })); return !document.querySelector('#solte').hidden; })()`).then((v) => assert(v, 'mostra onde soltar'));
  await foto('03-soltando');
  await T(`(() => { const d = new DataTransfer(); d.items.add(new File([${JSON.stringify(csv)}], 'precos.csv', { type: 'text/csv' })); document.dispatchEvent(new DragEvent('drop', { dataTransfer: d, bubbles: true, cancelable: true })); })()`);
  await ate(async () => /vendas na planilha/.test(await recado()), 30000, 'planilha lida'); assert(/2 negócios são seus/.test(await recado()), await recado()); await ate(() => T(`E.dados.pokemon > ${antes + 4000}`), 20000, 'vendas contadas'); ok('planilha solta na janela: preços e os seus negócios');
  const total = await T('E.dados.pokemon'); await colarNaTela(csv); await ate(async () => /nenhuma nova/.test(await recado()), 30000, 'mesma planilha'); assert.equal(await T('E.dados.pokemon'), total); ok('a mesma planilha de novo não conta duas vezes');

  // fichas
  await ir('meus'); await foto('04-meus-vazio');
  await colarNaTela(textoDaFicha(TIME[0])); await ate(() => T('E.contas[0].total === 1'), 5000, 'uma ficha'); assert((await recado()).includes(`Tyranitar guardado em ${EU}`)); ok('Ctrl+V em qualquer lugar guarda a ficha');
  await T(`(() => { const t = document.querySelector('.cola textarea'); t.focus(); t.value = ${JSON.stringify([...TIME.slice(1), ...BANCO].map(textoDaFicha).join('\n\n'))}; t.dispatchEvent(new Event('input')); t.dispatchEvent(new Event('paste')); })()`);
  await ate(() => T('E.contas[0].total === 11'), 8000, 'onze fichas'); ok('várias fichas coladas de uma vez');
  await colarNaTela(textoDaFicha({ ...TIME[2], level: 1950 })); await ate(() => T("E.meus?.lista.find((x) => x.nome === 'Gyarados')?.nivel === 1950"), 5000, 'atualiza'); assert.equal(await T('E.contas[0].total'), 11); ok('colar de novo só atualiza o nível');
  await colarNaTela('qualquer coisa'); await ate(async () => /Não reconheci/.test(await recado()), 4000, 'texto estranho'); ok('texto estranho explica o que entra aqui');
  await ate(async () => (await T("document.querySelectorAll('.apto .nt').length")) >= 11, 90000, 'cartas'); await inteira('05-meus'); assert(/Já pode virar Charizard/.test(await texto())); assert(/Nem evoluindo chega/.test(await texto())); ok('cartas com nota, plano e preço');
  await T("[...document.querySelectorAll('.apto')].find((x) => /Garchomp/.test(x.textContent)).querySelector('.doisb button:last-child').click()"); await ate(() => T("/Quanto vale/.test(document.querySelector('#dlg').innerText)"), 20000, 'ficha aberta'); await dorme(500); await foto('06-pokemon'); await T("document.querySelector('#dlg').close()"); ok('ficha aberta: nota, caminho, preço e quanto vale subindo');

  // time
  await ir('pvp', 'time'); await foto('07-time-vazio');
  for (const n of ['Tyranitar', 'Charizard', 'Gyarados', 'Gengar', 'Snorlax']) { assert(await T(`(() => { const b = [...document.querySelectorAll('.bancot button')].find((x) => /${n}/.test(x.textContent)); if (!b) return false; b.click(); return true; })()`), n); await dorme(350); }
  await ate(() => T('E.pvp.contas[0].time.length === 5'), 5000, 'cinco no time'); ok('time montado pelo tabuleiro');
  const casas0 = await T('JSON.stringify(E.pvp.contas[0].time.map((x) => x.casa))'); assert.equal(new Set(JSON.parse(casas0)).size, 5);
  await T("document.querySelector('.topot .casa.tem').click()"); await dorme(200); await foto('08-time-mexendo'); await T("[...document.querySelectorAll('.topot .casa')][29].click()"); await ate(() => T('E.pvp.contas[0].time.some((x) => x.casa === 29)'), 3000, 'moveu'); ok('clicar no Pokémon e na casa muda a posição');
  assert(await clicar('Achar a melhor posição')); await dorme(1500); await foto('09-analisando');
  await ate(() => T('!!E.pvp.contas[0].analise?.posicao && !E.ocupado'), 600000, 'análise'); await dorme(500); await inteira('10-time-analisado'); assert(/Posição sugerida|já é a melhor/.test(await texto())); ok('análise da posição');
  if (await clicar('Já mudei no jogo')) { await ate(async () => /já é a melhor que encontrei/.test(await texto()), 5000, 'posição usada'); ok('marca a posição que você mudou no jogo'); }
  await ir('pvp', 'formacoes'); assert(await clicar('Montar as formações')); await ate(() => T('!!E.pvp.contas[0].formacoes && !E.ocupado'), 900000, 'formações'); await dorme(400); await inteira('11-formacoes');
  const fs = await T('E.pvp.contas[0].formacoes'); assert(fs.lista.length >= 2 && fs.lista.length <= 5); assert(fs.lista.every((x) => x.nome.length <= 30 && x.time.length === 5 && new Set(x.time.map((y) => y.casa)).size === 5)); for (let i = 1; i < fs.lista.length; i++) assert(fs.lista[i - 1].chance >= fs.lista[i].chance); ok(`${fs.lista.length} formações para o Rodízio, da melhor para a pior`);
  await ir('pvp', 'forca'); await clicar('Medir a força'); await ate(() => T('!!E.pvp.contas[0].forca && !E.ocupado'), 600000, 'força'); await dorme(400); await inteira('12-forca'); ok('força do time');
  await ir('pvp', 'zmove'); await clicar('Achar os melhores'); await ate(() => T('!!E.pvp.contas[0].zmoves && !E.ocupado'), 600000, 'z-move'); await dorme(400); await inteira('13-zmove'); ok('melhores Z-Moves');

  // adversário colado
  await ir('pvp', 'rivais');
  await T(`(() => { const i = document.querySelector('.advf input'); i.value = 'Rival_1'; i.dispatchEvent(new Event('input')); const t = document.querySelector('.advf textarea'); t.value = ${JSON.stringify(RIVAL.map(textoDaFicha).join('\n'))}; t.dispatchEvent(new Event('input')); t.dispatchEvent(new Event('paste')); })()`);
  await ate(async () => /Rival_1/.test(await T("document.querySelector('.guardados')?.innerText ?? ''")), 8000, 'adversário guardado'); await ate(async () => /ideal para vencer este time/i.test(await texto()), 400000, 'estudo do adversário'); await dorme(600); await inteira('14-adversario'); ok('adversário colado: cartas, melhor formação e Pokémon ideal');
  await T("[...document.querySelectorAll('.guardados .itemf')].find((x) => /Rival_1/.test(x.textContent)).querySelectorAll('.dirb button')[1].click()"); await ate(() => T("document.querySelector('#dlg').open"), 5000, 'posição dele'); await T("document.querySelector('#dlg .casa.tem').click()"); await dorme(200); await foto('15-posicao-dele'); await T("[...document.querySelectorAll('#dlg .casa')].find((x) => !x.classList.contains('tem')).click()"); await dorme(150); assert(await clicar('Guardar', '#dlg')); await ate(async () => /Posição dele guardada/.test(await recado()), 5000, 'guardou'); ok('marca onde ele começa');

  // anúncio e comparação
  await ir('pvp', 'comparar');
  await T(`(() => { const t = document.querySelector('.anuncio textarea'); t.value = ${JSON.stringify(textoDaFicha(F(149, 2400, { potencia: 5, shiny: false })))}; t.dispatchEvent(new Event('input')); const i = document.querySelector('.anuncio input'); i.value = '30 mi'; i.dispatchEvent(new Event('input')); const s = document.querySelector('.anuncio select'); s.value = 'gold'; s.dispatchEvent(new Event('change')); })()`);
  assert(await clicar('Avaliar')); await ate(async () => /Melhora o seu time|Não melhora o seu time/.test(await texto()), 200000, 'anúncio'); await dorme(400); await foto('16-anuncio'); assert(/lucro/.test(await texto())); ok('anúncio: preço e se melhora o time');
  await T(`(() => { const [a, b] = [...document.querySelectorAll('.dois textarea')]; a.value = ${JSON.stringify(textoDaFicha(TIME[1]))}; a.dispatchEvent(new Event('input')); const s = document.querySelectorAll('.dois select')[1]; s.value = s.options[3].value; s.dispatchEvent(new Event('change')); })()`); assert(await clicar('Comparar')); await ate(async () => /Mais forte no PvP/i.test(await texto()), 200000, 'comparação'); await dorme(300); await inteira('17-comparar'); ok('compara dois Pokémon');

  // mercado
  await ir('mercado', 'radar'); await ate(async () => /Onde pôr:/.test(await texto()) || /Nenhuma busca passou/.test(await texto()), 90000, 'buscas'); await dorme(400); await inteira('18-radar'); const op = await T('OP.r.lista'); assert(op.length && op.every((x) => x.certos / x.vezes >= 0.75 && !/ Stone$/.test(x.nome))); ok(`${op.length} buscas para o Radar, nenhuma pedra`);
  await ir('mercado', 'vender'); await dorme(1200); await T("[...document.querySelectorAll('tr')].find((x) => /Boss Token/.test(x.textContent)).querySelector('input.marca').click()"); await ate(() => T("'Boss Token' in (E.meusItens ?? {})"), 4000, 'item marcado'); await dorme(500); await inteira('19-vender'); ok('itens para vender com o preço pronto');
  await ir('mercado', 'precificador'); await T(`(() => { const t = document.querySelector('.colar textarea'); t.value = ${JSON.stringify(textoDaFicha(BANCO[0]))}; t.dispatchEvent(new Event('input')); t.dispatchEvent(new Event('paste')); })()`); await ate(async () => /Como cheguei no preço/.test(await texto()), 20000, 'preço'); await inteira('20-precificador'); ok('precificador pela ficha');
  await ir('mercado', 'lucro'); await ate(async () => /Últimos negócios/.test(await texto()), 8000, 'lucro'); const gy = await T("E.historico.linhas.find((l) => l.nome === 'Gyarados' && l.lado === 'venda' && l.bruto === 60e6)"); assert.equal(gy.lucro, 51e6 - 40e6); ok('lucro da revenda pela planilha, mesmo com o nível mudando'); await foto('21-lucro');
  await ir('mercado', 'monitor'); await dorme(1500); await foto('22-precos'); await ir('mercado', 'nivel'); await dorme(1200); await foto('23-nivel'); ok('preços e nível');

  await ir('auto'); await dorme(400); await inteira('24-automacoes'); assert(/Vender no RMT/.test(await texto()) && /Charmeleon/.test(await texto())); ok('guia das automações com a fila da casa');
  await ir('rotina'); await T("document.querySelector('input.marca').click()"); await ate(() => T('Object.values(E.rotina[0].feito)[0] === true'), 3000, 'marcou'); await inteira('25-rotina'); ok('rotina marcada');
  await ir('inicio'); assert(await clicar('Abrir o jogo')); assert.deepEqual(programa.pop(), { programa: 'jogo' }); await inteira('26-inicio-cheio'); await T('abrirApoio()'); await dorme(300); await foto('27-pix'); await T("document.querySelector('#dlg').close()"); ok('abrir o jogo pede ao Windows, sem abrir nada aqui dentro');

  await tamanho(1040, 700); for (const [i, [p, s]] of [['inicio'], ['meus'], ['mercado', 'radar'], ['mercado', 'vender'], ['pvp', 'time'], ['pvp', 'formacoes'], ['pvp', 'rivais'], ['auto'], ['rotina']].entries()) { await ir(p, s); await dorme(500); await foto(`3${i}-estreita-${p}${s ? `-${s}` : ''}`); } ok('janela estreita'); await tamanho(1366, 728);
  await dorme(800); const n = Object.keys(arquivos).length; await reabrir(); await ate(() => T('E.contas[0].total === 11 && E.contas[0].noTime === 5'), 20000, 'dados de volta'); await ir('pvp', 'formacoes'); assert(/Recomendo/.test(await texto())); ok(`fecha e abre com tudo guardado (${n} arquivos)`);
};
