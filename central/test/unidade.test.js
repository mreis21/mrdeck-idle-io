// node test/unidade.test.js — contas, limites e fluxo de compra e venda, sem abrir janela nenhuma
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const N = require('../src/nucleo-mercado');
const { avaliarIvs } = require('../src/nucleo-ficha');
const M = require('../src/motor-pvp');
const { Conta } = require('../src/ponte');
const { Vendas } = require('../src/vendas');
const { Mercado, PADRAO } = require('../src/mercado');
const { Pvp } = require('../src/pvp');
const { abrir } = require('../src/guarda');
const { Mundo, ficha, ivs } = require('./jogo-falso');
const D = require('./partidas-reais.json');

const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'central-'));
const dorme = (ms) => new Promise((r) => setTimeout(r, ms));
const ate = async (fn, ms = 6000, oque = 'condição') => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return; await dorme(20); } throw new Error(`não aconteceu: ${oque}`); };
const testes = [];
const teste = (nome, fn) => testes.push([nome, fn]);
const vivo = setInterval(() => {}, 1000);
let n = 0;

// Liga contas do programa direto ao jogo de mentira, passando pelo mesmo formato que a página usa
function montar({ mundo = new Mundo(), quantas = 1, cfg = {}, tempos = {} } = {}) {
  const cs = Array.from({ length: quantas }, (_, i) => {
    let g = null;
    const conta = new Conta(i + 1, (m) => setImmediate(() => mundo.pedido(g, m)), { folgaMs: 0, prazoMs: 1500 });
    const estado = {};
    const bolsa = new Map();
    g = mundo.entrar((m) => setImmediate(() => {
      if (m.t === 'welcome' || m.t === 'estado') {
        if (m.mercado) { conta.receber({ t: 'central.conexao', aberta: true }); conta.receber({ t: 'central.regras', mercado: m.mercado }); }
        const { pokemons = [], pokemonsFora = [], ...r } = m.estado;
        Object.assign(estado, r);
        for (const p of pokemons) bolsa.set(p.id, p);
        for (const id of pokemonsFora) bolsa.delete(id);
        conta.receber({ t: 'central.estado', estado: { ...estado, pokemons: [...bolsa.values()] } });
      } else conta.receber({ ...m, ...(m.partida ? { partida: { ...m.partida, atores: m.partida.replay.atores.filter((a) => !a.tr) } } : {}), __nosso: true }); // o corte da gravação é feito pela ponte da página
    }));
    return { conta, g };
  });
  const c = structuredClone(PADRAO);
  Object.assign(c, { compraAuto: true, vendaAuto: true, itens: false }, cfg);
  const id = ++n;
  const mercado = new Mercado({ contas: () => cs.map((x) => x.conta), vendas: new Vendas(path.join(pasta, `v${id}.txt`)), config: () => c, arquivo: path.join(pasta, `c${id}.json`), atrasoCompra: () => 5, tempos: { orb: 200, gold: 200, itens: 300, geral: 1000, geralItens: 1000, vendas: 100, folgaEspecie: 0, conferir: 50, reconferir: 200, ...tempos }, protegidos: () => new Set(mundo.protegidos ?? []) });
  return { mundo, mercado, cfg: c, contas: cs.map((x) => x.conta), jogadores: cs.map((x) => x.g) };
}
const pedidos = (m, t) => m.pedidos.filter((p) => p.t === t);

