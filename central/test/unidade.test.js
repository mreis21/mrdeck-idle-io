// node test/unidade.test.js — contas, leitores e simulador, sem abrir janela nenhuma. SO="texto" roda só os que têm esse texto no nome.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const N = require('../src/nucleo-mercado');
const An = require('../src/nucleo-analise');
const M = require('../src/motor-pvp');
const J = require('../src/nota-jogo');
const { avaliarIvs } = require('../src/nucleo-ficha');
const { Vendas } = require('../src/vendas');
const { Historico } = require('../src/historico');
const { Precos } = require('../src/precos');
const { Contas, doTexto, separar, identidade } = require('../src/contas');
const { lerPlanilha, parecePlanilha } = require('../src/importar');
const { Pvp, banca } = require('../src/pvp');
const { abrir } = require('../src/guarda');
const { plano, subir, passos } = require('../src/planos');
const Rotina = require('../src/rotina');
const { textoDaFicha, planilha, dataCsv } = require('./ajuda');
const D = require('./partidas-reais.json');

const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'mrdeck-'));
const arq = (n) => path.join(pasta, n);
const testes = [];
const teste = (nome, fn) => testes.push([nome, fn]);
const ivs = (l) => Object.fromEntries(M.STATS.map((k, i) => [k, l[i]]));
const F = (speciesId, level, o = {}) => { const f = { speciesId, level, quality: 1.5, potencia: 3, shiny: false, ivs: ivs([28, 25, 22, 27, 21, 19]), refino: {}, ...o }; f.nota ??= J.notaDe(f); return f; };
const LEAVANNY = fs.readFileSync(path.join(__dirname, 'ficha-leavanny.txt'), 'utf8');
let n = 0;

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
teste('IVs: o mesmo total vale mais com o ataque certo', () => {
  const f = (a) => avaliarIvs({ speciesId: 6, level: 100, quality: 1.6, potencia: 1, ivs: ivs(a) });
  const bom = f([28, 2, 20, 32, 20, 10]); const ruim = f([28, 32, 20, 2, 20, 10]);
  assert.equal(bom.ataque, 'especial'); assert.equal(bom.total, ruim.total); assert(bom.pontosDano > 80 && ruim.pontosDano < 40); assert(bom.pontos > ruim.pontos);
});
teste('taxa: item em gemas paga 15% em qualquer valor, Pokémon segue as faixas', () => {
  const N = require('../src/nucleo-mercado');
  assert.equal(N.liquido(1999, 'orb', N.regrasPara('item')), 1699); assert.equal(N.liquido(100, 'orb', N.regrasPara('item')), 85); assert.equal(N.liquido(10000, 'orb', N.regrasPara('pokemon')), 9110); assert.equal(N.liquido(100, 'gold', N.regrasPara('item')), 85);
});
teste('luta: Z-Move fica mesmo sem o tipo na espécie, TM do inicial vale metade e o Desmoralizado bate 10% menos', () => {
  const { carregar, entrada, unidades } = require('../src/motor-pvp'); const { M } = carregar();
  const f = (x) => entrada({ speciesId: 130, level: 500, quality: 1.5, potencia: 2, shiny: false, ivs: { hp: 20, atk: 20, def: 20, spAtk: 20, spDef: 20, speed: 20 }, refino: null, ...x });
  const dano = (x) => { const l = []; for (let i = 1; i <= 60; i++) { const reg = []; M.lutar(unidades([f({ tmFisico: true, ...x })]), unidades([f({ speciesId: 143, level: 5000, quality: 1.8, potencia: 5 })]), i, reg); for (const e of reg) if (e.dano && e.de === 0 && /^(Z-Move|TM) /.test(e.golpe)) l.push(e.dano); } return l.length ? l.reduce((t, v) => t + v, 0) / l.length : 0; };
  const z = dano({ tmElemental: 'DARK' }); assert(z > 0, 'Gyarados comum com Z-Move DARK ainda solta'); const tm = dano({ tmElemental: 'WATER', zmoveInicial: true }); const cheio = dano({ tmElemental: 'WATER' }); assert(Math.abs(tm / cheio - 0.5) < 0.03, tm / cheio);
  const fraco = dano({ tmElemental: 'WATER', desmoralizado: true }); assert(Math.abs(fraco / cheio - 0.9) < 0.03, fraco / cheio);
});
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

teste('precificador: o lugar dos IVs pesa, e as vendas com IV ensinam quanto', () => {
  const P = require('../src/nucleo-preco'); const { arranjo } = require('../src/nucleo-ficha'); const base = { speciesId: 542, level: 2263, quality: 1.275, potencia: 5, shiny: false };
  const a = (l) => arranjo({ ...base, ivs: ivs(l) }); assert(a([20, 29, 15, 2, 18, 21]) > 0.07); assert(a([15, 2, 18, 29, 20, 21]) < -0.07); assert(Math.abs(a([16, 16, 16, 16, 16, 16])) < 1e-9);
  let s = 5; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647; const agora = Date.now();
  const fazer = (k, o = {}) => { const vs = []; for (let i = 0; i < 3000; i++) { const x = { e: 1 + (i % 40), l: 100 + (i % 7) * 300, n: 3.5 + rnd(), p: 1 + (i % 5), s: 0, z: o.z ? i % 3 === 0 ? 1 : 0 : 0, a: 0, r: 0, m: 'gold', em: agora - rnd() * 4 * 864e5 }; const q = (rnd() - 0.5) * 0.28; if (o.iv) x.i = q; x.v = 20e6 * Math.exp(k * q + (rnd() - 0.5) * 0.1) * (x.z ? o.z : 1); vs.push(x); } return P.ajustar(vs, 'gold', agora); };
  const x = { e: 3, l: 100, n: 3.6, p: 1, s: 0, z: 0, a: 0, r: 0 }; const peso = (m, o) => P.base(m, { ...x, ...o }) - P.base(m, x);
  assert(Math.abs(peso(fazer(0), { i: 0.1 }) / 0.1 - 0.5) < 0.01, 'sem vendas com IV usa o padrão'); assert(peso(fazer(3, { iv: 1 }), { i: 0.1 }) / 0.1 > 2.2);
  // a planilha não diz quem tinha TM: vale o que já foi medido; quando as vendas dizem, valem elas
  assert(Math.abs(Math.exp(peso(fazer(0), { a: 1 })) - Math.exp(0.6)) < 0.05); assert(Math.abs(Math.exp(peso(fazer(0, { z: 2 }), { z: 1 })) - 2) < 0.15);
});
teste('fichas reais: 20 times lidos do jeito que o jogo copia voltam iguais', () => {
  for (const o of D.opp) for (const e of o.time) {
    const f = { speciesId: e.especie, level: e.nivel, quality: e.qualidade, potencia: e.potencia, shiny: e.shiny, ivs: ivs(e.ivs), refino: ivs(e.refino), tmElemental: e.zmove, tmFisico: !!e.fisico, tmAoe: !!e.aoe, nota: 4 };
    const { ficha, completa } = doTexto(textoDaFicha(f));
    assert(completa); assert.deepEqual([ficha.speciesId, ficha.level, ficha.potencia, ficha.shiny, ficha.ivs, ficha.tmElemental, ficha.tmFisico, ficha.tmAoe], [f.speciesId, f.level, f.potencia, f.shiny, f.ivs, e.zmove ?? null, !!e.zmove && f.tmFisico, f.tmAoe]); assert(Math.abs(ficha.quality - f.quality) < 0.001);
    for (const k of M.STATS) assert.equal(ficha.refino[k] || 0, f.refino[k] || 0);
  }
});
teste('ficha: a forma regional vale pelo nome, e o TM do inicial é reconhecido', () => {
  assert.equal(doTexto(LEAVANNY.replace('Leavanny (#542)', 'Alolan Raichu (#26)')).ficha.speciesId, 4026);
  const z = doTexto(textoDaFicha(F(6, 900, { tmElemental: 'FIRE', zmoveInicial: true, tmFisico: true }))).ficha; assert(z.zmoveInicial && z.tmFisico); assert.equal(z.tmElemental, 'FIRE');
  const en = '# Leavanny — PokeIdle sheet\n\n- Species: Leavanny (#542) — BUG / GRASS\n- Shiny: yes\n- Level: 2,263\n- Potency: P5 (+100% on every stat)\n- Quality: 1.275 (better than 72% of births)\n- Calculator Score: 4.705 of 10 (Good)\n\n| Stat | Species base | Refine | IV (1–32) | Current stat (level 2,263) |\n|---|---|---|---|---|\n| HP | 75 | +3 | 15 | 5,986 |\n| ATK | 103 | 0 | 21 | 7,971 |\n| DEF | 80 | 0 | 18 | 6,376 |\n| SP.ATK | 70 | 0 | 29 | 7,036 |\n| SP.DEF | 80 | 0 | 20 | 6,596 |\n| SPD | 92 | 0 | 2 | 5,473 |\n\n- Z-Move: Z-Move BUG (the BUG elemental TM) — it is the Starter TM (the 300,000-kill one)\n- Category: Physical — damage uses this pokemon\'s ATK\n- AoE TM: yes — in hunts';
  const e = doTexto(en).ficha; assert(e.shiny && e.tmAoe && e.tmFisico && e.zmoveInicial); assert.deepEqual([e.level, e.potencia, e.nota, e.refino.hp, e.ivs.spAtk], [2263, 5, 4.705, 3, 29]);
  const es = en.replace('PokeIdle sheet', 'ficha de PokeIdle').replace('Species:', 'Especie:').replace('Shiny: yes', 'Shiny: sí').replace('Level:', 'Nivel:').replace('Potency:', 'Potencia:').replace('Quality:', 'Calidad:').replace('Calculator Score:', 'Nota de la Calculadora:').replace('Starter TM', 'TM del Inicial').replace('Category: Physical', 'Categoría: Físico').replace('AoE TM: yes', 'TM AoE: sí').replace('| Refine |', '| Refinado |');
  assert.deepEqual(doTexto(es).ficha, e); assert.equal(separar([LEAVANNY, en, es].join('\n\n')).length, 3);
});
teste('planilha do jogo: português, inglês, aberta no Excel, leilão de banidos e diamantes', () => {
  const agora = Math.floor(Date.now() / 60e3) * 60e3; const eu = [{ id: 1, nick: 'Treinador1' }, { id: 2, nick: 'Treinador2' }];
  const l = [{ em: agora, tipo: 'Pokemon', item: 'Mr. Mime Nv 1220', moeda: 'gold', total: 17000000, nivel: 1220, nota: 3.661, iv: 120, potencia: 1, qualidade: 1.5, vendedor: 'Treinador1' }, { em: agora, tipo: 'Item', item: 'Boss Token', qtd: 2, moeda: 'orb', total: 24, comprador: 'Treinador2' }, { em: agora, tipo: 'Pokemon', item: 'Charizard Nv 900 · Leilão Banidos', moeda: 'orb', total: 5, nivel: 900, nota: 5, iv: 100, potencia: 1, qualidade: 1 }, { em: agora, tipo: 'Diamante', item: 'Diamantes', qtd: 5, moeda: 'orb', total: 10 }];
  const t = planilha(l); assert(parecePlanilha(t) && !parecePlanilha(LEAVANNY)); const r = lerPlanilha(t, eu);
  assert.deepEqual(r.vendas.map((v) => [v.e ?? v.nome, v.m, v.v, v.l ?? v.q, v.n]), [[122, 'gold', 17e6, 1220, 3.661], ['Boss Token', 'orb', 24, 2, undefined]]); assert.equal(r.vendas[0].em, agora); assert.equal(r.leilao, 1); assert.deepEqual(r.minhas.map((x) => [x.conta, x.lado, x.valor]), [[1, 'venda', 14450000], [2, 'compra', 24]]);
  const en = `Date,Type,Item,Quantity,Currency,Total amount,Unit amount,Seller,Buyer,Level,Shiny,Score,Total IV,Power tier,Quality\n${dataCsv(agora)},Pokemon,"Mr. Mime Lv 1220",1,Coins,17000000,17000000,Treinador1,x,1220,,3.661,120,1,1.5\n${dataCsv(agora)},Pokemon,Gyarados,1,Gems,40,40,a,b,900,yes,5.1,120,5,1.5\n`;
  const e = lerPlanilha(en, eu); assert.equal(e.vendas[0].e, 122); assert.equal(e.vendas[0].n, 3.661); assert.deepEqual([e.vendas[1].s, e.vendas[1].p, e.vendas[1].m], [1, 5, 'orb']);
  const x = lerPlanilha(t.replace(';17000000;17000000;', ';17.000.000;17.000.000,00;'), eu); assert.equal(x.vendas[0].v, 17e6); const d = new Date(agora); assert.equal(lerPlanilha(t.replaceAll(dataCsv(agora), `${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()} ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`), eu).vendas[0].em, agora);
  assert.throws(() => lerPlanilha('dex,especie,tipo1\n1,Bulbasaur,GRASS'), /Pokedex/); assert.throws(() => lerPlanilha('Data;Tipo;Jogador;Gemas;USDT;Rede;Status\n2026-12-27 10:00;Saque;a;1;1;x;ok'), /depósitos/); assert.throws(() => lerPlanilha('oi;tudo\n1;2'), /Exportar planilha/);
});
teste('planilhas que se repetem: cada venda conta uma vez, e duas iguais no mesmo minuto contam duas', () => {
  const agora = Math.floor(Date.now() / 60e3) * 60e3; const v = { em: agora - 60e3, tipo: 'Item', item: 'Boss Token', qtd: 1, moeda: 'gold', total: 5e6 }; const p = { em: agora - 120e3, tipo: 'Pokemon', item: 'Gyarados Nv 100', moeda: 'gold', total: 2e7, nivel: 100, nota: 3.7, iv: 100, potencia: 1, qualidade: 1.2 };
  const V = new Vendas(arq('v1.txt')); const ler = (l) => lerPlanilha(planilha(l)).vendas;
  assert.equal(V.somarPlanilha(ler([v, v, p])), 3); assert.equal(V.somarPlanilha(ler([v, v, p])), 0); assert.equal(V.somarPlanilha(ler([{ ...v, em: agora }, v, v, v, p])), 2); assert.equal(V.total(), 5);
  V.salvar(); const W = new Vendas(arq('v1.txt')); assert.equal(W.total(), 5); assert.equal(W.somarPlanilha(ler([v, v, v, p])), 0, 'mesmo depois de fechar e abrir'); assert.equal(W.periodo().pokemon, 1); assert.equal(W.periodo().itens, 4);
});
teste('lucro: liga a compra à venda pela planilha, mesmo com o Pokémon upado no meio, e não repete', () => {
  const H = new Historico(arq('h1.json')); const meio = new Date(); meio.setHours(12, 0, 0, 0); const agora = meio.getTime(); const eu = [{ id: 1, nick: 'eu' }];
  const g = { tipo: 'Pokemon', moeda: 'gold', nota: 4.1, iv: 133, potencia: 2, qualidade: 1.444 }; const l = [
    { ...g, item: 'Gyarados Nv 100', nivel: 100, em: agora - 7200e3, total: 20e6, comprador: 'EU' }, { ...g, item: 'Gyarados Nv 340', nivel: 340, em: agora - 60e3, total: 40e6, vendedor: 'eu' },
    { ...g, iv: 90, item: 'Gyarados Nv 340', nivel: 340, em: agora - 50e3, total: 30e6, vendedor: 'eu' }, // outro, capturado
    { tipo: 'Item', item: 'Boss Token', qtd: 10, moeda: 'orb', em: agora - 5000e3, total: 80, comprador: 'eu' }, { tipo: 'Item', item: 'Boss Token', qtd: 4, moeda: 'orb', em: agora - 100e3, total: 40, vendedor: 'eu' }];
  const ler = () => lerPlanilha(planilha(l), eu).minhas; assert.equal(H.somarPlanilha(ler()), 5); assert.equal(H.somarPlanilha(ler()), 0);
  const r = H.resumo({ agora: agora + 1000 }); assert.equal(r.periodos[0].agora.gold.lucro, 34e6 - 20e6); assert.equal(r.periodos[0].agora.gold.revendas, 1); assert.equal(r.periodos[0].agora.gold.vendido, 34e6 + 25.5e6); assert.equal(r.periodos[0].agora.orb.lucro, 34 - 32);
  // comprado em coins e vendido em gemas: lucro em gemas pelo câmbio
  H.anotar({ conta: 1, lado: 'compra', nome: 'Raichu', moeda: 'gold', bruto: 16e6, em: agora - 9000e3 }); H.anotar({ conta: 1, lado: 'venda', nome: 'Raichu', moeda: 'orb', bruto: 10, em: agora - 10e3 }); assert.equal(H.resumo({ agora: agora + 1000, cambio: 8e6 }).linhas.find((x) => x.nome === 'Raichu' && x.lado === 'venda').lucro, 8 - 2);
  assert.throws(() => H.anotar({ conta: 1, lado: 'venda', nome: '', moeda: 'orb', bruto: 1 }), /comprado ou vendido/); H.salvar(); assert.equal(new Historico(arq('h1.json')).linhas.length, 7);
  // o que o MRdeck antigo viu na hora não entra de novo pela planilha
  fs.writeFileSync(arq('h2.json'), JSON.stringify({ linhas: [{ id: '1:v:1', conta: 1, em: agora - 7200e3 + 45e3, lado: 'compra', tipo: 'pokemon', nome: 'Gyarados Nv 100', qtd: 1, moeda: 'gold', bruto: 20e6, valor: 20e6, pid: null, nivel: null, visto: 1 }] })); const K = new Historico(arq('h2.json')); assert.equal(K.somarPlanilha(ler()), 4); assert.equal(K.resumo({ agora: agora + 1000 }).periodos[0].agora.gold.lucro, 14e6);
});
teste('contas: a ficha entra, atualiza, muda de conta e sai; quatro no máximo; time de cinco com nível 150', () => {
  const C = new Contas(arq('c1.json'), ['A', 'B']); const [a, b] = C.d.contas.map((c) => c.id); const T = textoDaFicha;
  const f = F(130, 900); assert.deepEqual(C.colar(a, T(f)).novos, ['Gyarados']); assert.deepEqual(C.colar(a, T({ ...f, level: 950 })).mudados, ['Gyarados']); assert.equal(C.achar(a).pokemons.length, 1); assert.equal(C.achar(a).pokemons[0].level, 950);
  const magi = F(129, 90); C.colar(a, T(magi)); C.colar(a, T({ ...magi, speciesId: 130, level: 120 })); assert.equal(C.achar(a).pokemons.length, 1 + 0, 'mesmo nascimento é o mesmo Pokémon'); assert.equal(identidade(f), identidade({ ...f, level: 1, speciesId: 6 }));
  const g = F(6, 800, { ivs: ivs([1, 2, 3, 4, 5, 6]) }); C.colar(a, T(g)); C.colar(b, T(g)); assert.equal(C.achar(a).pokemons.length, 1); assert.equal(C.achar(b).pokemons.length, 1);
  C.colar(a, [7, 8, 9, 10, 11].map((x) => T(F(94, 200 + x, { ivs: ivs([x, 2, 3, 4, 5, 6]) }))).join('\n')); assert.equal(C.achar(a).pokemons.length, 6);
  const livre = (c) => [...Array(30).keys()].find((k) => !Object.values(c.casas).includes(k)); const ids = C.achar(a).pokemons.filter((p) => p.level >= 150).map((p) => p.id); assert.equal(ids.length, 5); for (const id of ids) C.porNoTime(a, id, livre); assert.equal(C.achar(a).time.length, 5);
  assert.throws(() => C.porNoTime(a, C.achar(a).pokemons[0].id, livre), /150|cinco/); C.mover(a, ids[0], C.achar(a).casas[ids[1]]); assert.equal(new Set(Object.values(C.achar(a).casas)).size, 5, 'troca de lugar'); C.tirar(a, ids[2]); assert.equal(C.achar(a).time.length, 4);
  C.criar('C'); C.criar('D'); assert.throws(() => C.criar('E'), /4 contas/); assert.throws(() => C.colar(a, 'oi'), /nome do Pokémon/); assert.throws(() => C.colar(a, T(f).replace(/^\| .*\|$/gm, '')), /pela metade/);
});
teste('caminho de cada um: níveis e pedras de hoje, nota 3,5 e o que é fraco demais', () => {
  assert.deepEqual(passos(4).map((x) => [x.nome, x.nivel, x.pedra]), [['Charmeleon', 40, 'Fire Stone']]); assert.deepEqual(passos(148).map((x) => [x.id, x.nivel]), [[149, 100]]); assert.equal(passos(133).length, 8); assert.equal(passos(479).length, 5); assert.deepEqual(passos(554).map((x) => x.id), [555, 8555]); assert(passos(5).every((x) => x.id < 3000), 'Mega não é evolução');
  const p = (id, l, o) => plano(F(id, l, o)); assert.equal(p(5, 90, { quality: 1.7, potencia: 4 }).estado, 'evoluir'); const c = p(4, 20, { quality: 1.8, potencia: 4 }); assert.equal(c.estado, 'upar'); assert.equal(c.alvo, 40); assert.equal(c.vira.nome, 'Charizard'); assert.equal(p(16, 12, { quality: 0.85, potencia: 1, ivs: ivs([3, 3, 3, 3, 3, 3]) }).estado, 'fraco');
  assert.equal(p(130, 700, { quality: 1.8, potencia: 4 }).estado, 'pronto'); assert.equal(p(130, 30, { quality: 1.8, potencia: 4 }).alvo, 50); assert.equal(p(130, 60, { shiny: true, quality: 0.8, potencia: 1 }).apto, true, 'shiny só precisa do nível');
  const s = subir(F(4, 20, { quality: 1.8, potencia: 4 }), (x) => ({ gold: { justo: x.level * 1e5 }, orb: { justo: null }, melhor: 'gold' }), 1e6); assert(s.linhas.every((l, i) => l.nivel > 20 && (!i || l.horas > s.linhas[i - 1].horas))); assert.equal(s.linhas.find((l) => l.nivel === 100).nome, 'Charizard');
});
teste('rotina: cada marca vale até a hora em que o jogo renova', () => {
  const t = (s) => Date.parse(s); // horário de Brasília, UTC-3
  assert.equal(Rotina.inicio('dia', t('2026-12-27T02:59:00Z')), t('2026-12-26T03:00:00Z')); assert.equal(Rotina.inicio('dia', t('2026-12-27T03:00:00Z')), t('2026-12-27T03:00:00Z')); assert.equal(Rotina.inicio('virada', t('2026-12-27T20:59:00Z')), t('2026-12-26T21:00:00Z')); assert.equal(Rotina.inicio('virada', t('2026-12-27T21:00:00Z')), t('2026-12-27T21:00:00Z')); assert.equal(Rotina.inicio('semana', t('2026-12-30T12:00:00Z')), t('2026-12-27T03:00:00Z')); assert.equal(Rotina.fim('semana', t('2026-12-30T12:00:00Z')), t('2027-01-03T03:00:00Z'));
  const agora = t('2026-12-27T21:30:00Z'); const r = Rotina.resumo({ feitos: { '1:torre': t('2026-12-27T20:00:00Z'), '1:passe': t('2026-12-27T20:00:00Z') }, minhas: [] }, [{ id: 1 }], agora); assert.equal(r.find((x) => x.id === 'torre').feito[1], false); assert.equal(r.find((x) => x.id === 'passe').feito[1], true);
});
// um mercado de mentira com preço conhecido e um em cada seis Tyranitar vendido bem abaixo
const mercado = () => {
  let s = 11; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647; const agora = Date.now(); const V = new Vendas(arq(`m${++n}.txt`)); const l = [];
  for (let i = 0; i < 3000; i++) { const e = [130, 6, 248, 149, 94][i % 5]; const nivel = Math.round(60 * 30 ** rnd()); const nota = 3.5 + rnd(); const baixo = e === 248 && i % 6 === 0; l.push({ em: agora - i * 100e3, tipo: 'Pokemon', item: M.nomeDe(e), moeda: 'gold', total: Math.round(30e6 * (nivel / 60) ** 0.3 * 1.3 ** (nota - 3.5) * (0.95 + rnd() * 0.1) * (baixo ? 0.55 : 1)), nivel, nota, iv: 100, potencia: 2, qualidade: 1.3 }); }
  for (let i = 0; i < 400; i++) { l.push({ em: agora - i * 300e3, tipo: 'Item', item: 'Fire Stone', qtd: 5, moeda: 'gold', total: i % 5 ? 500e3 : 100e3 }, { em: agora - i * 300e3, tipo: 'Item', item: 'Boss Token', qtd: 1, moeda: i % 2 ? 'orb' : 'gold', total: i % 2 ? 10 : 80e6 }); }
  V.somarPlanilha(lerPlanilha(planilha(l)).vendas); return new Precos({ vendas: V, historico: new Historico(arq(`mh${n}.json`)), arquivo: arq('nada.json'), config: () => ({ margem: 20, limGold: 200e6, limOrb: 100 }) });
};
teste('Radar: acha o que sai abaixo do preço, com o máximo certo, e nunca sugere pedra', async () => {
  const p = mercado(); const r = await p.oportunidades(); const t = r.lista.find((x) => x.e === 248); assert(t, 'o Tyranitar barato aparece'); assert(t.certos / t.vezes >= 0.75 && t.retorno >= 0.2); assert(t.max > 15e6 && t.max < 60e6, t.max);
  assert(r.lista.every((x) => !/ Stone$/.test(x.nome))); assert(r.lista.filter((x) => x.e && x.e !== 248).length <= 1, 'quem é vendido no preço não vira oportunidade'); assert(r.lista.every((x) => x.quantos >= 1 && x.quantos <= 5)); assert.equal(await p.oportunidades(), r, 'só refaz quando os dados mudam');
  assert.equal(p.cambio(), 8e6); const i = p.itens(); assert.equal(i.find((x) => x.nome === 'Fire Stone').orb.justo, null); assert.equal(i.find((x) => x.nome === 'Boss Token').orb.justo, 10);
});
teste('comprar este anúncio: lucro sem a taxa e a diária, e troca de moeda', () => {
  const p = mercado(); const f = F(248, 300, { potencia: 2 }); f.nota = 4; const justo = p.precosDe(f).gold.justo; assert(justo > 40e6 && justo < 75e6, justo);
  const bom = p.valeComprar(f, 'gold', 20e6); assert(bom.lucro > 0 && bom.lucro < justo * 0.85 - 20e6 + 1); assert(p.valeComprar(f, 'gold', justo).lucro < 0);
  const x = p.precificar({ texto: textoDaFicha(f) }); assert.equal(x.nome, 'Tyranitar'); assert(Math.abs(x.gold.justo / justo - 1) < 1e-9); assert(x.apto && x.conta.passos.length > 2); assert.equal(p.precosDe({ ...f, shiny: true }).gold.justo, null, 'shiny só em gemas'); assert.throws(() => p.precificar({ texto: 'nada' }), /nome do Pokémon/);
});