teste('taxas batem com vendas reais da conta', () => {
  for (const [b, l] of [[1305, 1159], [1100, 975], [1191, 1056], [4, 3], [3, 2]]) assert.equal(N.liquido(b, 'orb'), l);
  assert.equal(N.liquido(30e6, 'gold'), 25.5e6);
  for (const alvo of [1, 2, 100, 975, 1159, 6000]) { const b = N.brutoPara(alvo, 'orb'); assert(N.liquido(b, 'orb') >= alvo && N.liquido(b - 1, 'orb') < alvo, `orb ${alvo}`); }
});
teste('preço justo ignora shiny, P5, vendas futuras e espécies diferentes', () => {
  const agora = Date.now();
  const v = (o) => ({ e: 26, l: 100, n: 3.6, p: 1, q: 1.7, s: 0, z: 0, a: 0, r: 0, m: 'gold', v: 28e6, em: agora - 3600e3, ...o });
  const alvo = v({});
  const vendas = [...Array(12)].map(() => v({})).concat(v({ s: 1, v: 9e9 }), v({ p: 5, v: 9e9 }), v({ e: 3, v: 9e9 }), v({ em: agora + 1e6, v: 9e9 }), v({ m: 'orb', v: 3 }));
  const e = N.estimar(alvo, vendas, 'gold', agora);
  assert.equal(e.n, 12); assert.equal(e.justo, 28e6); assert.equal(e.confianca, 'alta');
  assert.equal(N.estimar(alvo, vendas.slice(0, 2), 'gold', agora).confianca, 'baixa');
});
teste('decisão: exige lucro depois da taxa, margem e certeza do preço', () => {
  const est = { justo: 30e6, baixo: 28e6, n: 20, confianca: 'alta' };
  const a = (preco, e = est, cfg = {}) => N.analisar({ oferta: { tipo: 'pokemon', preco, moeda: 'gold' }, est: e, cfg: { margemMin: 25, ...cfg } });
  assert(a(15e6).ok); assert(!a(24e6).ok); assert(!a(19e6).ok); // 19 mi daria menos de 25%
  assert(!a(15e6, { ...est, confianca: 'media' }).ok); assert(a(15e6, { ...est, confianca: 'media' }, { confiancaMin: 'media' }).ok);
  assert(!a(1, { justo: null, baixo: null, n: 0, confianca: 'nenhuma' }).ok);
});
teste('limites: por compra, por dia e reserva', () => {
  const lim = { porCompra: 50, porDia: 100, reserva: 30 };
  assert.equal(N.cabe({ preco: 60, lim, saldo: 1000 }).qtd, 0);
  assert.equal(N.cabe({ preco: 40, lim, gasto: 70, saldo: 1000 }).qtd, 0);
  assert.equal(N.cabe({ preco: 40, lim, saldo: 60 }).qtd, 0);
  assert.equal(N.cabe({ preco: 10, qtd: 99, lim, saldo: 1000 }).qtd, 5);
});
teste('preço de venda nunca abaixo do custo mais taxas', () => {
  for (const moeda of ['gold', 'orb']) for (const custo of [3, 50, 700, 9000, 2e7]) {
    const p = N.precosDeVenda({ custo, moeda, est: { justo: 1 }, diarias: moeda === 'gold' ? 200000 : 0, margemSaida: 5 });
    assert(N.liquido(p.piso, moeda) >= custo * 1.05, `${moeda} ${custo}`);
    let x = p.inicial; for (let i = 0; i < 400; i++) x = N.proximoPreco(x, p.piso); assert(x >= p.piso);
  }
});
teste('item: com muita oferta barata, o preço de saída para no preço dos outros', () => {
  const est = { justo: 80, baixo: 75, n: 50, confianca: 'alta' };
  assert.equal(N.saidaItem(est, [{ preco: 31, qtd: 5000 }, { preco: 90, qtd: 10 }], 4000).baixo, 31);
  assert.equal(N.saidaItem(est, [{ preco: 31, qtd: 20 }, { preco: 78, qtd: 9000 }], 4000).baixo, 75); // poucas unidades na frente saem logo
  assert.equal(N.saidaItem(est, [], 4000).justo, 80);
  const o = { tipo: 'item', preco: 30, moeda: 'gold' };
  assert.equal(N.analisar({ oferta: o, est, cfg: {} }).ok, true); assert.equal(N.analisar({ oferta: o, est: N.saidaItem(est, [{ preco: 31, qtd: 5000 }], 4000), cfg: {} }).ok, false);
});
teste('item: lê "2× Boss Token" e calcula o preço por unidade e o câmbio', () => {
  const v = new Vendas(path.join(pasta, 'itens.txt'));
  assert.equal(v.somar(new Mundo().vendasItens), 40); assert.equal(v.somar(new Mundo().vendasItens), 0);
  const e = N.estimarItem('Boss Token', v.itens, 'gold'); assert.equal(e.justo, 48e6); assert.equal(e.confianca, 'alta');
  assert.equal(N.cambio(v.itens), 8e6);
  v.salvar(); assert.equal(new Vendas(path.join(pasta, 'itens.txt')).total(), 40);
});
teste('histórico: liga compra e venda, separa o que foi caçado e soma por período', () => {
  const { Historico, ladoDe } = require('../src/historico');
  assert.equal(ladoDe({ vendedor: 'Eu', comprador: 'x', bruto: 10, valor: 8 }, 'eu'), 'venda'); assert.equal(ladoDe({ vendedor: 'x', comprador: 'EU', bruto: 10, valor: 10 }, 'eu'), 'compra');
  assert.equal(ladoDe({ lado: 'compra', bruto: 1 }), 'compra'); assert.equal(ladoDe({ bruto: 100, valor: 85 }), 'venda'); assert.equal(ladoDe({ bruto: 100 }), null);
  const arq = path.join(pasta, 'hist.json'); const H = new Historico(arq);
  const meio = new Date(); meio.setHours(12, 0, 0, 0); const agora = meio.getTime(); const D1 = 864e5;
  const l = (id, em, lado, o) => ({ id, em, lado, moeda: 'gold', bruto: 100, valor: lado === 'venda' ? 85 : 100, ...o });
  const linhas = [
    l(1, agora - 3 * D1, 'compra', { descricao: '10× Earth Stone', bruto: 1000 }), l(2, agora - 2 * D1, 'venda', { descricao: '4× Earth Stone', bruto: 600, valor: 510 }), // 510 - 400 = 110
    l(3, agora - 3600e3, 'venda', { descricao: '10× Earth Stone', bruto: 1500, valor: 1275 }), // só 6 foram compradas: 765 - 600 = 165
    l(4, agora - 20 * D1, 'compra', { pokemonId: 77, ficha: { id: 77, nome: 'Raichu', level: 100 }, bruto: 5000 }), l(5, agora - 1800e3, 'venda', { pokemonId: 77, ficha: { id: 77, nome: 'Raichu', level: 100 }, bruto: 8000, valor: 6800 }), // 1800 - 200 de anúncio
    l(6, agora - 1200e3, 'venda', { pokemonId: 88, ficha: { id: 88, nome: 'Pidgey', level: 60 }, bruto: 2000, valor: 1700 }), // capturado
  ];
  assert.equal(H.somar(1, 'eu', linhas), 6); assert.equal(H.somar(1, 'eu', linhas), 0);
  const r = H.resumo({ agora, diarias: new Map([[77, 200]]) }); const [hoje, semana, mes] = r.periodos.map((p) => p.agora.gold);
  assert.equal(Math.round(hoje.lucro), 165 + 1600); assert.equal(hoje.vendido, 1275 + 6800 + 1700); assert.equal(hoje.revendas, 2); assert.equal(Math.round(semana.lucro), 165 + 1600 + 110); assert.equal(semana.comprado, 1000); assert.equal(mes.comprado, 6000);
  assert.equal(r.dias.length, 30); assert.equal(Math.round(r.dias[29].gold.lucro), 1765); assert.equal(Math.round(r.dias[27].gold.lucro), 110); assert.equal(H.resumo({ conta: 2, agora }).total, 0);
  // compra vista na hora e depois no histórico do jogo: conta uma vez
  assert(H.somarCompra(1, { total: 333, moeda: 'gold', descricao: '3× Fire Stone' }, agora)); assert(!H.somarCompra(1, { total: 333, moeda: 'gold', descricao: '3× Fire Stone' }, agora + 500));
  H.somar(1, 'eu', [l(9, agora + 1000, 'compra', { descricao: '3× Fire Stone', bruto: 333 })]); assert.equal(H.linhas.filter((x) => x.bruto === 333).length, 1);
  H.completar(1, { moeda: 'gold', bruto: 444, pid: 5, nome: 'Abra', tipo: 'pokemon' }, agora); assert(!H.somarCompra(1, { total: 444, moeda: 'gold' }, agora + 100));
  H.salvar(); assert.equal(new Historico(arq).linhas.length, H.linhas.length);
});
teste('precificador: reconhece o efeito do nível e chega perto mesmo sem venda igual', () => {
  const P = require('../src/nucleo-preco'); let s = 3; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647; const agora = Date.now(); const vs = [];
  const preco = (x) => 20e6 * (1 + (x.e % 5) * 0.3) * (x.l > 700 ? (x.l / 700) ** 1.8 : 1) * Math.exp((x.n - 3.5) * 0.8);
  for (let i = 0; i < 4000; i++) { const x = { id: i, e: 1 + (i % 40), l: Math.round(50 * Math.exp(rnd() * 4.2)), n: 3.5 + rnd(), p: 1 + (i % 4), q: 1, s: 0, z: 0, a: 0, r: 0, m: 'gold', em: agora - rnd() * 5 * 864e5 }; x.v = preco(x) * Math.exp((rnd() - 0.5) * 0.3); if (i % 25 === 0) x.v *= 30; vs.push(x); }
  const M = P.ajustar(vs, 'gold', agora);
  for (const [e, l, n] of [[3, 100, 3.6], [7, 1500, 4], [12, 2900, 3.8]]) { const x = { e, l, n, p: 1, s: 0, z: 0, a: 0, r: 0 }; const semIguais = vs.filter((v) => v.e === e && Math.abs(Math.log(v.l / l)) > 0.7); const r = P.precificar(M, x, semIguais, agora); const erro = r.justo / preco(x); assert(erro > 0.75 && erro < 1.33, `nível ${l}: ${erro}`); assert(r.baixo <= r.justo && r.justo <= r.alto); }
  assert.equal(P.ajustar(vs.slice(0, 50), 'gold', agora), null);
});
teste('ficha colada: lê a do jogo inteira, sem os traços da tabela, com refino e lendário', () => {
  const { lerFicha } = require('../src/nucleo-texto'); const T = fs.readFileSync(path.join(__dirname, 'ficha-leavanny.txt'), 'utf8');
  const certo = { especie: 542, nivel: 2263, nota: 4.705, potencia: 5, qualidade: 1.275, shiny: false, tmElemental: false, tmAoe: false, refino: 0, confere: true };
  const confere = (f, o = {}) => { for (const [k, v] of Object.entries({ ...certo, ...o })) assert.deepEqual(f[k], v, k); };
  confere(lerFicha(T)); assert.deepEqual(lerFicha(T).ivs, { hp: 15, atk: 21, def: 18, spAtk: 29, spDef: 20, speed: 2 });
  confere(lerFicha(T.replace(/^\| (.*) \|$/gm, (_, x) => x.replace(/ \| /g, '\t')).replace(/^- /gm, ''))); // copiada de uma página
  confere(lerFicha(T.replace(/^- /gm, '• ').replace(/\n/g, '\r\n')));
  // refino de 5 no ataque e 3 no HP, sem estar escrito: sai pela conta do jogo ao contrário
  const st = (b, iv, ref, e, k = 1, l = 2263) => Math.round((b + ref + 2 * iv) * l / 100 * 1.275 ** e * 2 * k).toLocaleString('en-US');
  const R = lerFicha(T.replace('5,986', st(75, 15, 3, 0.95)).replace('7,971', st(103, 21, 5, 0.8))); confere(R, { refino: 8 }); assert.equal(R.refinos.atk, 5);
  confere(lerFicha(T.replace('| 103 |', '| 103 +5 |').replace('7,971', st(103, 21, 5, 0.8))), { refino: 5 });
  confere(lerFicha(T.replace('5,986', st(75, 15, 0, 0.95, 4)).replace('7,971', st(103, 21, 0, 0.8, 4)).replace('6,376', st(80, 18, 0, 0.8, 4)).replace('7,036', st(70, 29, 0, 0.8, 4)).replace('6,596', st(80, 20, 0, 0.8, 4)).replace('5,473', st(92, 2, 0, 0.95, 4)).replace(/- Nota.*\n/, '')), { nota: null });
  const S = lerFicha(T.replace('Shiny: não', 'Shiny: sim').replace('nenhum (sem TM elemental)', 'FIRE').replace('TM AoE: não', 'TM AoE: sim')); assert(S.shiny && S.tmElemental && S.tmAoe); assert.equal(S.confere, false);
  assert.throws(() => lerFicha('oi'), /nome do Pokémon/); assert.throws(() => lerFicha('Espécie: Leavanny (#542)'), /nível/);
});
teste('precificador: o lugar dos IVs pesa, e as vendas com IV ensinam quanto', async () => {
  const P = require('../src/nucleo-preco'); const { arranjo } = require('../src/nucleo-ficha'); const base = { speciesId: 542, level: 2263, quality: 1.275, potencia: 5, shiny: false };
  const a = (l) => arranjo({ ...base, ivs: ivs(l) }); assert(a([20, 29, 15, 2, 18, 21]) > 0.07); assert(a([15, 2, 18, 29, 20, 21]) < -0.07); assert(Math.abs(a([16, 16, 16, 16, 16, 16])) < 1e-9);
  let s = 5; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647; const agora = Date.now(); const fazer = (k, comIv) => { const vs = []; for (let i = 0; i < 3000; i++) { const x = { id: i, e: 1 + (i % 40), l: 100 + (i % 7) * 300, n: 3.5 + rnd(), p: 1 + (i % 5), q: 1, s: 0, z: 0, a: 0, r: 0, m: 'gold', em: agora - rnd() * 4 * 864e5 }; const q = (rnd() - 0.5) * 0.28; if (comIv) x.i = q; x.v = 20e6 * Math.exp(k * q + (rnd() - 0.5) * 0.2); vs.push(x); } return P.ajustar(vs, 'gold', agora); };
  const peso = (m) => { const x = { e: 3, l: 100, n: 3.6, p: 1, s: 0, z: 0, a: 0, r: 0 }; return (P.base(m, { ...x, i: 0.1 }) - P.base(m, { ...x, i: 0 })) / 0.1; };
  assert(Math.abs(peso(fazer(0, false)) - 0.5) < 0.01, 'sem vendas com IV usa o padrão'); assert(peso(fazer(3, true)) > 2.2); assert(Math.abs(peso(fazer(0, true))) < 0.2);
  const m = fazer(3, true); const x = { e: 3, l: 1000, n: 4.7, p: 5, s: 0, z: 0, a: 0, r: 0, i: 0.1 }; const ps = P.passos(m, x, 5e7); assert(Math.abs(ps.slice(1).reduce((t, q) => t * q.vezes, ps[0].valor) / 5e7 - 1) < 1e-9); assert(ps.some((q) => q.k === 'ivs' && q.vezes > 1.2));
  // vendas guardadas antes, sem IV, ganham os IVs quando o jogo manda de novo
  const arq = path.join(pasta, 'iv.txt'); const V = new Vendas(arq); const l = { id: 1, bruto: 5e6, moeda: 'gold', em: agora, pokemonId: 7, ficha: ficha() };
  V.somar([{ ...l, ficha: { ...l.ficha, ivs: undefined } }]); assert(!V.daEspecie(26)[0].iv); assert.equal(V.somar([l]), 0); assert.equal(V.daEspecie(26)[0].iv, '28.10.25.30.26.12'); V.salvar(); assert.equal(new Vendas(arq).daEspecie(26)[0].iv, '28.10.25.30.26.12');
  // pelo motor, com o texto do jogo
  const z = montar({ cfg: { compraAuto: false, vendaAuto: false } }); const r = await z.mercado.precificar({ texto: fs.readFileSync(path.join(__dirname, 'ficha-leavanny.txt'), 'utf8') });
  assert.equal(r.nome, 'Leavanny'); assert.equal(r.alvo.l, 2263); assert.equal(r.alvo.p, 5); assert.equal(r.ivs.ideal.spAtk, 2); assert.equal(r.ivs.ataque, 'fisico'); assert.equal(r.ivs.ganho.spAtk, 0); assert.equal(r.ficha.confere, true);
  await assert.rejects(z.mercado.precificar({ texto: 'nada' }), /nome do Pokémon/);
});
teste('IVs: o mesmo total vale mais com o ataque certo', () => {
  const f = (a) => avaliarIvs({ speciesId: 6, level: 100, quality: 1.6, potencia: 1, ivs: ivs(a) });
  const bom = f([28, 2, 20, 32, 20, 10]); const ruim = f([28, 32, 20, 2, 20, 10]);
  assert.equal(bom.ataque, 'especial'); assert.equal(bom.total, ruim.total); assert(bom.pontosDano > 80 && ruim.pontosDano < 40); assert(bom.pontos > ruim.pontos);
});
teste('motor de PvP acerta as 20 partidas reais', () => {
  const four = M.unidades(D.me, D.me.map((e) => e.casa));
  const five = M.unidades([...D.me, D.tyranitar], [...D.me.map((e) => e.casa), 23]);
  let ok = 0; for (const o of D.opp) ok += (M.chance(o.n === 4 ? four : five, M.unidades(o.time), 120) >= 0.5) === !!o.win;
  assert(ok >= 19, `acertou ${ok}`);
});
teste('ciclo completo: acha, compra, anuncia, vende e conta o lucro', async () => {
  const x = montar();
  x.mercado.iniciar();
  const g = x.jogadores[0];
  await ate(() => x.mercado.dados.posicoes.length, 6000, 'compra');
  const compras = pedidos(x.mundo, 'market.comprar');
  assert.equal(compras.length, 1); assert.equal(compras[0].id, x.mundo.barato.id); assert.equal(compras[0].preco, 12e6); assert.equal(compras[0].moeda, 'gold');
  assert.equal(x.mercado.gastoHoje('gold'), 12e6);
  x.mercado.dados.posicoes[0].tentarEm = 0; // sem esperar os 30 minutos do jogo
  await ate(() => x.mercado.dados.posicoes[0].estado === 'anunciado', 8000, 'anúncio');
  const cr = pedidos(x.mundo, 'market.criar'); assert.equal(cr.length, 1); assert.equal(cr[0].pokemonId, x.mundo.barato.pokemonId); assert(cr[0].preco >= 27e6 && cr[0].preco <= 33e6, String(cr[0].preco));
  x.mundo.vender(g, x.mercado.dados.posicoes[0].anuncioId);
  await ate(() => x.mercado.dados.posicoes[0].estado === 'vendido', 8000, 'venda');
  const p = x.mercado.dados.posicoes[0]; assert.equal(p.recebido, Math.floor(cr[0].preco * 0.85)); assert.equal(p.lucro, p.recebido - 12e6 - 200000); assert(p.lucro > 0);
  assert(!pedidos(x.mundo, 'market.comprar').some((q) => [x.mundo.raro.id, x.mundo.normal.id].includes(q.id)), 'comprou o que não devia');
  x.mercado.parar();
});
teste('desligado não compra nem vende nada sozinho', async () => {
  const x = montar({ cfg: { compraAuto: false, vendaAuto: false } });
  x.mercado.iniciar();
  await ate(() => [...x.mercado.achados.values()].some((a) => a.analise.ok), 6000, 'achado');
  await dorme(400);
  for (const t of ['market.comprar', 'market.criar', 'market.editar', 'market.cancelar', 'market.estender', 'pvp.time.salvar']) assert.equal(pedidos(x.mundo, t).length, 0, t);
  x.mercado.parar();
});
teste('o que outra pessoa comprou sai da lista, e o botão não pede uma oferta que já saiu', async () => {
  const x = montar({ cfg: { compraAuto: false, vendaAuto: false, itens: true } });
  x.mercado.iniciar();
  const tem = (id) => x.mercado.achados.has(id);
  await ate(() => tem(x.mundo.barato.id) && tem(x.mundo.itemBarato.id), 8000, 'achados');
  x.mundo.barato.estado = 'vendido'; x.mundo.itemBarato.estado = 'vendido';
  await ate(() => !tem(x.mundo.barato.id) && !tem(x.mundo.itemBarato.id), 6000, 'sair da lista');
  x.mercado.parar();
  const y = montar({ cfg: { compraAuto: false, vendaAuto: false }, tempos: { conferir: 1e6 } });
  y.mercado.iniciar();
  await ate(() => y.mercado.achados.has(y.mundo.barato.id), 8000, 'achado');
  const a = y.mercado.achados.get(y.mundo.barato.id); y.mundo.barato.estado = 'vendido'; a.vistoEm -= 60e3;
  const r = await y.mercado.comprar(a); assert.match(r.motivo, /outra pessoa/); assert.equal(pedidos(y.mundo, 'market.comprar').length, 0);
  y.mundo.calado = true; y.mercado.achados.set(a.id, a); a.vistoEm = Date.now(); // saiu agora, e o jogo não responde
  const q = await y.mercado.comprar(a); assert.match(q.motivo, /saiu do mercado/); assert.equal(y.mercado.pausas.size, 0); assert.equal(y.mercado.falhas.get(1) ?? 0, 0);
  y.mercado.parar();
});
teste('desligar no meio da espera cancela a compra que estava na fila', async () => {
  const x = montar({ mundo: new Mundo({ seguraMs: 4000 }) });
  x.mercado.iniciar();
  await ate(() => [...x.mercado.achados.values()].some((a) => a.estado === 'na fila'), 6000, 'na fila');
  x.cfg.compraAuto = false;
  await dorme(4300);
  assert.equal(pedidos(x.mundo, 'market.comprar').length, 0);
  x.mercado.parar();
});
teste('as contas se revezam: livre na hora, mais unidades, há mais tempo sem comprar; e não disputa com o Sniper', async () => {
  const x = montar({ quantas: 4 }); await dorme(300);
  const o = (id, extra = {}) => ({ id, tipo: 'item', nome: 'Boss Token', preco: 10, qtd: 1, moeda: 'gold', estado: 'achado', analise: { diarias: 0, lucro: 1e9 }, vistoEm: Date.now(), ...extra });
  const usadas = []; for (let i = 1; i <= 4; i++) { const a = o(i); const e = x.mercado.escolher(a); assert(e.c, e.motivo); a.estado = 'na fila'; a.contaCompra = e.c.id; a.abreEm = Date.now() + 1000; x.mercado.achados.set(i, a); usadas.push(e.c.id); }
  assert.deepEqual([...usadas].sort(), [1, 2, 3, 4], 'quatro ofertas na mesma hora: uma por conta');
  x.mercado.achados.clear(); x.mercado.usouEm.set(usadas[0], Date.now()); assert.notEqual(x.mercado.escolher(o(9)).c.id, usadas[0], 'quem acabou de comprar vai para o fim da vez');
  x.mercado.reservar = async () => false; const a = o(10); const r = await x.mercado.comprar(a); assert.equal(r.ok, false); assert.equal(a.estado, 'com o Sniper'); assert.equal(pedidos(x.mundo, 'market.comprar').length, 0);
});
teste('taxa: item em gemas paga 15% em qualquer valor, Pokémon segue as faixas', () => {
  const N = require('../src/nucleo-mercado');
  assert.equal(N.liquido(1999, 'orb', N.regrasPara('item')), 1699); assert.equal(N.liquido(100, 'orb', N.regrasPara('item')), 85); assert.equal(N.liquido(10000, 'orb', N.regrasPara('pokemon')), 9110); assert.equal(N.liquido(100, 'gold', N.regrasPara('item')), 85);
});
teste('um anúncio recusado três vezes não para a conta', async () => {
  const x = montar({}); await dorme(300); const c = x.contas[0]; const m = x.mercado;
  m.dados.posicoes.push({ uid: 'z', conta: c.id, tipo: 'item', itemId: 777, nome: 'Key Fragment', qtd: 1, custo: 100, moeda: 'gold', plano: 'gold', em: Date.now() - 9e6, diarias: 0, tentativas: 2, estado: 'comprado', tentarEm: 0 });
  c.estado.items = { ...(c.estado.items ?? {}), 777: 1 }; m.pisoItens.set(777, { minGold: 200, minOrb: 0 }); m.anunciar = async () => ({ ok: false, motivo: 'não deu' });
  const p = m.dados.posicoes.at(-1); await m.cuidarDe(c, p); assert.equal(p.tentativas, 3); assert.equal(m.pausas.size, 0); assert(p.tentarEm > Date.now() + 5 * 3600e3);
  m.anuncios.set(c.id, { em: Date.now(), linhas: [{ id: 1, tipo: 'item', itemId: 777, preco: 200 }] }); Object.assign(p, { tentarEm: 0, tentativas: 0 }); await m.cuidarDe(c, p); assert.equal(p.tentativas, 0); assert(/um anúncio por item/.test(p.obs));
});
teste('luta: Z-Move fica mesmo sem o tipo na espécie, TM do inicial vale metade e o Desmoralizado bate 10% menos', () => {
  const { carregar, entrada, unidades } = require('../src/motor-pvp'); const { M } = carregar();
  const f = (x) => entrada({ speciesId: 130, level: 500, quality: 1.5, potencia: 2, shiny: false, ivs: { hp: 20, atk: 20, def: 20, spAtk: 20, spDef: 20, speed: 20 }, refino: null, ...x });
  const dano = (x) => { const l = []; for (let i = 1; i <= 60; i++) { const reg = []; M.lutar(unidades([f({ tmFisico: true, ...x })]), unidades([f({ speciesId: 143, level: 5000, quality: 1.8, potencia: 5 })]), i, reg); for (const e of reg) if (e.dano && e.de === 0 && /^(Z-Move|TM) /.test(e.golpe)) l.push(e.dano); } return l.length ? l.reduce((t, v) => t + v, 0) / l.length : 0; };
  const z = dano({ tmElemental: 'DARK' }); assert(z > 0, 'Gyarados comum com Z-Move DARK ainda solta'); const tm = dano({ tmElemental: 'WATER', zmoveInicial: true }); const cheio = dano({ tmElemental: 'WATER' }); assert(Math.abs(tm / cheio - 0.5) < 0.03, tm / cheio);
  const fraco = dano({ tmElemental: 'WATER', desmoralizado: true }); assert(Math.abs(fraco / cheio - 0.9) < 0.03, fraco / cheio);
});
teste('melhor Z-Move: testa tipo e categoria, dá a ordem de gasto; torneio respeita as proibições', async () => {
  const D = require('./partidas-reais.json'); const { daEntrada } = require('./jogo-falso'); const { TORNEIOS, lendario } = require('../src/pvp-zmove'); const { Simulador } = require('../src/pvp');
  assert(lendario(150) && lendario(1007) && !lendario(149) && !lendario(3248));
  const P = (x) => ({ shiny: false, potencia: 1, speciesId: 6, ...x }); assert.equal(TORNEIOS.showdown.proibe(P()), null); assert.equal(TORNEIOS.showdown.proibe(P({ tmElemental: 'FIRE' })), 'tem Z-Move'); assert.equal(TORNEIOS.showdown.proibe(P({ speciesId: 2003 })), 'Outland'); assert.equal(TORNEIOS.amador.proibe(P({ tmElemental: 'FIRE' })), null); assert.equal(TORNEIOS.amador.proibe(P({ potencia: 5 })), 'P5');
  const pk = D.me.slice(0, 3).map((e, i) => ({ ...daEntrada(e, 50 + i), tmElemental: null, tmFisico: false, zmoveInicial: false })); pk[0].tmElemental = 'GRASS'; pk[0].speciesId = 3;
  const extra = [25, 59, 65, 68, 94, 130].map((s, i) => ({ ...daEntrada(D.me[1], 80 + i), speciesId: s, level: 300, shiny: s === 94, potencia: 2, tmElemental: null, tmAoe: false }));
  const c = { id: 1, estado: { level: 5000, pokemons: [...pk, ...extra] }, conectada: true }; const p = new Pvp({ contas: () => [c], config: () => ({}), arquivo: path.join(pasta, 'pvp-z.json'), rotulo: () => 'x' });
  p.info.set(1, { time: pk.map((x) => x.id), casas: { 50: 1, 51: 2, 52: 9 } }); p.comTime = () => D.opp.slice(0, 5).map((o, i) => ({ nick: o.nick, pontos: 1, venci: true, partidas: 1, vitorias: 1, em: i, time: [], entradas: o.time, casas: [], sig: String(i), copias: 1 }));
  const r = await p.verZmoves(c); assert.equal(r.lista.length, 3); assert.equal(r.lista[0].melhor, null, 'quem já tem o disco só troca a categoria'); assert.equal(r.lista[1].opcoes.length, r.lista[1].tipos.length * 2); assert(r.ordem.length === 2 && r.total >= r.hoje - 0.02);
  const t = await p.timeDeTorneio(c, 'showdown'); assert(t.time.length >= 3 && t.time.every((x) => x.lutaComo <= 150 && x.especie !== 94 && x.especie !== 3)); assert.equal(t.fora.shiny >= 1, true); assert.equal(new Set(t.time.map((x) => x.casa)).size, t.time.length);
});
teste('oferta nova: espera o jogo liberar antes de pedir', async () => {
  const x = montar({ mundo: new Mundo({ seguraMs: 1200 }) });
  x.mercado.iniciar();
  await ate(() => x.mercado.dados.posicoes.length, 6000, 'compra');
  assert(pedidos(x.mundo, 'market.comprar')[0]._em >= x.mundo.barato.compravelEm);
  x.mercado.parar();
});
teste('com 4 contas, só uma tenta a mesma oferta', async () => {
  const x = montar({ quantas: 4 });
  x.mercado.iniciar();
  await ate(() => x.mercado.dados.posicoes.length, 6000, 'compra');
  await dorme(500);
  const c = pedidos(x.mundo, 'market.comprar'); assert.equal(c.length, 1);
  assert.deepEqual([...new Set(pedidos(x.mundo, 'market.listar').map((p) => p.conta))], [1], 'só uma conta consulta');
  x.mercado.parar();
});
teste('respeita os limites: preço acima do máximo por compra não compra', async () => {
  const lim = structuredClone(PADRAO.lim); lim.gold.porCompra = 10e6;
  const x = montar({ cfg: { lim } });
  x.mercado.iniciar();
  await ate(() => [...x.mercado.achados.values()].some((a) => a.estado === 'fora dos limites'), 6000, 'fora dos limites');
  await dorme(300); assert.equal(pedidos(x.mundo, 'market.comprar').length, 0);
  x.mercado.parar();
});
teste('pedido de verificação ao anunciar: a conta para e nada insiste', async () => {
  const x = montar({ mundo: new Mundo({ recusarAnuncio: 'tfa.necessario' }) });
  const avisos = []; x.mercado.on('aviso', (a) => avisos.push(a));
  x.mercado.iniciar();
  await ate(() => x.mercado.dados.posicoes.length, 6000, 'compra');
  x.mercado.dados.posicoes[0].tentarEm = 0;
  await ate(() => x.mercado.pausas.has(1), 8000, 'pausa');
  await dorme(500);
  assert.equal(pedidos(x.mundo, 'market.criar').length, 1); assert(avisos.some((a) => a.tipo === 'erro' && /verifica/.test(a.texto)));
  x.mercado.parar();
});
teste('Pokémon comprado que entrou no time de PvP não é vendido', async () => {
  const x = montar();
  x.mundo.protegidos = [x.mundo.barato.pokemonId];
  x.mercado.iniciar();
  await ate(() => x.mercado.dados.posicoes.length, 6000, 'compra');
  x.mercado.dados.posicoes[0].tentarEm = 0;
  await dorme(700); assert.equal(pedidos(x.mundo, 'market.criar').length, 0);
  x.mercado.parar();
});
teste('leitura que falha não perde a oferta: ela volta para a fila', async () => {
  const x = montar();
  const original = x.mundo.pedido.bind(x.mundo);
  let cortes = 2;
  x.mundo.pedido = (g, m) => (m.t === 'market.historicoGlobal' && m.busca && cortes-- > 0 ? undefined : original(g, m)); // o jogo não responde nas duas primeiras
  x.mercado.iniciar();
  await ate(() => x.mercado.dados.posicoes.length, 12000, 'compra depois das falhas');
  x.mercado.parar();
});
teste('itens: compra o abaixo do preço, limitado ao que vende', async () => {
  const lim = structuredClone(PADRAO.lim); lim.gold.porCompra = 70e6;
  const x = montar({ cfg: { itens: true, pokemon: false, vendaAuto: false, lim } });
  x.mercado.iniciar();
  await ate(() => x.mercado.dados.posicoes.length, 8000, 'compra do item');
  const c = pedidos(x.mundo, 'market.comprar')[0]; assert.equal(c.id, x.mundo.itemBarato.id); assert.equal(c.qtd, 2); assert.equal(x.mercado.gastoHoje('gold'), 60e6);
  x.mercado.parar();
});
teste('pedras: não compra, não oferece, e solta as que já tinha sem parar a conta', async () => {
  for (const x of ['Earth Stone', 'Fire Stone', 'sun stone ']) assert(N.ehPedra(x), x);
  for (const x of ['Shiny Stone Fragment', 'Mega Stone Fragment', 'Boss Token', 'Bicycle Fragment']) assert(!N.ehPedra(x), x);
  const lim = structuredClone(PADRAO.lim); lim.gold.porCompra = 70e6;
  const x = montar({ mundo: new Mundo({ nomeItem: 'Earth Stone' }), cfg: { itens: true, pokemon: false, lim } });
  x.mercado.dados.posicoes.push({ uid: 'a', conta: 1, tipo: 'item', itemId: 70000, nome: 'Earth Stone', qtd: 54, custo: 1e6, moeda: 'gold', em: Date.now(), diarias: 0, tentativas: 2, estado: 'comprado', tentarEm: Date.now() + 1e7 });
  x.mercado.iniciar();
  await ate(() => x.mercado.dados.posicoes[0].estado === 'fora do controle', 6000, 'soltar a pedra');
  await ate(() => x.mercado.pisoItens.size, 6000, 'ler os itens'); await dorme(900);
  assert.equal(pedidos(x.mundo, 'market.comprar').length, 0); assert.equal(pedidos(x.mundo, 'market.criar').length, 0); assert.equal(x.mercado.pausas.size, 0);
  assert(![...x.mercado.achados.values()].some((a) => a.nome === 'Earth Stone'));
  x.mercado.parar();
  const y = montar({ mundo: new Mundo({ nomeItem: 'Earth Stone' }), cfg: { itens: true, pokemon: false, vendaAuto: false, pedras: true, lim } }); // ligada de propósito, volta a comprar
  y.mercado.iniciar(); await ate(() => y.mercado.dados.posicoes.length, 8000, 'compra com a opção ligada'); y.mercado.parar();
});
teste('coins para gemas: só escolhe gemas com lucro maior e preço bem conhecido', () => {
  const o = { tipo: 'pokemon', preco: 12e6, moeda: 'gold' }; const est = { baixo: 30, justo: 32, confianca: 'alta', n: 40 };
  const g = N.analisarGemas({ oferta: o, est, cambio: 7e6, cfg: { margemMin: 25, diasAnuncio: 2 } });
  assert(g.ok); assert.equal(g.receberGemas, N.liquido(30, 'orb')); assert.equal(g.lucro, g.receberGemas * 7e6 - 12e6 - 200000);
  assert(!N.analisarGemas({ oferta: o, est: { ...est, confianca: 'baixa' }, cambio: 7e6 }).ok); assert(!N.analisarGemas({ oferta: o, est: { ...est, baixo: 1.8 }, cambio: 7e7 }).ok);
  assert.equal(N.analisarGemas({ oferta: { ...o, moeda: 'orb' }, est, cambio: 7e6 }), null); assert.equal(N.analisarGemas({ oferta: o, est, cambio: null }), null);
  const coins = { ok: true, receber: 100 }; assert.equal(N.melhorSaida(coins, { ok: true, receber: 105 }), coins); assert.equal(N.melhorSaida(coins, { ok: true, receber: 120 }).receber, 120); assert.equal(N.melhorSaida(coins, { ok: false, receber: 900 }), coins); assert.equal(N.melhorSaida({ ok: false, receber: 100 }, { ok: true, receber: 90 }).receber, 90);
});
teste('coins para gemas, ciclo completo: compra em coins, anuncia e vende em gemas, lucro em gemas', async () => {
  const x = montar({ mundo: new Mundo({ gemas: 30 }) });
  x.mercado.iniciar();
  await ate(() => x.mercado.dados.posicoes.length, 6000, 'compra');
  const p = x.mercado.dados.posicoes[0]; assert.equal(p.moeda, 'gold');
  await ate(() => x.mercado.cambio(), 4000, 'câmbio'); p.tentarEm = 0;
  await ate(() => p.estado === 'anunciado', 8000, 'anúncio');
  const cr = pedidos(x.mundo, 'market.criar')[0]; assert.equal(cr.moeda, 'orb'); assert(cr.preco >= 29 && cr.preco <= 33, String(cr.preco)); assert.equal(p.moedaVenda, 'orb');
  assert(N.liquido(p.piso, 'orb') * p.cambio >= p.custo, 'o piso em gemas cobre o que pagou');
  x.mundo.vender(x.jogadores[0], p.anuncioId);
  await ate(() => p.estado === 'vendido', 8000, 'venda');
  assert.equal(p.recebido, N.liquido(cr.preco, 'orb')); assert(Math.abs(p.lucro - (p.recebido - (p.custo + 200000) / p.cambio)) < 1e-6); assert(p.lucro > 0);
  assert.equal(x.mercado.resumo().lucro.total.orb, p.lucro); assert.equal(x.mercado.resumo().lucro.total.gold, 0); assert.equal(x.mercado.cruzadas().length, 1);
  x.mercado.parar();
  // desligado: fica em coins, como antes
  const y = montar({ mundo: new Mundo({ gemas: 30 }), cfg: { venderGemas: false } });
  y.mercado.iniciar(); await ate(() => y.mercado.dados.posicoes.length, 6000, 'compra 2'); y.mercado.dados.posicoes[0].tentarEm = 0;
  await ate(() => y.mercado.dados.posicoes[0].estado === 'anunciado', 8000, 'anúncio 2'); assert.equal(pedidos(y.mundo, 'market.criar')[0].moeda, 'gold'); y.mercado.parar();
});
teste('histórico: o que foi comprado em coins e vendido em gemas entra no lucro em gemas', () => {
  const { Historico } = require('../src/historico'); const H = new Historico(path.join(pasta, 'cruz.json')); const agora = Date.now();
  const l = (id, em, lado, o) => ({ id, em, lado, ...o });
  H.somar(1, 'eu', [
    l(1, agora - 9000, 'compra', { moeda: 'gold', bruto: 14e6, pokemonId: 5, ficha: { id: 5, nome: 'Abra', level: 9 } }), l(2, agora - 8000, 'venda', { moeda: 'orb', bruto: 10, valor: 8, pokemonId: 5, ficha: { id: 5, nome: 'Abra', level: 9 } }),
    l(3, agora - 7000, 'compra', { moeda: 'gold', bruto: 21e6, descricao: '3× Boss Token' }), l(4, agora - 6000, 'venda', { moeda: 'orb', bruto: 9, valor: 7, descricao: '3× Boss Token' }), l(5, agora - 5000, 'venda', { moeda: 'gold', bruto: 9e6, valor: 7e6, descricao: '1× Boss Token' }),
  ]);
  const r = H.casar(new Map(), [{ tipo: 'item', conta: 1, nome: 'Boss Token', qtd: 3, recebido: 7, vendidoEm: agora - 5500, custo: 21e6, cambio: 7e6 }], 7e6);
  assert.equal(r[1].lucro, 6); assert.equal(r[1].custoCoins, 14e6); assert.equal(r[3].lucro, 4); assert.equal(r[4].lucro, undefined, 'as 3 já saíram do estoque');
});
// simulador de mentira: quanto mais perto das casas `alvo`, mais vence
const simFalso = (alvo, forca = 0.06) => ({ chamadas: 0, preparar(base) { this.base = base; }, fechar() {}, async avaliar(cands, n, ini, placar) { this.chamadas += cands.length * n; return cands.map((c) => { const casas = typeof c[0] === 'number' ? c : c.map((u) => u.casa); const p = 0.4 + forca * casas.filter((k, i) => k === alvo[i]).length; const pl = Array.from({ length: n }, (_, i) => (((i * 0.6180339) + (ini % 97) / 97) % 1 < p ? 1 : 0)); return { s: pl.reduce((a, b) => a + b, 0), pl: placar ? pl : null }; }); } });
const comPvp = async (opc = {}) => {
  const x = montar({ cfg: { analise: false, compraAuto: false, vendaAuto: false } }); const c = x.contas[0]; const g = x.jogadores[0];
  const cfg = { ajusteAuto: true, ganhoMin: 2, cada: { modo: 'min', n: 15 }, ...opc.cfg };
  const p = new Pvp({ contas: () => x.contas, config: () => cfg, arquivo: path.join(pasta, `pvp${++n}.json`), simulador: simFalso(opc.alvo ?? [5, 6, 7, 8]), tempos: { folga: 20, conferirAuto: 400 } });
  c.on('partida', (m) => p.viuPartida(1, m)); await ate(() => c.estado, 2000, 'estado'); p.anuncios.set(1, await x.mercado.lerAnuncios(c)); await p.coletar(c);
  return { x, c, g, p, cfg, arquivo: p.arquivo };
};
teste('PvP na fila: sai, muda a posição, volta e religa a fila automática', async () => {
  const { x, c, g, p } = await comPvp(); x.mundo.ligarFila(g, true); await ate(() => c.filaPvp?.na && c.estado.pvpAutoFila, 2000, 'fila');
  const ids = g.pokemons.map((y) => y.id); const alvo = Object.fromEntries(ids.map((id, i) => [id, [5, 6, 7, 8][i]]));
  const r = await p.aplicar(c, alvo); assert.equal(r.ok, true, r.motivo); assert.equal(r.voltou, true); for (const id of ids) assert.equal(g.casas[id], alvo[id]);
  assert.equal(g.fila.na, true); await ate(() => g.auto, 1000, 'fila automática religada'); assert(!p.de(1).voltar);
  const ordem = x.mundo.pedidos.map((q) => q.t).filter((t) => /fila\.|salvar|autofila/.test(t)); assert.deepEqual(ordem, ['pvp.fila.sair', 'pvp.time.salvar', 'pvp.fila.entrar', 'central.autofila']);
});
teste('PvP: fora da fila muda a posição e continua fora; espera entre partidas é respeitada', async () => {
  const { x, c, g, p } = await comPvp(); const ids = g.pokemons.map((y) => y.id); const alvo = (l) => Object.fromEntries(ids.map((id, i) => [id, l[i]]));
  assert.equal((await p.aplicar(c, alvo([5, 6, 7, 8]))).ok, true); assert.equal(pedidos(x.mundo, 'pvp.fila.entrar').length, 0); assert.equal(g.fila.na, false);
  x.mundo.ligarFila(g); g.livreEm = Date.now() + 900; const t = Date.now(); const r = await p.aplicar(c, alvo([1, 2, 3, 4])); assert(r.ok && r.voltou); assert(Date.now() - t >= 850); assert(pedidos(x.mundo, 'pvp.fila.entrar').length <= 2); assert.equal(pedidos(x.mundo, 'central.autofila').length, 0);
});
teste('PvP: se não consegue sair da fila não mexe; se cai no meio, volta para a fila depois', async () => {
  const { x, c, g, p, arquivo } = await comPvp(); const ids = g.pokemons.map((y) => y.id); const antes = { ...g.casas }; const alvo = Object.fromEntries(ids.map((id, i) => [id, [5, 6, 7, 8][i]]));
  x.mundo.ligarFila(g); await ate(() => c.filaPvp?.na, 2000, 'fila'); x.mundo.filaPresa = true;
  const r = await p.aplicar(c, alvo); assert.equal(r.ok, false); assert.deepEqual(g.casas, antes); assert.equal(g.fila.na, true); x.mundo.filaPresa = false;
  // cai logo depois de sair
  const velho = x.mundo.pedido; x.mundo.pedido = function (j, m) { velho.call(this, j, m); if (m.t === 'pvp.fila.sair') setImmediate(() => c.receber({ t: 'central.conexao', aberta: false })); };
  const q = await p.aplicar(c, alvo); assert.equal(q.ok, false); assert.equal(q.voltou, false); assert(JSON.parse(fs.readFileSync(arquivo, 'utf8'))[1].voltar, 'anotado no arquivo'); x.mundo.pedido = velho;
  c.receber({ t: 'central.conexao', aberta: true }); x.mundo.saldo(g); await ate(() => c.estado, 1000, 'estado'); await p.insistirNaFila(c); assert.equal(g.fila.na, true); assert(!p.de(1).voltar);
  p.de(1).voltar = { em: Date.now() - 16 * 60e3 }; const av = []; p.on('aviso', (a) => av.push(a.texto)); await p.insistirNaFila(c); assert(/Entre de novo/.test(av[0])); assert(!p.de(1).voltar);
});
teste('PvP: a posição de verdade do adversário sai da gravação da partida', async () => {
  const { casasDaFita } = require('../src/pvp'); const t = [{ nome: 'Raichu', speciesId: 26, level: 50 }, { nome: 'Raichu', speciesId: 26, level: 90 }, { nome: 'Jynx', speciesId: 124, level: 10 }];
  assert.deepEqual(casasDaFita(t, [{ n: 'raichu', nv: 60, cs: 3 }, { n: 'Raichu', nv: 80, cs: 4 }, { n: 'Fofa', nv: 9, cs: 12 }]), [3, 4, 12], 'nível maior com maior; o do apelido é o que sobra');
  assert.equal(casasDaFita(t, [{ n: 'Raichu', cs: 3 }]), null); assert.equal(casasDaFita(t, [{ n: 'Raichu', nv: 1, cs: 3 }, { n: 'Raichu', nv: 2, cs: 3 }, { n: 'Jynx', nv: 1, cs: 40 }]), null);
  const { x, c, g, p } = await comPvp(); x.mundo.partida(g, 15, { venci: false }); await ate(() => p.de(1).ultimo, 2000, 'partida'); assert.equal(p.de(1).ultimo.vitorias, 0); assert.equal(c.filaPvp.na, false);
  await p.coletar(c); const q = p.partidas(1)[0]; assert(q.casas, 'casas guardadas'); assert.equal(q.casas.length, q.time.length); assert(!Object.keys(p.de(1).fitas).length);
  x.mundo.partida(g, 15, { venci: true }); await dorme(30); assert.deepEqual([p.de(1).ultimo.partidas, p.de(1).ultimo.vitorias], [2, 1]); await p.coletar(c);
  const gr = p.grupos(1).find((y) => y.nick === q.nick); assert.equal(gr.partidas, 2); assert.equal(gr.casas.length, 1); assert(p.comTime(1).find((y) => y.nick === q.nick).copias >= 2, 'quem repete pesa mais');
});
teste('PvP: confere no ritmo escolhido, só com partida nova, e muda sozinho quando compensa', async () => {
  const { x, c, g, p, cfg } = await comPvp(); x.mundo.ligarFila(g, true); await ate(() => c.filaPvp?.na, 2000, 'fila'); const av = []; p.on('aviso', (a) => av.push(a.texto));
  assert(p.vencido(c)); await p.ajustarSozinho(c);
  const ids = g.pokemons.map((y) => y.id); assert.deepEqual(ids.map((id) => g.casas[id]), [5, 6, 7, 8], 'achou a melhor'); assert.equal(g.fila.na, true); assert(/De volta na fila/.test(av[0])); assert(p.de(1).diario[0].mudou && p.de(1).diario[0].voltou);
  assert(!p.vencido(c), 'acabou de conferir'); p.de(1).verificado.em -= 16 * 60e3; assert(!p.vencido(c), 'sem partida nova não confere');
  x.mundo.partida(g, 14); await dorme(30); assert(p.vencido(c)); cfg.cada = { modo: 'partidas', n: 2 }; assert(!p.vencido(c)); x.mundo.partida(g, 14); await dorme(30); assert(p.vencido(c));
  const saves = pedidos(x.mundo, 'pvp.time.salvar').length; const saidas = pedidos(x.mundo, 'pvp.fila.sair').length; await p.ajustarSozinho(c); assert.equal(pedidos(x.mundo, 'pvp.time.salvar').length, saves); assert.equal(pedidos(x.mundo, 'pvp.fila.sair').length, saidas, 'já é a melhor: nem sai da fila'); assert.equal(p.de(1).diario[0].mudou, false);
  const s = p.resumo().contas[0]; assert(s.desde.em > 0); assert.equal(s.rivais[0].partidas, 2); assert(s.rivais[0].chance > 0); cfg.ajusteAuto = false;
});
teste('PvP: quem mais enfrenta ganha posição própria, com o efeito contra os outros', async () => {
  const { x, c, g, p } = await comPvp({ alvo: [20, 21, 22, 19] }); for (let i = 0; i < 3; i++) { x.mundo.partida(g, 13, { venci: i === 0 }); await dorme(20); } await p.coletar(c);
  await p.estudarRivais(c); const r = p.resumo().contas[0].rivais[0]; assert.equal(r.partidas, 3); assert.equal(r.vitorias, 1); assert(r.melhor.chance > r.chance); assert(r.geral.com > r.geral.hoje); assert(r.real); assert(Number.isInteger(r.time[0].casa));
  const n = p.simulador.chamadas; await p.estudarRivais(c); assert.equal(p.simulador.chamadas, n, 'guardado: não refaz à toa'); assert.equal(p.de(1).boas.length, 1);
  const rep = p.repartir(1); assert.equal(rep.separado, false, 'poucos times: usa todos nos dois lados');
});
teste('PvP: lê o time, avisa do Pokémon anunciado, aplica posição e confere', async () => {
  const x = montar({ cfg: { analise: false, compraAuto: false, vendaAuto: false } });
  const c = x.contas[0];
  const p = new Pvp({ contas: () => x.contas, config: () => ({ ajusteAuto: false, ganhoMin: 4 }), arquivo: path.join(pasta, 'pvp.json') });
  await ate(() => c.estado, 2000, 'estado');
  p.anuncios.set(1, await x.mercado.lerAnuncios(c));
  await p.coletar(c);
  assert.equal(p.partidas(1).length, 12); assert.equal(p.timesAdversarios(1).length, 12);
  const t = p.time(c); assert.equal(t.filter((y) => y.luta).length, 4); assert.equal(t.find((y) => !y.luta).anuncio.preco, 175);
  const alvo = Object.fromEntries(t.filter((y) => y.luta).map((y, i) => [y.id, [23, 9, 2, 17][i]])); // 23 é a casa do que está anunciado: ele cede
  assert.equal((await p.aplicar(c, alvo)).ok, true);
  const s = pedidos(x.mundo, 'pvp.time.salvar')[0]; assert.equal(s.pokemonIds.length, 5); assert.equal(new Set(Object.values(s.casas)).size, 5);
  p.simulador.fechar();
});
teste('conta: conexão que cai derruba os pedidos e não trava a fila', async () => {
  const c = new Conta(1, () => {}, { folgaMs: 0, prazoMs: 100 });
  await assert.rejects(c.meus(), (e) => e.codigo === 'sem-conexao');
  c.receber({ t: 'central.conexao', aberta: true });
  await assert.rejects(c.meus(), (e) => e.codigo === 'sem-resposta');
  const p = c.meus(); c.receber({ t: 'central.conexao', aberta: false }); await assert.rejects(p, (e) => e.codigo === 'sem-conexao');
});
const An = require('../src/nucleo-analise');
teste('nível: recupera de propósito um efeito conhecido, com ruído e preços malucos no meio', () => {
  let x = 7; const rnd = () => { x = (x * 16807) % 2147483647; return x / 2147483647; };
  const v = []; const agora = Date.now();
  for (let e = 1; e <= 12; e++) for (let i = 0; i < 40; i++) {
    const l = Math.round(60 * Math.pow(2, rnd() * 5)); const p5 = rnd() < 0.15; const n = 3.5 + rnd() * 0.8;
    let preco = 1e7 * e * Math.pow(l / 100, Math.log2(1.6)) * (p5 ? 3 : 1) * Math.exp((n - 3.5) * 10 * 0.05) * Math.exp((rnd() - 0.5) * 0.5);
    if (rnd() < 0.03) preco *= 60; // transferência disfarçada de venda
    v.push({ e, l, n, p: p5 ? 5 : 2, s: 0, z: 0, a: 0, r: 0, m: 'gold', v: preco, em: agora - i * 6e5 });
  }
  const r = An.pesos(v, 'gold'); assert(Math.abs(r.fatores.nivel.vezes - 1.6) < 0.08, JSON.stringify(r.fatores)); assert(Math.abs(r.fatores.p5.vezes - 3) < 0.4); assert(r.fatores.nivel.firme);
  const plano = An.pesos(v.map((y) => ({ ...y, v: 1e7 * Math.exp((rnd() - 0.5) * 0.4) })), 'gold'); assert(!plano.fatores.nivel.firme || Math.abs(plano.fatores.nivel.vezes - 1) < 0.05, 'inventou efeito');
  assert.equal(An.pesos(v.slice(0, 20), 'gold'), null, 'pouca venda: não opina');
  const mp = new Map(); for (const y of v) mp.set(y.e, [...(mp.get(y.e) ?? []), y]);
  const g = An.faixasGerais(mp, 'gold'); assert(g[3].vezes > g[1].vezes && g[1].vezes > 1);
});
teste('monitor: itens com preço, movimento e variação; vendas guardadas curtas voltam iguais', async () => {
  const x = montar({ cfg: { compraAuto: false, vendaAuto: false, itens: true } });
  x.mercado.iniciar();
  await ate(() => { x.mercado.cacheAnalise = null; const m = x.mercado.monitor(); return m.itens.length && m.itens[0].gold.justo && m.especies.gold.length; }, 8000, 'monitor');
  const m = x.mercado.monitor(); assert.equal(m.itens[0].nome, 'Boss Token'); assert.equal(m.itens[0].gold.piso, 30e6); assert(m.itens[0].gold.relacao < -0.3); assert.equal(m.especies.gold[0].nome, 'Raichu'); assert(m.vendasDia.gold >= 60);
  const n = await x.mercado.nivelDe(26); assert(n.gold.faixas[0].n >= 60);
  x.mercado.parar(); x.mercado.vendas.sujo = true; x.mercado.vendas.salvar();
  const de = new Vendas(x.mercado.vendas.arquivo); assert.equal(de.total(), x.mercado.vendas.total()); assert.deepEqual(de.daEspecie(26).find((y) => y.id === 5003), JSON.parse(JSON.stringify(x.mercado.vendas.daEspecie(26).find((y) => y.id === 5003))));
});
teste('reforços: testa ofertas no time e só sugere as que melhoram de verdade', async () => {
  const x = montar({ cfg: { analise: false, compraAuto: false, vendaAuto: false } });
  const c = x.contas[0]; const p = new Pvp({ contas: () => x.contas, config: () => ({}), arquivo: path.join(pasta, 'pvp2.json') });
  await ate(() => c.estado, 2000, 'estado'); p.anuncios.set(1, await x.mercado.lerAnuncios(c)); await p.coletar(c);
  const { daEntrada } = require('./jogo-falso');
  const forte = { id: 1, ficha: daEntrada({ ...D.tyranitar, nivel: 3000, potencia: 5 }, 77) }; const fraco = { id: 2, ficha: daEntrada({ ...D.tyranitar, nivel: 160, potencia: 1 }, 78) };
  const { entrada } = require('../src/motor-pvp'); const cand = (o) => ({ id: o.id, versoes: [entrada(o.ficha)] });
  const r = await p.reforcos(c, [cand(forte), cand(fraco)]); assert.equal(r.testadas, 2); assert.equal(r.melhores[0].oferta, 1); const f2 = r.melhores.find((y) => y.oferta === 2); assert(!f2 || f2.media < r.melhores[0].media); assert(r.melhores[0].media > 0.2);
  p.simulador.fechar();
});
teste('configuração: completa o que falta e guarda o que você mudou', () => {
  const f = path.join(pasta, 'cfg.json');
  fs.writeFileSync(f, JSON.stringify({ mercado: { margemMin: 40 } }));
  const g = abrir(f, { mercado: PADRAO }); assert.equal(g.get().mercado.margemMin, 40); assert.equal(g.get().mercado.compraAuto, false);
  fs.writeFileSync(f, '{estragado'); assert.equal(abrir(f, { mercado: PADRAO }).get().mercado.margemMin, 25);
});
teste('XP: curva do jogo, nível alcançado no prazo e ritmo medido na conta', () => {
  const X = require('../src/nucleo-xp');
  assert.equal(X.xpTotal(1), 0); assert.equal(X.xpTotal(8), 4200); assert.equal(X.xpTotal(100), Math.round((50 / 3) * (1e6 - 6e4 + 1700 - 12)));
  const ate = X.nivelEm(20, 10, X.xpTotal(300) / 10); assert(ate >= 300 && ate <= 301, ate); assert.equal(X.nivelEm(20, 10, null), 20); assert.equal(X.horasAte(10, 20, 0), null);
  let t = 0; const r = new X.Ritmo(() => t);
  for (let i = 0; i <= 20; i++) { t = i * 60e3; r.ver(1, [{ id: 7, level: 100, xp: X.xpTotal(100) + i * 100 }, { id: 8, level: 100, xp: i * 25 }, { id: 9, level: 50 }]); }
  const l = r.de(1); assert.deepEqual(l.map((x) => [x.id, Math.round(x.porHora)]), [[7, 6000], [8, 1500]], 'lê o XP total e o XP dentro do nível; parado não conta');
});
teste('evolução: vai até a forma final, com ramos e sem Mega', () => {
  const { finais, projetar, nota10 } = require('../src/pvp-forca'); const { nomeDe, entrada } = require('../src/motor-pvp'); const { daEntrada } = require('./jogo-falso');
  assert.deepEqual(finais(4).map(nomeDe), ['Charizard']); assert(finais(133).length >= 5, 'Eevee tem vários ramos'); assert.deepEqual(finais(6).map(nomeDe), ['Charizard']);
  const e = entrada(daEntrada({ ...D.tyranitar, especie: 4, nivel: 20 }, 1)); const [v] = projetar(e, 900); assert.equal(v.especie, 6); assert.equal(v.nivel, 900); assert.deepEqual(v.ivs, e.ivs); assert.equal(v.potencia, e.potencia);
  assert.equal(nota10(0), 1); assert.equal(nota10(1), 10); assert.equal(nota10(0.5), 5.5);
});
teste('força: nota de 1 a 10, melhorias e melhor time da conta; usar o time grava no jogo', async () => {
  const x = montar({ cfg: { analise: false, compraAuto: false, vendaAuto: false } }); const { daEntrada } = require('./jogo-falso');
  const c = x.contas[0]; const p = new Pvp({ contas: () => x.contas, config: () => ({}), arquivo: path.join(pasta, 'pvpf.json') });
  await ate(() => c.estado, 2000, 'estado');
  const craque = daEntrada({ ...D.tyranitar, nivel: 1005, potencia: 5, shiny: true }, 4321); const alto = daEntrada({ ...D.tyranitar, nivel: 3500, potencia: 5 }, 4322); // o treinador do jogo de teste é nível 1000: o de 3500 não pode ser usado
  x.jogadores[0].pokemons = [...x.jogadores[0].pokemons, craque, alto]; x.mundo.saldo(x.jogadores[0], { pokemons: [craque, alto] });
  await ate(() => c.estado.pokemons.some((y) => y.id === 4321), 2000, 'craque'); p.anuncios.set(1, await x.mercado.lerAnuncios(c)); await p.coletar(c);
  const f = await p.medirForca(c, { porHora: 1e6 });
  assert(f.nota >= 1 && f.nota <= 10); assert.equal(f.pokemons.length, 5); assert(f.pokemons.every((y) => y.nota >= 1 && y.nota <= 10)); assert.equal(f.pokemons.find((y) => y.id === 4321).noTime, false); assert(!f.pokemons.some((y) => y.id === 4322));
  assert(f.pokemons.find((y) => y.id === 4321).nota >= Math.max(...f.pokemons.filter((y) => y.noTime).map((y) => y.nota)), 'o craque tem a maior nota');
  assert(f.melhorTime?.time?.some((y) => y.id === 4321 && y.novo), JSON.stringify(f.melhorTime)); assert(f.melhorTime.depois > f.melhorTime.antes); assert.equal(new Set(f.melhorTime.time.map((y) => y.casa)).size, f.melhorTime.time.length);
  for (const m of f.melhorias) assert(m.media > m.margem);
  const r = await p.aplicar(c, Object.fromEntries(f.melhorTime.time.map((y) => [y.id, y.casa])), f.melhorTime.time.map((y) => y.id)); assert(r.ok, JSON.stringify(r)); assert(x.jogadores[0].time.includes(4321));
  assert.equal(p.forcaDe(c).velha, true, 'o time mudou: a nota antiga fica marcada');
  const ruim = await p.aplicar(c, { 1: 2 }, [1]); assert.equal(ruim.ok, false, 'não grava Pokémon que não está na conta');
  p.simulador.fechar();
});
teste('comparar: duelo, notas e troca no time apontam o mais forte', async () => {
  const x = montar({ cfg: { analise: false, compraAuto: false, vendaAuto: false } }); const { daEntrada } = require('./jogo-falso');
  const c = x.contas[0]; const p = new Pvp({ contas: () => x.contas, config: () => ({}), arquivo: path.join(pasta, 'pvpc.json') });
  await ate(() => c.estado, 2000, 'estado'); p.anuncios.set(1, await x.mercado.lerAnuncios(c)); await p.coletar(c);
  const a = daEntrada({ ...D.tyranitar, nivel: 3000, potencia: 5 }, 1); const b = daEntrada({ ...D.tyranitar, nivel: 300, potencia: 1 }, 2);
  const r = await p.compararPvp(c, a, b); assert(r.duelo > 0.95); assert(r.notas[0] > r.notas[1]); assert(r.noTime[0].chance > r.noTime[1].chance);
  const s = await p.compararPvp(c, b, a); assert(Math.abs(s.duelo + r.duelo - 1) < 0.02, 'inverter os dois inverte o duelo');
  p.simulador.fechar();
});
teste('ficha colada: entende o tipo do Z-Move em português e inglês', () => {
  const { lerFicha } = require('../src/nucleo-texto'); const base = fs.readFileSync(path.join(__dirname, 'ficha-leavanny.txt'), 'utf8');
  assert.equal(lerFicha(base).zTipo, null);
  assert.equal(lerFicha(base.replace(/- Z-Move: .*/, '- Z-Move: Savage Spin-Out (BUG)')).zTipo, 'BUG'); assert.equal(lerFicha(base.replace(/- Z-Move: .*/, '- Z-Move: tipo Planta')).zTipo, 'GRASS');
});
teste('relógio: vale a medida com menos atraso, não a última', () => {
  const c = new Conta(1, () => {}); const s = (d) => c.receber({ t: 'central.estado', estado: { pokemons: [], desvio: d } });
  s(900); s(120); s(1500); assert.equal(c.desvio, 120);
});
teste('compra de oferta presa: confere antes e pede logo que abre, dentro da janela do sorteio', async () => {
  const mundo = new Mundo({ seguraMs: 4500 }); mundo.janelaMs = 400;
  const x = montar({ mundo, tempos: { antes: 500 } });
  x.mercado.iniciar(); await ate(() => x.mercado.dados.posicoes.length, 8000, 'compra');
  x.mercado.parar(); assert(mundo.atrasos[0] >= 0 && mundo.atrasos[0] < 300, `pediu ${mundo.atrasos[0]} ms depois de abrir`); assert.equal(x.mercado.disputas().ganhas, 1); assert(x.mercado.disputas().depois < 300);
});
teste('compra perdida no sorteio: conta quantos disputaram e devolve o gasto', async () => {
  const mundo = new Mundo({ seguraMs: 300 }); mundo.janelaMs = -1;
  const x = montar({ mundo }); x.mercado.iniciar(); await ate(() => x.mercado.dados.disputas?.length, 8000, 'disputa'); await new Promise((r) => setTimeout(r, 50));
  x.mercado.parar(); const d = x.mercado.disputas(); assert.equal(d.ganhas, 0); assert.equal(d.jogadores, 7); assert.equal(x.mercado.gastoHoje('gold'), 0); assert(x.mercado.registro.some((r) => /7 pediram a mesma oferta/.test(r.texto)));
});
teste('olhada rápida: as contas se revezam e nenhuma passa do ritmo', async () => {
  const x = montar({ quantas: 4, cfg: { compraAuto: false, vendaAuto: false }, tempos: { orb: 60e3, gold: 60e3, radar: 20, radarConta: 400 } });
  x.mercado.iniciar(); await ate(() => x.mercado.ultimo.gold && x.mercado.ultimo.orb, 3000, 'primeira leitura'); await new Promise((r) => setTimeout(r, 300)); const de = Date.now(); await new Promise((r) => setTimeout(r, 1700)); x.mercado.parar();
  const l = x.mundo.pedidos.filter((p) => p.t === 'market.listar' && p.ordem === 'recentes' && p._em >= de); assert.equal(new Set(l.map((p) => p.conta)).size, 4); assert(l.length >= 10, l.length);
  for (const n of [1, 2, 3, 4]) { const m = l.filter((p) => p.conta === n).map((p) => p._em); for (let i = 1; i < m.length; i++) assert(m[i] - m[i - 1] >= 380, `conta ${n}: ${m[i] - m[i - 1]} ms`); }
});
teste('comprou, anuncia logo; se o jogo segurar, tenta de novo sem contar como falha', async () => {
  const mundo = new Mundo();
  const x = montar({ mundo, tempos: { anunciar: 300, esperaJogo: 700 } });
  mundo.recusarAnuncio = 'market.espera';
  x.mercado.iniciar();
  await ate(() => x.mercado.dados.posicoes.length, 6000, 'compra'); const p = x.mercado.dados.posicoes[0];
  await ate(() => pedidos(mundo, 'market.criar').length >= 1, 5000, 'primeira tentativa'); assert(Date.now() - p.em < 4000, 'demorou para anunciar');
  await ate(() => /ainda não deixou/.test(p.obs ?? ''), 5000, 'recusa'); assert.equal(p.tentativas, 0); assert.equal(p.estado, 'comprado');
  mundo.recusarAnuncio = null; x.mercado.anuncios.get(p.conta).em = 0;
  await ate(() => { x.mercado.anuncios.get(p.conta).em = 0; return p.estado === 'anunciado'; }, 9000, 'anúncio'); x.mercado.parar();
});
teste('comprado para o time fica guardado: não vai à venda até você mandar', async () => {
  const x = montar({ cfg: { compraAuto: false }, tempos: { anunciar: 100 } });
  x.mercado.iniciar();
  await ate(() => x.mercado.acharOferta(x.mundo.barato.id), 6000, 'oferta'); const a = x.mercado.acharOferta(x.mundo.barato.id); a.uso = 'time';
  const r = await x.mercado.comprar(a); assert.equal(r.ok, true, r.motivo); const p = x.mercado.dados.posicoes[0]; assert.equal(p.guardar, true);
  await dorme(1500); assert.equal(pedidos(x.mundo, 'market.criar').length, 0); assert.equal(p.estado, 'comprado');
  assert.equal(x.mercado.guardar(p.uid, false).ok, true); await ate(() => { const l = x.mercado.anuncios.get(p.conta); if (l) l.em = 0; return p.estado === 'anunciado'; }, 9000, 'anúncio'); x.mercado.parar();
});
teste('conta que o Sniper está usando: a Central olha pelas outras', async () => {
  const x = montar({ quantas: 3, cfg: { compraAuto: false, vendaAuto: false } });
  await ate(() => x.mercado.ligadas().length === 3, 4000, 'contas'); assert.equal(x.mercado.olheiro(), x.contas[0]);
  x.contas[0].receber({ t: 'central.outro' }); assert.equal(x.mercado.olheiro(), x.contas[1]);
  for (const c of x.contas) c.receber({ t: 'central.outro' }); assert(x.mercado.olheiro(), 'com todas ocupadas, continua olhando'); x.mercado.parar();
});
teste('carta: a nota sobe com qualidade, potência, shiny e IVs no lugar, e fica entre 0 e 100', async () => {
  const { Cartas, partes, somar } = require('../src/cartas');
  const sim = { preparar() {}, avaliar: async (l, k) => l.map(() => ({ s: k / 2 })), fechar() {} };
  const cs = new Cartas({ simulador: sim, arquivo: path.join(pasta, 'notas.json') });
  const f = (x = {}) => ({ speciesId: 6, level: 500, quality: 1.3, potencia: 2, shiny: false, ivs: { hp: 20, atk: 10, def: 20, spAtk: 28, spDef: 20, speed: 14 }, ...x });
  const [base, q, p5, sh, ruim, desconhecido] = await cs.notas([f(), f({ quality: 1.8 }), f({ potencia: 5 }), f({ shiny: true }), f({ ivs: { hp: 20, atk: 28, def: 20, spAtk: 10, spDef: 20, speed: 14 } }), f({ speciesId: 999999 })]);
  assert(q > base && p5 > base && sh > base && ruim < base, [base, q, p5, sh, ruim].join()); assert.equal(desconhecido, null);
  const topo = M.entrada(f({ quality: 1.8, potencia: 5, shiny: true, ivs: { hp: 32, atk: 32, def: 32, spAtk: 32, spDef: 32, speed: 32 } })); assert(somar(partes(topo, 1)) >= 99); assert(somar(partes(M.entrada(f({ quality: 0.8, potencia: 1, ivs: { hp: 1, atk: 1, def: 1, spAtk: 1, spDef: 1, speed: 1 } })), 0)) <= 15);
  const [c] = await cs.fazer([{ id: 7, entrada: M.entrada(f({ speciesId: 4 })) }]); assert.equal(c.id, 7); assert.equal(c.vira.nome, 'Charizard'); assert.equal(Math.round(Object.values(c.partes).reduce((a, b) => a + b, 0)), c.nota); assert.deepEqual(c.tipos, ['FIRE']);
  const [g] = await cs.fazer([{ id: 1, entrada: M.entrada(f({ speciesId: 76 })) }]); assert.equal(g.passiva, 'Rocky Helmet'); assert.equal(typeof g.passivaVale, 'number');
});
teste('adversário: acha quem entra e o tipo ideal, e espera a vez em vez de falhar', async () => {
  const { bateEm, especiesComuns } = require('../src/pvp-rival'); const e = (id) => ({ especie: id });
  assert.deepEqual(bateEm('WATER', [e(6), e(76), e(3)]), ['Charizard', 'Golem']); assert.deepEqual(bateEm('GROUND', [e(6)]), []); assert(especiesComuns().includes(248) && !especiesComuns().includes(150) && !especiesComuns().includes(4));
  const p = Object.create(Pvp.prototype); p.ocupado = { conta: 1 }; let livre = false; setTimeout(() => { p.ocupado = null; livre = true; }, 500); await p.quandoDer(); assert(livre); assert.equal(p.esperando, 0);
});
teste('procurar jogador: aceita nick ou link, lê o perfil, estima pelo tracker e acerta a casa já vista', async () => {
  const J = require('../src/pvp-jogador'); const { TRACKER, daEntrada } = require('./jogo-falso'); const D = require('./partidas-reais.json');
  assert.equal(J.nickDe('https://pokeidle.io/tracker/j/Treinador%202?x=1'), 'Treinador 2'); assert.equal(J.nickDe(' @Treinador1 '), 'Treinador1'); assert.equal(J.nickDe(''), null); assert.equal(J.nickDe('a<b'), null);
  const x = montar({}); const p = x.pvp ?? new Pvp({ contas: () => [], simulador: null, arquivo: path.join(pasta, 'pvp-j.json') });
  p.simulador ??= { avaliar: async () => [] };
  const time = D.opp[5].time.map((e, i) => ({ ...daEntrada(e, 700 + i), refino: null }));
  const falha = (codigo) => Object.assign(new Error('não'), { codigo });
  const c = { perfil: async (n) => { if (n === 'fora') throw falha('sem-conexao'); if (n === 'nada') throw falha('jogo'); return { nick: 'NovaTo', nivel: 3100, casas: null, time: n === 'escondido' ? [] : time }; }, tracker: async (n) => (n === 'escondido' ? { nick: 'Escondido', partidas: [{ em: '2026-12-26', venci: true, pontos: 5120 }], partida: TRACKER.partida(n) } : { partidas: [], partida: null }) };
  assert.deepEqual(await p.acharJogador(c, 'novato'), { nick: 'NovaTo', fonte: 'perfil' });
  const g = p.grupoDe(1, 'NOVATO'); assert.equal(g.entradas.length, time.length); assert.deepEqual(g.entradas.map((e) => e.nivel), time.map((f) => f.level)); assert.equal(g.procurado.fonte, 'perfil');
  const k = p.casasDoGrupo(g); assert.equal(k.real, false); assert.equal(new Set(k.casas).size, time.length); assert(k.casas.every((v) => v >= 0 && v < 30));
  await assert.rejects(p.acharJogador(c, 'nada'), /Não achei "nada"/); await assert.rejects(p.acharJogador(c, 'fora'), /não está conectada/);
  const visto = [{ casas: [[2, 9, 10, 17, 23]], time: time.map((f) => ({ id: f.id + 5000, speciesId: f.speciesId, shiny: f.shiny })) }];
  assert.deepEqual(J.casasDe([...time].reverse(), visto), [2, 9, 10, 17, 23].slice(0, time.length).reverse()); assert.equal(J.casasDe([{ speciesId: 1 }, ...time.slice(1)], visto), null);
  const est = J.timeDoTracker(TRACKER.partida('x')); assert.equal(est.length, 4); assert.equal(est[2].tmElemental, 'WATER'); assert(Math.abs(est[0].level - 2934) / 2934 < 0.01, est[0].level); assert.equal(est[1].shiny, true); assert(Math.abs(est[1].level - 1011) / 1011 < 0.01);
});
teste('diferença de nível: diz o peso, quanto falta e quem upar primeiro', async () => {
  const p = Object.create(Pvp.prototype); const e = (especie, nivel) => ({ especie, nivel, qualidade: 1.5, potencia: 2, shiny: false, ivs: [25, 25, 25, 25, 25, 25], refino: [0, 0, 0, 0, 0, 0], zmove: null, aoe: false });
  // aqui a chance cresce com o nível somado do time: 1000 empata com o adversário de 2000? não: 50% em 1500
  p.simulador = { avaliar: async (l, N) => l.map((t) => { const m = t.reduce((s, u) => s + (u.level ?? u.nivel), 0) / t.length; return { s: N * Math.min(1, Math.max(0, 0.5 + (m - 420) / 400)) }; }) };
  const luta = [6, 9, 3, 248, 76].map((s, i) => ({ id: i + 1, ficha: { nome: `P${s}` }, entrada: e(s, 1000) })); const casas = [0, 1, 2, 6, 7];
  p.horasDeCasa = () => ({ casa: 30, hunt: null });
  const r = await p.estudarNiveis({ estado: { level: 1100 } }, luta, casas, luta.map((x) => ({ ...x.entrada, nivel: 2000 })), 0.35);
  assert.equal(r.meu, 1000); assert.equal(r.dele, 2000); assert(r.delePvp / r.meuPvp < 1.4 && r.delePvp / r.meuPvp > 1.3); assert(r.igual > 0.5); assert(r.vira === null || r.vira > 1);
  assert(r.upar.every((u) => u.para <= 1105), 'respeita o nível do treinador');
});
teste('preço de compra: vale o menor dos dois métodos', () => {
  const x = montar({}); const f = require('./jogo-falso').ficha?.() ?? { speciesId: 26, level: 100, quality: 1.75, potencia: 1, shiny: false, nota: 3.6, ivs: { hp: 28, atk: 10, def: 25, spAtk: 30, spDef: 26, speed: 12 } };
  x.mercado.modelos = () => ({ gold: {}, orb: {} }); x.mercado.vendas.somar(x.mundo.vendasGerais);
  x.mercado.preco = () => ({ justo: 9e6, logo: 8e6, confianca: 'media' }); const a = x.mercado.precoDeCompra(f, 'gold', Date.now()); assert.equal(a.justo, 9e6);
  x.mercado.preco = () => ({ justo: 9e9, logo: 8e9, confianca: 'alta' }); const b = x.mercado.precoDeCompra(f, 'gold', Date.now()); assert(b.justo < 4e7);
});
void ficha;

(async () => {
  let falhas = 0;
  for (const [nome, fn] of testes.filter(([n]) => !process.env.SO || n.includes(process.env.SO))) {
    try { await fn(); console.log('ok   ', nome); } catch (err) { falhas++; console.log('FALHA', nome, '\n     ', err.stack.split('\n').slice(0, 4).join('\n      ')); }
  }
  clearInterval(vivo);
  console.log(`${testes.length - falhas} de ${testes.length} passaram`);
  process.exit(falhas ? 1 : 0);
})();