// ---- PvP: as regras de 27/12/2026 ----
const { U, T, M: LUTA } = M.carregar();
const ent = (especie, nivel, o = {}) => ({ uid: null, especie, nivel, shiny: false, potencia: 2, qualidade: 1.5, ivs: [25, 25, 25, 25, 25, 25], refino: [0, 0, 0, 0, 0, 0], zmove: null, zInicial: false, fisico: false, aoe: false, ...o });
teste('motor de PvP: com as regras antigas, acerta as 20 partidas reais de antes da mudança', () => {
  const alc = new Map(); for (const e of U.SPECIES.values()) if (e.b.alc) { alc.set(e.id, e.b.alc); delete e.b.alc; }
  try {
    const time = (es, casas) => M.unidades(es, casas); const velhas = { alvo: 'v9', charmAlvo: 'v9' };
    const chance = (a, b) => { let s = 0; for (let k = 0; k < 120; k++) { const t = k % 2; const r = t ? LUTA.lutar(b, a, k * 7919 + 12345, null, velhas) : LUTA.lutar(a, b, k * 7919 + 12345, null, velhas); s += r.empate ? 0.5 : r.venceuA !== !!t ? 1 : 0; } return s / 120; };
    const four = time(D.me, D.me.map((e) => e.casa)); const five = time([...D.me, D.tyranitar], [...D.me.map((e) => e.casa), 23]); let ok = 0; for (const o of D.opp) ok += (chance(o.n === 4 ? four : five, time(o.time)) >= 0.5) === !!o.win; assert(ok >= 19, `acertou ${ok}`);
  } finally { for (const [id, v] of alc) U.SPECIES.get(id).b.alc = v; }
});
teste('alcance: o que a equipe do jogo escolheu vale mais que a fórmula', () => {
  const a = (id) => T.alcance(U.SPECIES.get(id).b); assert.deepEqual([4, 448, 94, 245, 150, 151, 292, 895, 8720].map(a), [1, 1, 2, 2, 3, 3, 4, 4, 4]); assert.deepEqual([143, 6, 65].map(a), [1, 3, 4]); assert.equal(M.unidades([ent(94, 900)], [0])[0].alcance, 2); assert.deepEqual(U.SPECIES.get(448).t, ['STEEL', 'FIGHTING']);
});
const luta = (a, b, k, opts) => { const reg = []; LUTA.lutar(M.unidades(a.map(([e]) => ent(e, 4000)), a.map(([, c]) => c)), M.unidades(b.map(([e]) => ent(e, 4000)), b.map(([, c]) => c)), k, reg, opts); return reg; };
const contar = (fn) => { const c = {}; for (let k = 1; k <= 60; k++) { const v = JSON.stringify(fn(k)); c[v] = (c[v] ?? 0) + 1; } return c; };
teste('alvo: o passo reto conta 1 e o da diagonal 1,5, então vai em quem está de frente, sem sorteio', () => {
  // Snorlax na casa 3; do outro lado, na segunda fileira, a casa 11 fica bem na frente dele, e as casas 10 e 12 ficam um passo ao lado
  const passo = (b, opts) => contar((k) => luta([[143, 2]], b, k, opts).find((x) => x.passo && x.de === 0)?.passo);
  assert.deepEqual(Object.keys(passo([[143, 9], [143, 10]])), ['[14,12]']); assert.deepEqual(Object.keys(passo([[143, 11], [143, 10]])), ['[14,12]']);
  const alvos = (b, opts) => Object.keys(contar((k) => luta([[143, 2]], b, k, opts).find((x) => x.golpe && x.de === 0).para)); assert.equal(alvos([[143, 9], [143, 11]]).length, 2, 'os dois na mesma diagonal: aí é sorteio');
});
teste('alvo: quem já está no alcance vem antes de quem faria andar, mesmo estando mais longe pela conta', () => {
  // Charizard (alcance 3) na casa 3; Alakazam na casa 16 fica a 3 na diagonal (conta 4,5) e na casa 25 fica a 4 em linha reta (conta 4)
  const alvo = (opts) => contar((k) => luta([[6, 2]], [[65, 15], [65, 24]], k, opts).filter((x) => x.de === 0)[0]?.para ?? 'andou'); assert.deepEqual(Object.keys(alvo()), ['5']);
});
teste('Poison e Leech Seed: vão no mais longe que ainda não tem o efeito', () => {
  const { passivaDe } = require('../src/passivas'); const id = (p) => [...U.SPECIES.values()].find((e) => passivaDe(e.id) === p && e.id < 1000).id;
  for (const p of ['poison', 'leech_seed']) { const c = contar((k) => luta([[id(p), 2], [id(p), 3]], [[143, 2], [143, 12], [143, 23]], k).filter((x) => x.passiva === p).slice(0, 2).map((x) => x.para)); assert.deepEqual(Object.keys(c), ['[7,6]'], `${p}: ${JSON.stringify(c)}`); }
});
const SIM = { preparar() {}, avaliar: async (l, k) => l.map((t) => ({ s: k / 2, pl: Array.from({ length: k }, (_, i) => i % 2) })), fechar() {} };
teste('adversários: colados aos poucos, com nick e posição; quem começa do zero usa os times comuns', () => {
  const C = new Contas(arq('c2.json'), ['A']); const id = C.d.contas[0].id; for (const e of [248, 6, 130, 94, 143]) C.colar(id, textoDaFicha(F(e, 900, { ivs: ivs([e % 32 || 1, 9, 9, 9, 9, 9]) }))); for (const p of C.achar(id).pokemons) C.porNoTime(id, p.id, (c) => Object.keys(c.casas).length);
  const p = new Pvp({ contas: () => C.todas(), infoDe: (x) => C.info(x), arquivo: arq('pvpa.json'), simulador: SIM }); let g = p.comTime(id); assert.equal(g.length, 12); assert(g.every((x) => x.comum && x.entradas.length === 5 && x.entradas.every((e) => e.nivel === 900))); assert.equal(p.time(C.viva(id)).length, 5);
  assert.throws(() => p.guardarAdversario({ nick: '', texto: LEAVANNY }), /nick/); const fs3 = [376, 658, 448].map((e) => textoDaFicha(F(e, 1000, { ivs: ivs([e % 32 || 1, 8, 8, 8, 8, 8]) })));
  assert.equal(p.guardarAdversario({ nick: 'Rival', texto: fs3[0] }).total, 1); assert.equal(p.grupoProcurado('rival'), null, 'com um só ainda não dá'); p.guardarAdversario({ nick: 'RIVAL', texto: fs3[1] }); assert.equal(p.guardarAdversario({ nick: 'rival', texto: fs3[2] }).total, 3); g = p.comTime(id); assert.equal(g[0].nick, 'Rival'); assert.equal(p.listaDeAdversarios().length, 1);
  assert.equal(p.casasDoGrupo(g[0]).real, false); p.posicaoDoAdversario({ nick: 'Rival', casas: [1, 2, 3] }); assert.deepEqual(p.casasDoGrupo(p.grupoDe(id, 'Rival')), { casas: [1, 2, 3], real: true }); assert.throws(() => p.posicaoDoAdversario({ nick: 'Rival', casas: [1, 1, 3] }), /casa só dele/); assert.equal(p.rivais(id)[0].nick, 'Rival'); p.apagarAdversario({ nick: 'rival' }); assert.equal(p.listaDeAdversarios().length, 0);
});
teste('contas feitas com as regras antigas são descartadas, e as partidas guardadas ficam', () => {
  fs.writeFileSync(arq('pvpv.json'), JSON.stringify({ 1: { partidas: { 5: { id: 5, nick: 'x', venci: true, delta: 1, em: Date.now(), time: [] } }, forca: { nota: 9 }, analise: { em: 1 }, voltar: { em: 1 } } })); const p = new Pvp({ contas: () => [], infoDe: () => null, arquivo: arq('pvpv.json'), simulador: SIM });
  assert.equal(p.partidas(1).length, 1); assert.equal(p.de(1).forca, undefined); assert.equal(p.de(1).voltar, undefined); assert.equal(p.analises.size, 0);
});
teste('o programa não conversa com o jogo: nenhum pedido de rede no código das telas e do motor', () => {
  const src = path.join(__dirname, '..', 'src'); for (const f of fs.readdirSync(src).filter((x) => x.endsWith('.js'))) { const t = fs.readFileSync(path.join(src, f), 'utf8'); assert(!/\bfetch\(|WebSocket|XMLHttpRequest|sendBeacon|EventSource|importScripts\(/.test(t), f); }
});
teste('configuração: completa o que falta e guarda o que você mudou', () => {
  fs.writeFileSync(arq('cfg.json'), JSON.stringify({ a: { x: 5 } })); const c = abrir(arq('cfg.json'), { a: { x: 1, y: 2 }, b: 3 }); assert.deepEqual(c.get(), { a: { x: 5, y: 2 }, b: 3 }); c.mudar((v) => { v.b = 9; }); c.gravar(); assert.equal(JSON.parse(fs.readFileSync(arq('cfg.json'))).b, 9);
});

(async () => {
  let ok = 0; let ruins = 0;
  for (const [nome, fn] of testes.filter(([x]) => !process.env.SO || x.includes(process.env.SO))) { const t = Date.now(); try { await fn(); ok++; console.log('ok   ', nome, `${Date.now() - t} ms`); } catch (err) { ruins++; console.log('FALHA', nome, '\n     ', err.stack.split('\n').slice(0, 4).join('\n      ')); } }
  fs.rmSync(pasta, { recursive: true, force: true }); console.log(`${ok} passaram, ${ruins} falharam`); process.exit(ruins ? 1 : 0);
})();
