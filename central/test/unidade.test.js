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
const { Revezar } = require('../src/revezar');
const { Ofertas } = require('../src/ofertas');
const Buscas = require('../src/buscas');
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
  assert.equal(bom.ataque, 'especial'); assert.equal(bom.total, ruim.total); assert(bom.pontosDano > 70 && ruim.pontosDano < 40); assert(bom.pontos > ruim.pontos); // a Velocidade 10 custa um pouco: os golpes saem mais devagar
  assert.equal(ruim.cores.atk, 'nada'); assert.equal(bom.cores.spAtk, 'topo'); assert.equal(ruim.cores.spAtk, 'ruim');
});
teste('IVs que ele usa: o ataque que não sai em golpe nenhum não acende, e quem evolui vale pelo que vai virar', () => {
  const I = require('../src/nucleo-ivs'); const { U } = M.carregar(); const id = (n) => [...U.SPECIES.values()].find((e) => e.n === n).id;
  for (const e of U.SPECIES.values()) { const u = I.usoDosIvs(e.id); assert(Math.max(...u.pesos) === 100 && u.pesos.every((x) => x >= 0)); const [f, s] = [e.m.some((m) => m[2] !== 1), e.m.some((m) => m[2] === 1)]; if (!s) assert.equal(u.uso[3], 0, `${e.n} não tem golpe especial`); if (!f) assert(u.uso[3] === 2 && u.uso[1] < 2, `${e.n} só tem golpe especial`); assert(u.uso[1] === 2 || u.uso[3] === 2); }
  assert.equal(I.usoDosIvs(id('Charizard')).lado, 'especial'); assert.equal(I.usoDosIvs(id('Garchomp')).lado, 'fisico'); assert.equal(I.usoDosIvs(id('Lucario')).lado, 'misto');
  assert.equal(I.usoDosIvs(id('Magikarp')).lado, 'especial'); assert.equal(I.ivsQueUsa(id('Magikarp')).lado, 'fisico'); assert.deepEqual(I.ivsQueUsa(id('Magikarp')).vira, [['Gyarados', 'fisico']]); assert.equal(I.ivsQueUsa(id('Eevee')).lado, 'depende');
  const z = (l, r = {}) => J.notaDe && require('../src/nota-geral').zDe({ speciesId: id('Lucario'), ivs: ivs(l), refino: r, tmElemental: 'STEEL' }); assert.equal(z([16, 32, 16, 1, 16, 16]), 'F'); assert.equal(z([16, 16, 16, 16, 16, 16]), 'E'); assert.equal(z([16, 16, 16, 16, 16, 16], { atk: 9 }), 'F');
  assert.deepEqual([32, 31, 30, 27, 26, 19, 18, 11, 10].map((v) => I.cor(v, 2)), ['topo', 'topo', 'alto', 'alto', 'bom', 'bom', 'meio', 'meio', 'ruim']); assert.equal(I.cor(32, 0), 'nada'); assert.equal(I.cor(32, 1), 'pouco');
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
const VIVO = (o = {}) => ({ level: 1000, nick: 'x', gold: 1, orbs: 2, huntSlug: 'f', cacando: true, activeId: 1, items: {}, casas: [], pokemons: [], ...o });
teste('contas: seguem as contas abertas no programa, pelo perfil, mesmo trocando o nome ou a ordem; quatro no máximo', () => {
  const C = new Contas(arq('c1.json'), ['Ana', 'Beto']); C.ligar([{ id: 1, nome: 'Ana', perfil: 'conta1' }, { id: 2, nome: 'BETO', perfil: 'conta2' }]); const ids = C.d.contas.map((c) => c.id); assert.deepEqual(ids, [1, 2]);
  C.ligar([{ id: 7, nome: 'Betinho', perfil: 'conta2' }, { id: 8, nome: 'Ana', perfil: 'conta1' }]); assert.equal(C.daqui(7), 2); assert.equal(C.daqui(8), 1); assert.equal(C.rotulo(2), 'Betinho'); assert.equal(C.noPrograma(2), 7); assert.deepEqual(C.visiveis().map((c) => c.id), [2, 1]);
  C.ligar([{ id: 7, nome: 'Betinho', perfil: 'conta2' }]); assert.deepEqual(C.visiveis().map((c) => c.id), [2]); assert.equal(C.d.contas.length, 2, 'a que fechou continua guardada');
  C.ligar(Array.from({ length: 6 }, (_, i) => ({ id: i + 1, nome: `n${i}`, perfil: `p${i}` }))); assert.equal(C.visiveis().length, 4); C.ligar([{ id: 1, nome: 'x', perfil: '../../mal' }]); assert.equal(C.daqui(1), null);
  const N1 = new Contas(arq('c2.json')); N1.ligar([{ id: 1, nome: 'Zé', perfil: 'conta1' }]); assert.deepEqual(N1.d.contas.map((c) => c.nome), ['Zé'], 'quem está começando não fica com uma conta sobrando');
});
teste('contas: ao vivo vale o que o jogo mostra; fechada, a última foto; o time vem do jogo', () => {
  const C = new Contas(arq('c3.json')); C.ligar([{ id: 1, nome: 'A', perfil: 'conta1' }]); const l = Array.from({ length: 200 }, (_, i) => ({ ...F(130, i + 1), id: i + 1, slot: i === 3 ? 0 : null }));
  C.aoVivo(1, VIVO({ pokemons: l })); assert.equal(C.pokemons(1).length, 200); assert.equal(C.timeDoJogo(1, [5, 6, 999], { 5: 3, 6: 9 }), true); assert.deepEqual(C.achar(1).time, [5, 6]); assert.deepEqual(C.achar(1).casas, { 5: 3, 6: 9 }); assert.equal(C.timeDoJogo(1, [5, 6], { 5: 3, 6: 9 }), false);
  C.caiu(1); const foto = C.pokemons(1); assert(foto.length <= 80 && [5, 6, 4].every((x) => foto.some((p) => p.id === x)), 'a foto leva o time e a Equipe'); assert.equal(C.viva(1).conectada, false);
  // time montado com fichas coladas na 3.1: os números antigos viram os do jogo
  const D3 = new Contas(arq('c4.json')); D3.ligar([{ id: 1, nome: 'A', perfil: 'conta1' }]); const f = { ...F(6, 500), id: 77, refino: {} }; const velho = identidade(f); D3.guarda.mudar((d) => { d.contas[0].time = [velho]; d.contas[0].casas = { [velho]: 12 }; }); D3.aoVivo(1, VIVO({ pokemons: [f] })); assert.deepEqual(D3.achar(1).time, [77]); assert.deepEqual(D3.achar(1).casas, { 77: 12 });
});
// ---- O guia da Equipe: o que fazer agora ----
const cenario = (pokemons, o = {}) => {
  const C = new Contas(arq(`r${++n}.json`)); C.ligar([{ id: 1, nome: 'A', perfil: 'conta1' }]); const por = new Map(pokemons.map((p) => [p.id, p])); const est = () => C.aoVivo(1, VIVO({ pokemons: [...por.values()], casas: o.casas ?? [], ...(o.estado ?? {}) })); est();
  const R = new Revezar({ contas: C, arquivo: arq(`rz${n}.json`), temPedra: (_c, nome) => (o.sem ?? []).every((x) => x !== nome) });
  // a pessoa faz no jogo o que o guia mandou
  const faz = () => { const t = R.trocas(1); for (const x of t) { if (x.sai) por.set(x.sai.id, { ...por.get(x.sai.id), slot: null, colecao: x.sai.colecao || x.guardar }); por.set(x.entra.id, { ...por.get(x.entra.id), slot: x.vaga }); } est(); return t.map((x) => [x.sai?.id ?? null, x.entra.id, ...(x.guardar ? ['guarda'] : [])]); };
  return { C, R, por, est, faz, muda: (id, x) => { const p = { ...por.get(id), ...x }; p.nota = J.notaDe(p); por.set(id, p); est(); }, evoluir: () => R.paraTela(1).evoluir.filter((x) => x.facil).map((x) => x.id) };
};
const bom = { quality: 1.75, potencia: 4 }; const P = (id, e, l, slot = null, x = {}) => ({ ...F(e, l, { ...bom, ...x }), id, slot, colecao: true });
teste('equipe: diz quem evoluir, não tira quem ainda sobe, e quem ficou completo dá a vez ao próximo', () => {
  const c = cenario([P(1, 130, 900, 0), P(2, 4, 45, 1), P(3, 246, 20), P(4, 129, 10), P(5, 10, 3, null, { quality: 0.8, potencia: 1, ivs: ivs([1, 1, 1, 1, 1, 1]) })]);
  assert.deepEqual(c.R.situacao(1).vagas, [false, true, true, true, true]); assert.deepEqual(c.evoluir(), [2]); assert(c.faz().every((x) => x[0] === null), 'enquanto ele sobe, só as vagas livres recebem alguém');
  c.muda(2, { speciesId: 5 }); assert.deepEqual(c.evoluir(), []); assert(!c.R.trocas(1).some((x) => x.sai?.id === 2), 'ainda falta uma evolução: fica subindo'); c.muda(2, { level: 101 }); assert.deepEqual(c.evoluir(), [2]);
  c.muda(2, { speciesId: 6 }); const s = c.R.situacao(1); assert(s.completos.some((p) => p.id === 2)); assert(!s.fila.some((x) => x.p.id === 5) && !s.equipe.some((x) => x.p?.id === 5), 'quem não chega à nota 3,5 não entra'); assert(!c.R.trocas(1).some((x) => x.sai?.id === 1), 'o fixo não sai');
  assert.equal(c.R.fazer(1), c.R.trocas(1).length + c.evoluir().length);
});
teste('equipe: raro ou com investimento não entra em "evolua agora"; sem pedra, passa a vez; na casa fica na casa', () => {
  const raros = [{ shiny: true }, { potencia: 5 }, { starter: true }, { tmElemental: 'FIRE' }, { tmAoe: true }, { refinoTotal: 2 }, { heldItemId: 9 }];
  for (const x of raros) { const c = cenario([P(1, 130, 900, 0), P(2, 4, 45, 1, x)]); assert.equal(c.R.podeEvoluir(1, c.C.pokemons(1)[1]), null, JSON.stringify(x)); assert.deepEqual(c.evoluir(), []); assert(c.R.paraTela(1).evoluir.some((y) => y.id === 2 && y.raro), 'mas aparece como aviso'); }
  const s = cenario([P(1, 130, 900, 0), P(2, 4, 45, 1), P(3, 246, 20)], { sem: ['Fire Stone'] }); s.R.vaga(1, 1, true); assert.deepEqual(s.faz()[0], [2, 3], 'sem a pedra, passa a vez');
  const k = cenario([P(1, 130, 900, 0), P(2, 246, 20), P(3, 4, 12)], { casas: [{ id: 1, postos: [2, null] }] }); assert.deepEqual(k.R.situacao(1).fila.map((x) => x.p.id), [3]);
});
teste('equipe: cheia de fracos que vieram do Depot, dá lugar à Coleção; quem presta é para guardar', () => {
  const ruim = { quality: 0.8, potencia: 1, ivs: ivs([1, 1, 1, 1, 1, 1]) }; const Dp = (p) => ({ ...p, colecao: false });
  const c = cenario([P(1, 130, 900, 0), Dp(P(2, 10, 30, 1, ruim)), Dp(P(3, 130, 60, 2)), Dp(P(4, 143, 850, 3)), Dp(P(6, 10, 9, 4, { ...ruim, shiny: true })), P(7, 246, 20), P(8, 4, 12), P(9, 147, 30), Dp(P(10, 246, 25))]);
  const s = c.R.situacao(1); assert.deepEqual(s.vagas, [false, true, true, false, true], 'ficam o mais forte e o que tem nível parecido'); assert(!s.fila.some((x) => x.p.id === 10), 'só entra quem está na Coleção');
  assert.match(c.R.fraseDe(1).texto, /^2 coisas para fazer agora/); assert.deepEqual(c.faz().map((x) => [x[0], x[2] ?? null]), [[2, null], [3, 'guarda']], 'o fraco volta para o Depot, o pronto vai para a Coleção, e o shiny ainda sobe');
  assert.equal(c.R.fazer(1), 0); assert.match(c.R.fraseDe(1).texto, /^Nada a fazer agora\. 3 Pokémons estão subindo/);
});
teste('equipe: a escolha de vagas da 3.2 é refeita uma vez; exige um forte fixo; pular e pôr em primeiro', () => {
  fs.writeFileSync(arq('rvelho.json'), JSON.stringify({ contas: { 1: { on: true, vagas: [null, null, false, false, false], quietos: [5], frente: [], trocas: [] } } })); const R = new Revezar({ contas: { viva: () => null }, arquivo: arq('rvelho.json') });
  assert.equal(R.de(1).vagas, null); assert.deepEqual(R.de(1).quietos, [5]); R.mudar(1, (c) => { c.vagas = [true, false, false, false, false]; }); R.guarda.gravar(); assert.deepEqual(new Revezar({ contas: {}, arquivo: arq('rvelho.json') }).de(1).vagas, [true, false, false, false, false]);
  const c = cenario([P(1, 4, 12, 0), P(2, 246, 20)]); assert.equal(c.R.situacao(1).vagas[0], false, 'o mais forte fica mesmo sendo fraco'); assert.throws(() => c.R.vaga(1, 0, true), /forte fixo/); assert(!c.R.trocas(1).some((x) => x.sai), 'nunca esvazia a Equipe');
  const q = cenario([P(1, 130, 900, 0), P(2, 246, 20), P(3, 4, 12)]); q.R.quieto(1, 2); assert.deepEqual(q.R.situacao(1).fila.map((x) => x.p.id), [3]); q.R.liberar(1); q.R.passarNaFrente(1, 2); assert.equal(q.R.situacao(1).fila[0].p.id, 2); q.C.caiu(1); assert.match(q.R.fraseDe(1).texto, /Esperando o jogo/);
});
// ---- Consultas, ranking e tracker ----
const { Consultas } = require('../src/consultas'); const { Ranking } = require('../src/ranking'); const Tracker = require('../src/tracker');
teste('consultas: uma por vez, com respiro e com limite; o que já foi lido não é pedido de novo', async () => {
  let dentro = 0; let maior = 0; const horas = []; const conta = { consultar: async (q) => { horas.push(Date.now()); maior = Math.max(maior, ++dentro); await new Promise((r) => setTimeout(r, 15)); dentro--; return { linhas: [], total: 0, pagina: q.pagina, porPagina: 40 }; } };
  const c = new Consultas({ contas: () => [conta], entre: 40, maximo: 4 }); await Promise.all([0, 1, 2].map((pagina) => c.lista({ lista: 'p5', pagina }))); assert.equal(maior, 1); assert(horas.every((h, i) => !i || h - horas[i - 1] >= 38), String(horas)); await c.lista({ lista: 'p5', pagina: 1 }); assert.equal(horas.length, 3, 'veio do que já estava lido');
  await c.lista({ lista: 'p5', pagina: 1 }, true); assert.equal(horas.length, 4); await assert.rejects(c.lista({ lista: 'p5', pagina: 9 }), /Espere 10 min/); assert.equal(horas.length, 4);
  await assert.rejects(new Consultas({ contas: () => [] }).lista({ lista: 'p5' }), /Abra pelo menos uma conta/);
});
teste('consultas: se a pessoa está com aquela janela aberta numa conta, pergunta por outra', async () => {
  const por = []; const f = (nome, erro) => ({ consultar: async () => { por.push(nome); if (erro) throw new Error(erro); return { linhas: [] }; } }); const c = (l) => new Consultas({ contas: () => l, entre: 0 });
  await c([f('a', 'janela-aberta'), f('b')]).lista({ lista: 'p5' }); assert.deepEqual(por, ['a', 'b']); await assert.rejects(c([f('a', 'janela-aberta')]).lista({ lista: 'shiny' }), /Feche o registro de Shiny/); por.length = 0;
  await assert.rejects(c([f('a', 'sem-resposta'), f('b')]).lista({ lista: 'p5' }), /não respondeu/); assert.deepEqual(por, ['a'], 'sem resposta não insiste pelas outras contas');
});
const { Mundo } = require('./jogo-falso');
const comRanking = (o = {}) => { const m = new Mundo(); m.povoar(o.n ?? 420); const pedidos = []; const vendas = [];
  const conta = { consultar: async (q) => { pedidos.push(q); let r = null; const c = { nick: 'jogador1', mandar: (x) => { r = x; } }; m.pedido(c, { forte: { t: 'ranking.pedir', aba: 'poder' }, rmt: { t: 'market.listar', moeda: q.moeda ?? '', precoMin: q.precoMin, precoMax: q.precoMax, busca: q.busca, criterios: q.criterios, elementos: q.tipos, soShiny: q.soShiny, soP5: q.soP5, pagina: q.pagina } }[q.lista] ?? { t: `${q.lista}.listar`, busca: q.busca, tipos: q.tipos, soAVenda: q.soAVenda, ordem: q.ordem, criterios: q.criterios, pagina: q.pagina });
    return { linhas: r.linhas.map((x) => { const f = x.ficha ?? x; return { ...f, id: x.pokemonId ?? (q.lista === 'forte' ? undefined : f.id), valor: x.valor, dono: x.dono ?? x.vendedor ?? x.nick, anuncio: x.ficha ? { id: x.id, preco: x.preco, moeda: x.moeda } : x.anuncio ?? null }; }), total: r.total ?? 0, pagina: r.pagina ?? 0, porPagina: r.porPagina ?? 40 }; } };
  const R = new Ranking({ arquivo: arq(`rk${++n}.json`), consultas: new Consultas({ contas: () => [conta], entre: 0, maximo: 500 }), meus: () => ['Jogador1'], aoVender: (l) => vendas.push(...l) }); const ler = async (f, x = {}) => { let r; for (let i = 0; i < 400; i++) { r = R.top(f, i ? { ...x, novo: false } : x); if (r.pronta || r.erro) return r; await new Promise((ok) => setTimeout(ok, 5)); } throw new Error('não terminou'); }; return { m, R, ler, pedidos, vendas }; };
const visiveis = (m, serve = () => true) => { const fortes = new Set([...m.servidor].sort((a, b) => b.poder - a.poder).slice(0, 50)); return m.servidor.filter((p) => (p.potencia === 5 || p.shiny || p.anuncio || fortes.has(p)) && serve(p)); };
teste('ranking: os 30 primeiros são mesmo os 30 mais fortes que o jogo mostra, lendo poucas páginas', async () => {
  const x = comRanking(); const r = await x.ler({}); const certo = [...x.m.servidor].sort((a, b) => b.poder - a.poder).slice(0, 30);
  assert.deepEqual(r.linhas.map((l) => l.poder), certo.map((p) => J.poderDe(p))); assert.equal(new Set(r.linhas.map((l) => `${l.dono}|${l.especie}|${l.nivel}`)).size, 30, 'ninguém repetido'); assert(x.pedidos.length <= 10, `${x.pedidos.length} páginas`); assert(r.mais && r.totais.p5 > 100 && r.totais.shiny > 100);
  assert(r.linhas.every((l, i) => l.pos === i + 1 && l.dono)); const p2 = await x.ler({}, { mostrar: 60 }); assert.deepEqual(p2.linhas.slice(0, 30).map((l) => l.k), r.linhas.map((l) => l.k)); assert.equal(p2.linhas.length, 60);
});
teste('ranking: por tipo, por nome com a família, só shiny, só à venda e de nascença', async () => {
  const x = comRanking(); const { especieDe } = M; const top = (serve, v = (p) => p.poder) => visiveis(x.m, serve).sort((a, b) => v(b) - v(a)).slice(0, 30);
  const f = await x.ler({ tipo: 'FIRE' }); assert(f.linhas.every((l) => l.tipos.includes('FIRE'))); assert.deepEqual(f.linhas.map((l) => l.nivel), top((p) => especieDe(p.speciesId).t.includes('FIRE')).map((p) => p.level));
  const c = await x.ler({ nomes: ['Charmander', 'Charmeleon', 'Charizard'] }); assert(c.linhas.length > 5 && c.linhas.every((l) => l.nome === 'Charizard')); assert.deepEqual(c.linhas.map((l) => l.nivel), top((p) => p.speciesId === 6).map((p) => p.level));
  const s = await x.ler({ quais: 'shiny' }); assert(s.linhas.every((l) => l.shiny)); assert.deepEqual(s.linhas.map((l) => l.nivel), top((p) => p.shiny).map((p) => p.level));
  const v = await x.ler({ venda: true }); assert(v.linhas.every((l) => l.anuncio?.preco > 0)); assert.deepEqual(v.linhas.map((l) => l.nivel), top((p) => p.anuncio).map((p) => p.level)); assert(x.vendas.length >= 30, 'os anúncios vão para o Vale a pena?');
  const nota = await x.ler({ ordem: 'nota' }); assert(nota.linhas.every((l, i) => !i || nota.linhas[i - 1].nota >= l.nota)); assert(Math.abs(nota.linhas[0].nota - Math.max(...visiveis(x.m).map((p) => J.notaCerta(p) ?? p.nota))) < 1e-9);
});
teste('ranking: sabe quem é seu, tira quem saiu da lista e guarda o que viu', async () => {
  const x = comRanking({ n: 120 }); const r = await x.ler({}); const [a, b] = r.linhas; x.m.servidor.find((p) => p.level === b.nivel && p.dono === b.dono).dono = 'Jogador1'; x.m.servidor = x.m.servidor.filter((p) => !(p.level === a.nivel && p.dono === a.dono)); await new Promise((ok) => setTimeout(ok, 5)); const d = await x.ler({}, { novo: true });
  assert(!d.linhas.some((l) => l.k === a.k), 'saiu da lista do jogo'); const eu = d.linhas[0]; assert(eu.nivel === b.nivel && eu.especie === b.especie && eu.meu, 'trocou de dono: a linha antiga sai'); assert.equal(d.linhas.filter((l) => l.nivel === b.nivel).length, 1); assert.equal(x.R.achar(eu.k).meu, true); assert(x.R.doDono('JOGADOR1').some((l) => l.k === eu.k)); x.R.guarda.gravar();
  const outro = new Ranking({ arquivo: x.R.guarda.arquivo ?? arq(`rk${n}.json`), consultas: { lista: async () => { throw new Error('sem jogo'); } } }); assert(outro.achar(eu.k), 'continua depois de fechar');
});
// a nota que dá para fazer com o que o jogo mostra: um comum que só está no Pokémon Forte vem sem IVs, e a dele sai do poder
const G = require('../src/nota-geral'); const notaVista = (p) => G.notaGeral(p.potencia === 5 || p.shiny || p.anuncio ? p : { speciesId: p.speciesId, level: p.level, poder: p.poder });
teste('nota geral: cada coisa boa sobe a nota, o nível não tem teto, e quem é melhor em tudo nunca fica atrás', () => {
  const f = (o = {}) => ({ speciesId: 130, level: 5000, potencia: 1, shiny: false, quality: 1.3, ivs: ivs([20, 20, 20, 20, 20, 20]), ...o }); const n = (o) => G.notaGeral(f(o)); const base = n();
  assert.deepEqual([2, 3, 4, 5].map((p) => Math.round(n({ potencia: p }) - base)), [2, 4, 8, 24]); assert.equal(Math.round(n({ shiny: true }) - base), 30); assert.equal(Math.round(n({ shiny: true, potencia: 5 }) - base), 62, 'P5 shiny soma os dois e mais 8');
  const niveis = [1, 50, 1000, 5000, 15000, 40000, 100000].map((level) => n({ level })); assert(niveis.every((v, i) => !i || v > niveis[i - 1] + 0.5), 'subir de nível sempre soma'); assert(n({ shiny: true, potencia: 5, quality: 1.8, ivs: ivs([32, 32, 32, 32, 32, 32]), level: 15000 }) > 135, 'passa muito de 100');
  assert.equal(Math.round(n({ quality: 1.8 }) - n({ quality: 0.8 })), 15); assert.equal(Math.round(n({ ivs: ivs([32, 32, 32, 32, 32, 32]) }) - n({ ivs: ivs([1, 1, 1, 1, 1, 1]) })), 15);
  const { pesosDosIvs } = require('../src/nucleo-ficha'); const w = pesosDosIvs(130).pesos; const bom = w.indexOf(Math.max(...w)); const mau = w.indexOf(Math.min(...w)); const com = (i) => ivs([10, 10, 10, 10, 10, 10].map((v, k) => (k === i ? 32 : v))); assert(n({ ivs: com(bom) }) > n({ ivs: com(mau) }) + 1, 'o IV no lugar certo vale mais');
  assert(G.notaGeral(f({ speciesId: 3130 })) > base && base > G.notaGeral(f({ speciesId: 129 })), 'a Mega vale mais e o Magikarp, menos'); for (const o of [{}, { shiny: true, potencia: 5 }, { level: 77 }]) assert.equal(Object.values(G.inteiros(f(o))).reduce((a, b) => a + b, 0), Math.round(n(o)), 'os pontos somam a nota');
  const semIvs = G.notaGeral({ speciesId: 130, level: 5000, poder: J.poderDe(f({ shiny: true })) }); assert(Math.abs(semIvs - n({ shiny: true })) < 6, `sem os IVs fica perto: ${semIvs} e ${n({ shiny: true })}`); assert.equal(G.notaGeral({ speciesId: 130 }), null);
});
teste('posições: geral, por tipo e por Pokémon seguem a nota geral, batem com o servidor inteiro, e só diz que é certa quando é', async () => {
  const { especieDe } = M; const x = comRanking({ n: 700 }); const quem = () => { const f = new Set([...x.m.servidor].sort((a, b) => b.poder - a.poder).slice(0, 50)); return x.m.servidor.filter((p) => p.potencia === 5 || p.shiny || p.anuncio || f.has(p)); };
  const confere = (minimo) => { const todos = quem().map((p) => ({ p, n: notaVista(p), t: especieDe(p.speciesId).t, e: especieDe(p.speciesId).id })); let certas = 0; let abertas = 0;
    for (const y of todos) { const v = y.p.potencia === 5 || y.p.shiny || y.p.anuncio ? y.p : { speciesId: y.p.speciesId, level: y.p.level, poder: y.p.poder }; const r = x.R.posicoes(v); const real = (serve) => 1 + todos.filter((q) => serve(q) && q.n > y.n + 1e-9).length;
      for (const [a, serve, onde] of [[r.geral, () => true, 'geral'], ...y.t.map((t) => [r.tipos.find((z) => z.tipo === t), (q) => q.t.includes(t), t]), [r.especie, (q) => q.e === y.e, 'espécie']]) { if (a.certa) { certas++; assert.equal(a.pos, real(serve), `${onde} ${y.p.speciesId} ${y.p.level}`); } else { abertas++; assert(a.pos <= real(serve), 'faltando gente, a posição só pode piorar'); } } }
    assert(certas >= minimo, `${certas} certas, ${abertas} abertas`); return [certas, abertas]; };
  await x.ler({}); await x.ler({ nomes: ['Gyarados'] }); const [, abertas] = confere(0); assert(abertas > 100);
  const fraco = quem().filter((p) => p.shiny).sort((a, b) => notaVista(a) - notaVista(b)).find((p) => !x.R.posicoes(p).especie.certa); const c = await x.R.confirmar({ ...fraco }); assert(c.especie.certa, 'Conferir agora resolve a da espécie'); confere(1);
  for (let i = 0; i < 40 && !x.R.varreu(); i++) await x.R.varrer(6); await x.R.lerRmt(() => false, { cheia: true }); const [c2, a2] = confere(quem().length * 2); assert(a2 < c2 / 10, `com as listas inteiras quase tudo fica certo: ${c2} e ${a2}`);
  const gs = quem().sort((a, b) => notaVista(b) - notaVista(a)).map((p) => x.R.posicoes(p.potencia === 5 || p.shiny || p.anuncio ? p : { speciesId: p.speciesId, level: p.level, poder: p.poder }).ger); assert(gs.every((g, i) => !i || g <= gs[i - 1]), 'a nota segue a ordem do ranking');
  const lista = (await x.ler({ ordem: 'geral' })).linhas; assert.deepEqual(lista.map((l) => l.posicoes.geral.pos), lista.map((_, i) => i + 1), 'a lista por nota mostra os lugares na ordem'); assert.equal(x.R.posicoes({ speciesId: 6 }), null, 'sem os números não inventa');
});
teste('ranking: o mesmo Pokémon que subiu de nível não aparece duas vezes', async () => {
  const x = comRanking({ n: 5 }); const v = (f, em) => x.R.ver(f, 'Bezeno', { em }); const l = () => x.R.doDono('bezeno');
  v({ speciesId: 6, level: 1000, poder: 8000 }, Date.now() - 9e5); v({ speciesId: 6, level: 1100, poder: 8800 }, Date.now()); assert.deepEqual(l().map((y) => y.nivel), [1100]);
  v({ speciesId: 6, level: 900, poder: 6300 }); assert.equal(l().length, 2, 'outro com força diferente é outro Pokémon');
  const ivs = { hp: 20, atk: 20, def: 20, spAtk: 20, spDef: 20, speed: 20 }; const f = { id: 77, speciesId: 6, level: 1100, potencia: 5, quality: 1.2, shiny: true, ivs }; v(f); assert.equal(l().length, 2); assert(l().some((y) => y.k === 'i77'));
  const p = J.poderDe({ ...f, level: 1200 }); v({ speciesId: 6, level: 1200, poder: p }); assert.equal(l().length, 2); assert.equal(l().find((y) => y.k === 'i77').nivel, 1200, 'subiu: atualiza o que já conheço');
  Object.assign(x.R.guarda.get().p, { velho: { f: { speciesId: 6, level: 850, poder: 5950 }, d: 'Bezeno', em: 1, l: ['forte'] } }); x.R.unir(); assert.equal(l().length, 2, 'os repetidos de versões antigas saem');
});
teste('site: a leitura completa devagar dá os rankings certos, e o arquivo não leva nada além do que o jogo mostra a todos', async () => {
  const { especieDe } = M; const x = comRanking({ n: 700 }); const ok = await x.R.lerTudo({ tipos: ['FIRE', 'WATER'], porEspecie: 8 }); assert(ok && !x.R.leitura);
  const linhasDe = (d) => d.col.e.map((_, i) => Object.fromEntries(Object.entries(d.col).filter(([, v]) => v[i] !== 0).map(([k, v]) => [k, v[i]])));
  const abre = ({ dados: d, todos: t }) => { assert.equal(t.col.e.length, d.todos); d.nomes = { ...d.nomes, ...t.nomes }; const resto = linhasDe(t); d.linhas = linhasDe(d); d.primeiras = d.linhas.length; d.linhas = [...d.linhas, ...resto].sort((a, b) => b.w - a.w); return d; };
  const s = abre(JSON.parse(JSON.stringify(x.R.paraSite(() => ({ melhor: 'gold', gold: { justo: 10, baixo: 8, alto: 13, confianca: 'baixa' } })))));
  { const vao = new Set(s.linhas.map((l) => `${l.d}|${l.n}|${l.w}`)); for (const p of x.m.servidor.filter((q) => q.anuncio && q.shiny)) assert(vao.has(`${p.dono}|${p.level}|${Math.round(J.poderDe(p))}`), 'quem foi lido vai para o site'); const o = x.R.ordenados().l; assert.equal(s.linhas.length, o.length); const topo = JSON.parse(JSON.stringify(x.R.paraSite(() => null).dados)); assert(o.slice(0, 300).every((y) => topo.col.w.includes(Math.round(y.poder))), 'o primeiro arquivo leva os 300 de maior nota'); }
  assert.deepEqual([...new Set(s.linhas.flatMap((l) => Object.keys(l)))].sort().filter((k) => !'adeginopqrsuvwjh'.includes(k)), []); assert(s.versao === 3 && s.rmt.inteiro); assert(Object.values(s.col).every((c) => c.length === s.linhas.length)); for (const n of Object.values(s.nomes)) assert(n.length === 8 && n[4].length === 6 && n[6].length === 6 && Math.max(...n[4]) === 100, n[0]); assert.equal(s.nomes[6]?.[3] ?? 4, 4, 'Charizard é da família do Charmander'); assert(!/"id"|anuncioId/.test(JSON.stringify(s)));
  { const z = comRanking({ n: 300 }); const venda = () => abre(z.R.paraSite(() => null)).linhas.filter((l) => l.a).length; const conta = () => z.pedidos.filter((q) => q.lista === 'rmt').length; await z.R.lerTudo({ tipos: [], soRmt: true }); const av = z.m.servidor.filter((q) => q.anuncio); const t0 = venda(); assert.equal(t0, av.length, 'todos os anúncios vão para o site');
    const r0 = z.R.guarda.get().rmt; assert(r0.inteiro && r0.shiny === av.filter((q) => q.shiny).length && r0.p5 === av.filter((q) => q.potencia >= 5).length && r0.total === av.length, JSON.stringify(r0)); assert(!z.R.faltaCheia());
    // volta leve: sem nada novo, uma página por grupo; um anúncio novo entra e o antigo que saiu espera a volta cheia
    delete av[0].anuncio; const novo = z.m.servidor.find((q) => !q.anuncio && q.shiny && q !== av[0]); novo.anuncio = { id: 9e6, moeda: 'orb', preco: 77 }; await new Promise((ok) => setTimeout(ok, 5)); const antes = conta(); await z.R.lerTudo({ tipos: [], soRmt: true }); assert(conta() > antes && conta() - antes <= 6, `leve: ${conta() - antes} páginas`); assert.equal(venda(), t0 + 1); assert.equal(z.R.guarda.get().rmt.cheia, r0.cheia);
    // vendido: sai na hora pela Tabela de preços; venda de antes do anúncio não tira
    assert.equal(z.R.vendidos([{ pokemonId: novo.id, em: 5 }, { pokemonId: 1, em: Date.now() }, null].filter(Boolean)), 0); assert.equal(z.R.vendidos([{ pokemonId: novo.id, em: Date.now() + 5 }]), 1); assert.equal(venda(), t0); delete novo.anuncio;
    await new Promise((ok) => setTimeout(ok, 5)); await z.R.lerTudo({ tipos: [], soRmt: true, cheia: true }); assert.equal(venda(), t0 - 1, 'na volta cheia, o que não está mais lá sai'); }
  const y = comRanking({ n: 300 }); const p = y.R.lerTudo({ tipos: ['FIRE'], porEspecie: 3 }); await assert.rejects(y.R.lerTudo({ tipos: [] }), /em andamento/); y.R.leitura.parar = true; assert.equal(await p, false);
});
teste('site: o RMT por preço traz do barato ao caro, em gemas e coins, e quem saiu da venda sai', async () => {
  const z = comRanking({ n: 900 }); let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647; const FX = [['orb', 1, 100], ['orb', 101, 500], ['orb', 501, 2e3], ['orb', 2001, 1e4], ['gold', 1, 1e7], ['gold', 1e7 + 1, 5e7], ['gold', 5e7 + 1, 2e8], ['gold', 2e8 + 1, 1e9], ['gold', 1e9 + 1, 9e9]];
  z.m.servidor.forEach((p, i) => { delete p.anuncio; if (i % 10 < 9) { const [moeda, a, b] = FX[i % 9]; p.anuncio = { id: 8e6 + i, moeda, preco: Math.round(a + rnd() * (b - a)) }; } });
  const vende = () => Object.values(z.R.guarda.get().p).filter((x) => x.a); const naFaixa = (l, [m, a, b], q) => l.filter((x) => q(x).moeda === m && q(x).preco >= a && q(x).preco <= b);
  await z.R.lerRmt(() => false, { cheia: 'precos' }); const ped = z.pedidos.filter((q) => q.lista === 'rmt'); assert(ped.length <= 54, `${ped.length} páginas`); assert(ped.every((q) => q.moeda && q.precoMin >= 1 && ['nivel', 'nota'].includes(q.criterios[0]))); assert(!z.R.faltaPrecos() && z.R.faltaCheia());
  for (const f of FX) { const real = naFaixa(z.m.servidor.filter((p) => p.anuncio), f, (p) => p.anuncio).sort((a, b) => b.level - a.level); const tem = new Set(naFaixa(vende(), f, (x) => x.a).map((x) => x.f.id)); assert(real.length > 40 && real.slice(0, 80).every((p) => tem.has(p.id)), `${f}: ${tem.size} de ${real.length}`); }
  const antes = vende().length; const fora = naFaixa(z.m.servidor.filter((p) => p.anuncio), FX[1], (p) => p.anuncio).sort((a, b) => b.level - a.level)[0]; delete fora.anuncio; await new Promise((ok) => setTimeout(ok, 5)); await z.R.lerRmt(() => false, { cheia: 'precos' }); assert.equal(vende().length, antes - 1); assert(!vende().some((x) => x.f.id === fora.id), 'saiu da venda');
  const d = z.R.paraSite(() => null); assert.equal([...d.dados.col.a, ...d.todos.col.a].filter(Boolean).length, antes - 1, 'todos os anúncios lidos vão para o site');
});
teste('site: todos os Shiny e P5 do servidor chegam aos poucos, de onde parou, e quem saiu do jogo some depois de duas voltas', async () => {
  const x = comRanking({ n: 900 }); const lista = (l) => x.m.servidor.filter((p) => (l === 'p5' ? p.potencia >= 5 : p.shiny)); const todos = () => new Set([...lista('p5'), ...lista('shiny')].map((p) => `i${p.id}`)); const tem = () => [...todos()].filter((k) => x.R.guarda.get().p[k]).length;
  const pags = Math.ceil(lista('shiny').length / 40) + Math.ceil(lista('p5').length / 40); assert(pags >= 6, String(pags)); const r = await x.R.varrer(4); assert.equal(r.lidas, 4); assert(tem() < todos().size && !x.R.varreu()); const parou = x.R.guarda.get().varredura.pag; assert.equal(parou, 3, 'uma página é a do topo da outra lista');
  await x.R.varrer(4); assert(x.pedidos.slice(4).some((q) => q.lista === 'shiny' && q.pagina === parou), 'continua de onde parou'); for (let i = 0; i < 20 && !x.R.varreu(); i++) await x.R.varrer(4); assert(x.R.varreu() && x.R.descansa()); assert.equal(tem(), todos().size, 'ninguém fica de fora'); { const q = x.R.quantos(); assert(q.completo && q.lidos === todos().size && q.total === lista('shiny').length + lista('p5').length, JSON.stringify(q)); }
  assert(x.pedidos.every((q) => q.ordem === 'recentes' && !q.criterios.length && !q.busca)); const s = x.R.paraSite(() => null); const no = [...s.dados.col.e, ...s.todos.col.e].length; assert(no >= todos().size, `${no} no site`); assert.equal(s.dados.listas.shiny, lista('shiny').length); assert(x.R.paraSite(() => null, undefined, { junto: true }).todos.col.e.length === 0);
  const some = lista('shiny').find((p) => !p.anuncio && p.potencia < 5); x.m.servidor = x.m.servidor.filter((p) => p !== some); const volta = async () => { await new Promise((ok) => setTimeout(ok, 5)); const f = x.R.guarda.get().varredura.feitas.shiny; for (let i = 0; i < 40 && x.R.guarda.get().varredura.feitas.shiny === f; i++) await x.R.varrer(5); };
  await volta(); await volta(); await volta(); assert(!x.R.guarda.get().p[`i${some.id}`], 'saiu do jogo: sai do site'); assert.equal(tem(), todos().size, 'e ninguém mais sai junto');
  // visto há 3 dias: o shiny continua no site, o comum não
  const comum = x.m.servidor.find((q) => !q.shiny && q.potencia < 5); const b = x.R.guarda.get().p[x.R.ver(comum, comum.dono)]; const a = Object.values(x.R.guarda.get().p).find((y) => y.f.shiny); for (const y of [a, b]) y.em -= 72 * 3600e3; x.R.mudou(); const l = x.R.ordenados().l.map((y) => y.x); assert(l.includes(a) && !l.includes(b));
  const p = x.R.varrer(50); assert.equal(await x.R.varrer(2), null, 'uma leitura por vez'); await p;
});
teste('preço: em coins só até onde o mercado paga; acima disso, o valor sai em gemas', () => {
  const p = mercado(); const lim = p.maiorCoins(); assert(lim > 100e6 && lim < 1e10, String(lim)); const nd = { justo: null }; assert(p.semCoins({ justo: lim * 2 }, { justo: 900 })); assert(!p.semCoins({ justo: lim * 0.9 }, { justo: 900 })); assert(!p.semCoins({ justo: lim * 2 }, nd), 'sem preço em gemas, fica o que há'); assert(!p.semCoins(nd, { justo: 1 }));
  const de = p.preco.bind(p); p.preco = (a, m) => (m === 'gold' ? { ...de(a, m), justo: lim * 50, baixo: lim * 30, alto: lim * 90 } : { justo: 12000, baixo: 7000, alto: 20000, n: 3, confianca: 'media' }); const f = F(130, 8000, { potencia: 5 }); const r = p.precosDe(f); assert.equal(r.melhor, 'orb'); assert.equal(r.gold.justo, null);
});
teste('imagens do site: o endereço sai da regra do jogo, a medida da página vale mais, e endereço estranho não entra', async () => {
  const { Figuras, desenhoDe, linha, comumDe } = require('../src/figuras'); assert.deepEqual([[6, 0], [6, 1], [3006, 0], [3006, 1], [2050, 0], [9006, 1]].map(([e, s]) => desenhoDe(e, s)), [60006, 70006, 80006, 85006, 60212, 88006]); assert.deepEqual([3006, 9006, 2021, 25].map(comumDe), [6, 6, 6, 25]);
  const bom = { img: '/assets/asset-packs/outfits/male/60010/outfits-male-60010-00-abcdef123456.webp', x: 206, y: 2, w: 32, h: 32, box: [8, 6, 16, 20], cx: 15.5, top: 7 }; assert.deepEqual(linha(bom), [60010, 'abcdef123456', 206, 32, 32, 8, 6, 16, 20, 15.5, 7, 17]);
  for (const mau of [{ img: 'https://outro.site/x.webp' }, { img: '/assets/../x' }, { x: 'a' }, { box: null }, { w: 9999 }]) assert.equal(linha({ ...bom, ...mau }), null);
  const pedidos = []; const F = new Figuras({ arquivo: arq('figs.json'), pedir: async (l) => { pedidos.push(l); return { 10: bom }; } }); assert.equal(F.de(10, false), null); assert(F.de(3006, true)); assert.equal(await F.completar([{ id: 10, shiny: false }, { id: 6, shiny: false }]), 1); assert.deepEqual(pedidos, [[{ id: 10, shiny: false }]], 'só pede o que falta'); assert.equal(F.de(10, false)[0], 60010); await F.completar([{ id: 10, shiny: false }]); assert.equal(pedidos.length, 1);
});
teste('tracker: mais usados, quem ganha de quem, placar e a página de um treinador', async () => {
  const c = { pedidos: [], tracker: async (q) => { c.pedidos.push(q); if (q.rota === 'meta') return { temporada: 't', porPagina: 40, amostra: 1000, linhas: q.pagina ? [] : [{ id: 6, nome: 'x', partidas: 250, winrate: 0.55, danoPorEntrada: 9 }] }; if (q.rota === 'pokemon') return q.id === 6 ? { pokemon: { id: 6, partidas: 9, winrate: 0.5 }, counters: [{ id: 9, partidas: 5, winrate: 1 }, { id: 3, partidas: 500, winrate: 0.6 }], jogadores: [{ nick: 'A', partidas: 3, winrate: 0.7 }] } : null; if (q.rota === 'ladder') return { total: 1, linhas: [{ posicao: 1, nick: 'A', vitorias: 2, derrotas: 1, winrate: 0.66 }] }; return q.nick === 'A' ? { jogador: { nick: 'A', nivel: 5 }, totais: { partidas: 10, vitorias: 6 }, partidas: [{ em: '2026-12-28T10:00:00Z', venci: true, eu: { pks: [{ id: 6 }] } }] } : null; } };
  const m = await Tracker.meta(c, 'mestre'); assert.equal(m.linhas[0].nome, 'Charizard'); assert.equal(m.linhas[0].uso, 0.25); assert.equal((await Tracker.meta(c, 'qualquer')).faixa, 'todas'); const e = await Tracker.especie(c, 6, 'todas'); assert.deepEqual(e.perde.map((x) => x.nome), ['Venusaur'], 'com poucas partidas não conta'); assert.equal(e.mestres[0].nick, 'A'); await assert.rejects(Tracker.especie(c, 7), /ainda não tem partidas/);
  const j = await Tracker.jogador(c, 'https://pokeidle.io/tracker/j/A?x=1'); assert.equal(j.nick, 'A'); assert.equal(j.vence, 0.6); assert.deepEqual(j.time.map((x) => x.nome), ['Charizard']); await assert.rejects(Tracker.jogador(c, 'Zé'), /Não achei Zé/); await assert.rejects(Tracker.jogador(c, '  '), /Escreva o nick/); assert.equal(Tracker.nickDe('<b>'), null);
});
// ---- O Ranqueado para o site e o guia de comps ----
teste('ranqueado: lê uma coisa por vez, na ordem, guarda só o que o site usa e para quando o tracker pede', async () => {
  const { Ranqueado, elo } = require('../src/ranqueado'); assert.deepEqual([[100], [450], [700], [950], [1300], [4900], [5400], [3000, 40]].map((x) => elo(...x)), ['bronze', 'prata', 'ouro', 'platina', 'diamante', 'mestre', 'topo', 'topo']);
  const pks = (l, n = 300) => l.map((id) => ({ id, nivel: n, shiny: false, caiu: true, recebido: 5000, curaRecebida: 0, dano: 10, abates: 1 })); const pedidos = []; let erro = null;
  const consultas = { tracker: async (q) => { pedidos.push(q.rota === 'time' ? `time:${q.nick}` : q.rota === 'ladder' ? `ladder:${q.pagina}` : `${q.rota}:${q.faixa}:${q.pagina}`); if (erro) throw new Error(erro); if (q.rota === 'meta') return { temporada: 't1', porPagina: 40, amostra: 900, linhas: q.pagina ? [] : Array.from({ length: 40 }, (_, i) => ({ id: i + 1, partidas: 100 - i, winrate: 0.5 })) }; if (q.rota === 'ladder') return { total: 5000, porPagina: 50, linhas: Array.from({ length: 50 }, (_, i) => ({ nick: `J${q.pagina * 50 + i}` })) }; if (q.nick === 'J1') return { jogador: { nick: 'J1', nivel: 5 }, partidas: [] }; return { jogador: { nick: q.nick, nivel: 900 }, rank: { pontos: 700, posicao: 9, rotulo: 'ouro I', vitorias: 6, partidas: 10 }, counters: [], vitimas: [], partidas: Array.from({ length: 20 }, (_, i) => ({ em: new Date(Date.now() - i * 6e4).toISOString(), venci: i % 2 === 0, oponente: { pontos: 650 + i, nick: 'Segredo' }, eu: { pks: pks([6, 9, 3, 248, 460]), golpes: [{ nome: 'Z-Move FIRE' }] }, ele: { pks: pks([149, 94, 65, 130, 143]) } })) }; } };
  const r = new Ranqueado({ arquivo: arq('ranqueado.json'), consultas, eu: () => 'Dono', entre: 0, gravarEm: 0 }); const vez = async (n) => { for (let i = 0; i < n; i++) { r.ultima = 0; await r.vez(); } };
  assert.equal(await r.vez(() => false), null, 'sem poder, não lê'); assert.equal(pedidos.length, 0); await vez(6); assert.equal(pedidos.length, 12, 'para quando a página vem vazia'); await vez(2); assert.deepEqual(pedidos.slice(12), ['time:Dono', 'ladder:0'], 'a sua conta e depois a tabela'); const falta = r.get().tabela.falta.length; assert(falta >= 18 && falta <= 21, String(falta)); await vez(falta); assert.equal(r.get().tabela.falta.length, 0); assert(r.get().tabela.fila.length > 600);
  await vez(3); assert.deepEqual(pedidos.slice(-3), ['time:J0', 'time:J1', 'time:J2']); assert.equal(r.lidos().jogadores, 3, 'quem não tem partida não entra'); const s = r.paraSite(); assert(!JSON.stringify(s).includes('Segredo'), 'nick de adversário não vai'); const x = s.times.j.find((y) => y.n === 'J0'); assert.equal(x.t.length, 5); assert.deepEqual(x.z, [['FIRE', 0]]); assert.equal(x.r.length, 20, 'todas as partidas que o tracker mostra'); assert.equal(x.r[1][0], 651); assert.equal(x.r[1][1], 0); assert(r.times().ouro.length >= 2 * 20 * 2);
  const a = r.a.get(); assert(!JSON.stringify(a).match(/Segredo|J0/), 'as partidas guardadas não têm nick'); const antes = a.l.length; r.juntar([]); assert.equal(a.l.length, antes); assert.equal(a.total, antes); const [lado] = r.lados(); assert.equal(lado.l.length, 5); assert.deepEqual(lado.l[0], [6, 700, 0, 5000], 'nível de verdade e o HP de quem caiu'); assert.equal(Math.round(lado.contra), 700);
  assert.deepEqual(r.provas([[6, 9, 3, 248, 1], [1, 2, 4, 5, 7]], 4).map((y) => y[0] > 0), [true, false]); const igual = { em: Date.now(), pontos: 10, v: 1, a: { l: [[6, 500, 0, 0]], z: 0 }, b: { l: [[9, 400, 0, 0]], z: 0 } }; assert.equal(r.juntar([igual, { ...igual, v: 0, a: igual.b, b: igual.a }]), 1, 'a mesma partida lida pelos dois lados entra uma vez'); assert.equal(r.provas([[6]], 1)[0][2] >= 400, true); assert.equal(r.juntar([{ ...igual, em: Date.now() - 30 * 864e5 }]), 0, 'partida velha não entra');
  assert.equal(s.meta.trios.ouro.length, 10); assert.equal(s.meta.meta.ouro.l[0][0], 1);
  erro = 'O tracker pediu para esperar um pouco. Tente de novo em um minuto.'; const lento = new Ranqueado({ arquivo: arq('ranqueado2.json'), consultas, entre: 1000 }); await assert.rejects(lento.vez()); lento.ultima = 0; const n = pedidos.length; assert.equal(await lento.vez(), null); assert.equal(pedidos.length, n, 'descansa meia hora');
});
teste('guia de comps: refaz as notas de um elo com o que o tracker mostrou e deixa o resto como estava', async () => {
  const { Guia } = require('../src/guia'); const { guia } = require('../src/guia-motor'); const todas = require('../site-time/guia-base.json').guia; const base = { ...todas, em: Date.now() - 3 * 24 * 3600e3, comps: todas.comps.filter((c) => c.h.ouro !== undefined).slice(0, 3), pokes: { ...todas.pokes, ouro: { 6: 1, 248: 2 } } };
  const uso = Array.from({ length: 24 }, (_, i) => [[6, 9, 3, 248, 460, 149, 94, 65, 130, 143, 445, 392, 76, 208, 212, 254, 260, 323, 340, 376, 419, 464, 471, 2050][i], 500 - i * 10, 500]); const ranqueado = { get: () => ({ meta: { ouro: { em: 1, l: uso } } }), times: () => Object.fromEntries(['bronze', 'prata', 'ouro', 'platina', 'diamante', 'mestre', 'topo'].map((k) => [k, []])) };
  const criar = () => { let fala; return { on: (n, f) => { if (n === 'message') fala = f; }, postMessage: (m) => setTimeout(() => { let r; try { assert.equal(m.t, 'guia', 'o processo só atende o guia por este nome'); r = { id: m.id, r: guia(m) }; } catch (e) { r = { erro: e.message }; } fala(r); }, 0), terminate() {} }; }; const g = new Guia({ arquivo: arq('guia.json'), base, ranqueado, criar, folga: 0 });
  { const q = g.proximo(); assert.deepEqual([q.t, q.k, q.L], ['elo', 'ouro', 850], 'só o elo que tem leitura'); } assert.equal(await g.vez(), 'ouro'); const s = g.paraSite(); assert(s.em > base.em); for (const c of s.comps) { assert(Number.isFinite(c.h.ouro) && c.w.ouro >= 0 && c.w.ouro <= 100); assert.equal(c.h.bronze, base.comps.find((y) => y.i === c.i).h.bronze); } assert(Object.keys(s.pokes.ouro).length >= 24); assert.equal(g.proximo(), null, 'de novo só no dia seguinte'); { const am = Date.now() + 26 * 3600e3; assert.equal(g.proximo(am).k, 'ouro', 'todo dia refaz'); } assert(s.lutas > 400 * 3, `lutas ${s.lutas}`); assert(s.comps[0].nl >= 800, 'conta as lutas da comp');
  const { inicioDoDia } = require('../src/guia'); const de = (h, d = 10) => new Date(2027, 0, d, h).getTime(); assert.equal(inicioDoDia(de(4)), de(5, 9)); assert.equal(inicioDoDia(de(6)), de(5)); assert.equal(inicioDoDia(de(23)), de(5));
  { const g3 = new Guia({ arquivo: arq('guia.json'), base: { ...base, em: base.em + 1 }, ranqueado, criar, folga: 0 }); assert.equal(g3.proximo().k, 'ouro', 'edição nova do guia joga fora as notas das comps antigas'); } 
  const nova = [6, 9, 65, 94, 143]; const g2 = new Guia({ arquivo: arq('guia2.json'), base: { ...base, comps: base.comps.slice(0, 1), pokes: { ouro: { 6: 1 } } }, ranqueado: { ...ranqueado, times: () => ({ ...ranqueado.times(), ouro: Array.from({ length: 26 }, () => [1, nova]) }) }, criar, folga: 0 }); assert.equal(await g2.vez(), 'ouro'); const n = g2.paraSite().comps.find((c) => c.i === 1000); assert.deepEqual(n.t, nova); assert(n.n && n.c.length === 5 && n.pp.length === 5 && n.zo.length === 5 && n.z.length === 5 && Number.isFinite(n.h.ouro) && n.d.every((x) => x.length === 4), JSON.stringify(n)); assert(n.h.topo === undefined);
});
teste('times do servidor: junta quem existe, do teto mais alto para o mais baixo, sem repetir espécie nem passar do nível', async () => {
  const { Guia } = require('../src/guia'); const { guia, E, S } = require('../src/guia-motor'); const todas = require('../site-time/guia-base.json').guia; const base = { ...todas, em: Date.now(), servidor: undefined, comps: todas.comps.slice(0, 1), pokes: {} }; const sorte = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
  const ids = [6, 9, 3, 248, 460, 149, 94, 65, 130, 143, 445, 392, 76, 208, 212, 254, 260, 323, 340, 376, 419, 464, 471, 226, 423, 598, 124, 297]; const col = Object.fromEntries(['e', 'd', 'n', 'p', 's', 'q', 'i', 'z', 'a'].map((k) => [k, []])); for (let i = 0; i < 300; i++) { const v = { e: ids[i % ids.length], d: `Treinador${i % 9}`, n: 200 + Math.floor(sorte() * 2800), p: 1 + (i % 5), s: i % 7 === 0 ? 1 : 0, q: 1 + (i % 60) / 100, i: [1, 2, 3, 4, 5, 6].map(() => 1 + Math.floor(sorte() * 32)), z: i % 3, a: i % 11 ? 0 : [1, 500, Date.now()] }; for (const k in v) col[k].push(v[k]); }
  const lados = Array.from({ length: 160 }, (_, i) => ({ l: [0, 1, 2, 3, 4].map((j) => [ids[(i * 3 + j * 5) % ids.length], 300 + i * 15 + j * 10, 0, i % 2 ? 0 : 9000]), z: 2, v: i % 2, pontos: 900, contra: 800 })); const j = { eu: { n: 'Fulano', l: 1800, t: lados[90].l, z: [], v: 10, p: 20, c: 12, k: [1500, 40, 'mestre', 1, 2], r: Array.from({ length: 10 }, () => [1500, 1, ...lados[91].l.flatMap((x) => x.slice(0, 3))]) } };
  const ranqueado = { get: () => ({ meta: {}, j }), times: () => Object.fromEntries(['bronze', 'prata', 'ouro', 'platina', 'diamante', 'mestre', 'topo'].map((k) => [k, []])), lidos: () => ({ partidas: 900 }), lados: () => lados, provas: (l, m) => l.map((t) => (assert(t.length === 5), m === 3 ? [25, 560, 2000] : [0, 0, 0])) };
  const criar = () => { let fala; return { on: (n, f) => { if (n === 'message') fala = f; }, postMessage: (m) => setTimeout(() => { let r; try { assert.equal(m.t, 'guia'); r = { id: m.id, r: guia(m) }; } catch (e) { r = { erro: e.message }; } fala(r); }, 0), terminate() {} }; }; let cols = null;
  const g = new Guia({ arquivo: arq('guia-sv.json'), base, ranqueado, elenco: () => cols, criar, folga: 0, tetos: [2000, 1000], peso: 0.1 }); assert.equal(g.proximo(), null, 'sem o ranking ainda não monta'); cols = [col]; assert.equal(g.proximo().teto, 2000); assert.equal(await g.vez(), 2000); assert.equal(g.proximo().teto, 1000); assert.equal(await g.vez(), 1000); assert.equal(g.proximo(), null); assert.equal(g.andamento().feitas, 9); assert(g.andamento().hoje > 1000);
  const s = g.paraSite().servidor; assert.deepEqual(s.l.map((f) => f.teto), [2000, 1000], 'do mais alto para o mais baixo'); for (const f of s.l) { assert(f.t.length >= 4, `${f.t.length} times`); assert(f.t.every((x, i) => !i || x.x <= f.t[i - 1].x), 'o melhor primeiro'); for (const t of f.t) { assert.equal(new Set(t.m.map((m) => E.baseDe(m[0]))).size, 5); assert.equal(new Set(t.c).size, 5); assert(t.m.every((m) => m[1] <= f.teto + 5 && m[5].length === 6 && m[7])); assert(t.n >= 100 && t.x > 0); assert.deepEqual(t.r, [25, 560, 2000]); } } assert(s.l[0].t[0].x > s.l[1].t[0].x, 'mais nível, vence mais alto'); assert.equal(s.l[0].reais[0].n, 'Fulano'); assert(s.l[0].reais[0].x > 200); assert.equal(s.l[1].reais.length, 0);
  // no dia seguinte parte dos times de ontem e soma as lutas
  const ontem = JSON.stringify(s.l[0].t[0].m); g.g.get().faixas[2000].em -= 30 * 3600e3; const n0 = g.g.get().faixas[2000].t[0].n; assert.equal(await g.vez(), 2000); const de = g.paraSite().servidor.l[0]; assert(de.t.length >= 4); const mesmo = de.t.find((t) => JSON.stringify(t.m) === ontem); if (mesmo) assert(mesmo.n > n0); assert.equal(S.nivelReal(150), 150);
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
const comTime = (nome, especies, o = {}) => { const C = new Contas(arq(`${nome}c.json`)); C.ligar([{ id: 1, nome: 'A', perfil: 'conta1' }]); const l = especies.map((e, i) => ({ ...F(e, 900 + i), id: i + 1 })); C.aoVivo(1, VIVO({ pokemons: l })); C.timeDoJogo(1, l.slice(0, 5).map((x) => x.id), Object.fromEntries(l.slice(0, 5).map((x, i) => [x.id, i])), o); const p = new Pvp({ contas: () => C.todas(), infoDe: (x) => C.info(x), arquivo: arq(`${nome}p.json`), simulador: o.sim ?? SIM }); return { C, p, c: () => C.viva(1), l }; };
teste('PvP: as cinco posições são sempre dos seus mesmos cinco, sem repetir, e a primeira é a melhor', async () => {
  // um simulador de mentira que gosta de quem está nas primeiras casas
  const sim = { preparar() {}, avaliar: async (l, k) => l.map((t) => ({ s: k * (1 - t.reduce((a, b) => a + b, 0) / 150) })), fechar() {} }; const x = comTime('f1', [248, 6, 130, 94, 143, 149], { sim });
  const f = await x.p.verFormacoes(x.c(), { cfg: { ...require('../src/pvp-formacoes').CFG, partidas: 12, subidas: 2 } }); assert.equal(f.lista.length, 5); assert.equal(f.palpite, false); assert.equal(typeof f.hoje, 'number');
  for (const y of f.lista) { assert.deepEqual(y.time.map((t) => t.id).sort(), [1, 2, 3, 4, 5]); assert.equal(new Set(y.time.map((t) => t.casa)).size, 5); assert(y.time.every((t) => t.casa >= 0 && t.casa < 30)); assert(y.frase.length > 3); }
  assert.equal(new Set(f.lista.map((y) => y.time.map((t) => t.casa).join())).size, 5); assert(f.lista.every((y, i) => !i || f.lista[i - 1].chance >= y.chance)); assert(f.lista[0].chance >= f.hoje);
});
teste('PvP: o treino são times montados aqui, do porte do seu, sempre os mesmos, e nada vem de outro jogador', () => {
  const T = require('../src/treino'); const a = T.times(900, 60, 1); const b = T.times(900, 60, 1); assert.deepEqual(a, b); assert.notDeepEqual(a, T.times(900, 60, 2)); assert(a.every((g) => g.entradas.length === 5 && new Set(g.casas[0]).size === 5 && g.casas[0].every((k) => k >= 0 && k < 30)));
  const nv = a.flatMap((g) => g.entradas.map((e) => e.nivel)); const m = nv.reduce((x, y) => x + y, 0) / nv.length; assert(m > 600 && m < 1200, String(m));
  const src = path.join(__dirname, '..', 'src'); const t = fs.readdirSync(src).filter((x) => /^(pvp|treino|zmove)/.test(x) && x.endsWith('.js')).map((x) => fs.readFileSync(path.join(src, x), 'utf8')).join('\n'); assert(t.length > 5000);
  assert(!/pvp\.(partida|historico|perfil|ranking|fila)|oponente|guardarAdversario|viuPartida|perfil\.(ver|abrir)|consultas|ranking\./i.test(t), 'o PvP não pergunta nada ao jogo: só usa as partidas já guardadas');
});
teste('motor rápido: dá exatamente o mesmo resultado do original, luta por luta', () => {
  const usa = (f) => { const m = {}; new Function('self', 'window', 'module', fs.readFileSync(f, 'utf8'))(m, m, undefined); return m.PokeIdleMotor; }; const velho = usa(path.join(__dirname, 'motor-original.js')); const novo = usa(path.join(__dirname, '..', 'src', 'pvp-motor', 'js', 'motor.js'));
  const T = require('../src/treino'); const { bs } = banca(T.times(900, 60, 3)); const cx = T.sorteio(7); const solto = (l) => { const k = new Set(); while (k.size < 5) k.add(Math.floor(cx() * 30)); return l.map((u, i) => ({ ...u, casa: [...k][i] })); };
  const ver = (M2, a, b, k) => { const x = M2.lutar(a.map((u) => ({ ...u })), b.map((u) => ({ ...u })), k); return [x.venceuA, x.empate, x.ms, x.motivo, ...x.unidades.map((u) => [u.hp, u.est.dano, u.pos.cx, u.pos.cy])]; };
  for (let i = 0; i < 400; i++) { const a = solto(bs[i % bs.length]); const b = solto(bs[(i * 7 + 3) % bs.length]); assert.deepEqual(ver(novo, a, b, i * 97 + 1), ver(velho, a, b, i * 97 + 1), `luta ${i}`); }
});
const { Partidas, nivelReal } = require('../src/partidas'); const { Melhores } = require('../src/melhores');
const PART = (i, ids, venci = false, nivel = 500) => ({ em: new Date(Date.now() - i * 180e3).toISOString(), venci, ele: { pks: ids.map((id) => ({ id, nivel, shiny: 0 })) } });
teste('partidas: guarda espécie, nível de verdade e resultado, sem repetir e sem nick', () => {
  const { U } = M.carregar(); for (const n of [150, 470, 585, 2662, 14000]) assert(Math.abs(U.battleLevel(nivelReal(U.battleLevel(n))) - U.battleLevel(n)) <= 1, String(n)); assert(Math.abs(nivelReal(470) - 1890) < 25, 'a Jynx dele: nível 1.886 aparece como 470');
  const P2 = new Partidas(arq('part.json')); const l = [PART(1, [6, 9, 149, 248, 445]), PART(2, [6, 9, 149, 248, 445], true), PART(3, [6, 1e7]), PART(5e4, [6, 9, 149])]; assert.equal(P2.receber(1, l), 2, 'time que não dá para ler e partida velha ficam de fora'); assert.equal(P2.receber(1, l), 0); assert.equal(P2.vistas(1), 2); assert(!JSON.stringify(P2.g.get()).includes('nick'));
  P2.receber(1, Array.from({ length: 12 }, (_, i) => PART(10 + i, [448, 392, 212], false))); const r = P2.resumo(1); assert.equal(r.total, 14); assert.equal(r.vitorias, 1); assert.equal(r.comuns[0].vezes, 12); assert(r.duros.every((x) => x.vence === 0)); assert.equal(P2.resumo(9), null); assert.equal(P2.receber(2, null), 0);
});
teste('treino: usa os times que você enfrentou, e a prova não repete os da procura', () => {
  const T = require('../src/treino'); const reais = Array.from({ length: 20 }, (_, i) => [[6, 1000 + i, 1], [9, 2000, 0], [445, 1500, 0], [3248, 1700, 0], [149, 900, 0]]);
  const a = T.times(1500, 150, 1, reais); const b = T.times(1500, 150, 2, reais); const niveis = (l) => new Set(l.filter((x) => x.real).map((x) => x.entradas[0].nivel)); assert.equal(a.length, 150); assert.equal(a.filter((x) => x.real).length, 60); assert([...niveis(a)].every((n) => !niveis(b).has(n))); assert.deepEqual(T.times(1500, 150, 1, reais), a);
  assert(a.every((x) => x.entradas.length === x.casas[0].length && new Set(x.casas[0]).size === x.casas[0].length)); assert.equal(T.times(1500, 40, 1, reais.slice(0, 9)).filter((x) => x.real).length, 0, 'com poucas partidas fica só o montado'); assert(banca(a).bs.length === 300);
});
teste('PvP: de 30 em 30 minutos, e só refaz se o time mudou ou se há partidas novas', async () => {
  const x = comTime('h1', [248, 6, 130, 94, 143]); let feitas = 0; let vistas = 0; x.p.partidas = { times: () => [], vistas: () => vistas, resumo: () => null }; x.p.verFormacoes = async function (c) { feitas++; const r = { em: Date.now(), vistas, base: '1,2,3,4,5', as: this.assinatura(c), hoje: 0.4, lista: [{ chance: 0.6, time: [] }] }; this.de(c.id).formacoes = r; return r; };
  const t0 = Date.now(); const m = 60e3; const r = await x.p.rodarHora(x.c(), t0); assert(r.r && Math.abs(r.ganho - 0.2) < 1e-9); assert.equal(await x.p.rodarHora(x.c(), t0 + 20 * m), null, 'antes da hora não faz nada'); assert.deepEqual(await x.p.rodarHora(x.c(), t0 + 31 * m), { igual: true }); assert.equal(feitas, 1, 'nada mudou: não gasta o computador');
  vistas = 5; assert.deepEqual(await x.p.rodarHora(x.c(), t0 + 62 * m), { igual: true }, 'poucas partidas novas'); vistas = 12; assert((await x.p.rodarHora(x.c(), t0 + 93 * m)).r, 'partidas novas: refaz'); assert.equal(feitas, 2);
  x.C.aoVivo(1, VIVO({ pokemons: x.l.map((p) => ({ ...p, level: p.level * 2 })) })); assert((await x.p.rodarHora(x.c(), t0 + 200 * m)).r, 'subiu bastante: refaz'); assert.equal(feitas, 3); x.p.ocupado = { conta: 1 }; assert.equal(await x.p.rodarHora(x.c(), t0 + 900 * m), null);
});
const comMelhores = (o = {}) => {
  const f = (id, e, l, x = {}) => ({ ...F(e, l, x), id }); const time = [f(1, 130, 900), f(2, 94, 900), f(3, 143, 900)]; const pedidos = []; const avisos = []; const testados = []; const lim = { limGold: 50e6, limOrb: 20, margem: 20, avisoMercado: true, ...(o.cfg ?? {}) };
  const linha = (id, moeda, preco, lucro, margem, ficha, v = 'sim') => ({ id, moeda, preco, nome: ficha ? M.nomeDe(ficha.speciesId) : 'Item', ficha, vendedor: 'V', em: Date.now(), v, a: { justo: preco + lucro, lucro, margem } });
  const l = o.lista ?? [linha(1, 'gold', 40e6, 20e6, 50, f(11, 248, 902)), linha(2, 'gold', 60e6, 90e6, 150, f(12, 149, 900)), linha(3, 'orb', 21, 50, 200, f(13, 149, 901)), linha(4, 'orb', 20, 5, 25, null), linha(5, 'gold', 1e6, 1e5, 10, f(14, 10, 160)), linha(6, 'gold', 5e6, 0, 0, f(15, 149, 2000), 'nao')];
  const m = new Melhores({ ofertas: { lista: () => l }, config: () => lim, consultar: async (q) => { pedidos.push(q); if (o.erro) throw new Error('sem jogo'); return { linhas: [1, 2] }; }, receber: () => {}, avisar: (t) => avisos.push(t), contas: () => [{ id: 1, nome: 'A', nivel: 1000, gold: 45e6, orbs: 5, time, assinatura: 's' }], testar: async (id, ficha) => { testados.push(ficha.id); if (o.cede?.()) throw Object.assign(new Error('x'), { cedeu: true }); return { atual: 0.4, melhor: { chance: 0.5, media: 0.1, margem: 0.02, sai: 'Gengar' } }; } }); return { m, pedidos, avisos, testados, lim };
};
teste('melhores compras: nada acima do seu limite, para lucrar e para o time, e quem tem saldo', async () => {
  const x = comMelhores(); await x.m.vez(); const t = x.m.paraTela(); assert.deepEqual(t.lucro.map((y) => y.id), [1, 4], 'caro, ou com pouco lucro, fica de fora'); assert.deepEqual(t.time.map((y) => [y.id, y.conta, y.sai]), [[1, 1, 'Gengar']]); assert.deepEqual(x.testados, [11], 'nível acima do que a conta usa e fraco não são testados'); assert.deepEqual(t.lucro.map((y) => y.podem), [[1], []]);
  const tetos = x.pedidos.filter((q) => q.precoMax); assert.deepEqual(tetos.map((q) => [q.moeda, q.precoMax]), [['gold', 50e6], ['orb', 20]]); assert.equal(x.pedidos.length, 6); assert.equal(x.avisos.length, 1); assert.match(x.avisos[0], /^Para o time de A: Tyranitar Nv 902 por 40 mi coins\. No treino sobe de 40% para 50%\. E mais 2 em Vale a pena\?$/);
  await x.m.vez(); assert.equal(x.pedidos.length, 6, 'só de 15 em 15 minutos'); x.m.em -= 16 * 60e3; await x.m.vez(); assert.equal(x.pedidos.length, 12); assert.equal(x.avisos.length, 1, 'não avisa duas vezes do mesmo'); assert.deepEqual(x.testados, [11], 'não testa duas vezes');
});
teste('melhores compras: desligado não olha, erro não derruba, e o teste que cedeu a vez é retomado', async () => {
  const d = comMelhores({ cfg: { avisoMercado: false, limOrb: 0 } }); await d.m.vez(); assert.equal(d.pedidos.length, 0); await d.m.olhar(); assert(!d.pedidos.some((q) => q.moeda === 'orb')); assert.equal(d.avisos.length, 0, 'quem clicou já está olhando');
  const e = comMelhores({ erro: true }); await e.m.vez(); assert.equal(e.m.erro, 'sem jogo'); assert.equal(e.m.indo, false); await e.m.vez(); assert.equal(e.pedidos.length, 1, 'não insiste antes dos 15 minutos'); await assert.rejects(e.m.olhar(), /sem jogo/);
  let cede = true; const c = comMelhores({ cede: () => cede }); await c.m.vez(); assert.equal(c.m.paraTime().length, 0); cede = false; await c.m.vez(); assert.equal(c.m.paraTime().length, 1); assert.equal(c.pedidos.length, 6);
});
teste('PvP: se o seu time muda, as posições são refeitas sem esperar a hora; mudar só a casa não conta', () => {
  const x = comTime('m1', [248, 6, 130, 94, 143, 149]); const t = Date.now(); x.p.de(1).formacoes = { em: t, base: '1,2,3,4,5', as: 'x', lista: [] }; assert.equal(x.p.formacoesDe(x.c()).outro, false); assert(x.p.horaDe(x.c(), t + 1000).proxima > t + 1000);
  x.C.timeDoJogo(1, [5, 4, 3, 2, 1], { 1: 9, 2: 8, 3: 7, 4: 6, 5: 5 }); assert.equal(x.p.formacoesDe(x.c()).outro, false); x.C.timeDoJogo(1, [1, 2, 3, 4, 6], { 1: 0, 2: 1, 3: 2, 4: 3, 6: 4 }); assert.equal(x.p.formacoesDe(x.c()).outro, true); assert(x.p.horaDe(x.c(), t + 1000).proxima <= t + 1000);
});
teste('PvP: o que você pede passa na frente do que roda sozinho, e dois pedidos seus não se atropelam', async () => {
  const pend = []; const sim = { largado: false, preparar() { if (this.largado) throw Object.assign(new Error('x'), { cedeu: true }); }, largar() { this.largado = true; for (const f of pend.splice(0)) f(Object.assign(new Error('x'), { cedeu: true })); }, avaliar() { return new Promise((_, nao) => pend.push(nao)); }, fechar() {} };
  const p = new Pvp({ contas: () => [], arquivo: arq('pvpq.json'), simulador: sim }); const ordem = []; const fundo = p.comVez(1, 'fundo', async () => { sim.preparar(); await sim.avaliar(); ordem.push('nunca'); }, true).catch((err) => { ordem.push(err.cedeu ? 'cedeu' : 'erro'); });
  await assert.rejects(p.comVez(2, 'outro fundo', async () => {}, true), (e) => e.cedeu); let solta; const a = p.comVez(1, 'meu', async (prog) => { prog(0.5); ordem.push('a'); await new Promise((r) => { solta = r; }); ordem.push('fim a'); }); await fundo; await new Promise((r) => setTimeout(r, 250));
  await assert.rejects(p.comVez(1, 'meu', async () => {}), /Já estou calculando isso/); const b = p.comVez(1, 'outro meu', async () => { ordem.push('b'); }); await new Promise((r) => setTimeout(r, 250)); assert.deepEqual(ordem, ['cedeu', 'a']); solta(); await a; await b; assert.deepEqual(ordem, ['cedeu', 'a', 'fim a', 'b']); assert.equal(p.ocupado, null); assert.equal(sim.largado, false);
  p.time = () => [1, 2, 3].map((id) => ({ id, ficha: { level: 1, speciesId: 6 } })); p.verFormacoes = async () => { throw Object.assign(new Error('x'), { cedeu: true }); }; assert.deepEqual(await p.rodarHora({ id: 1 }), { cedeu: true }); assert.equal(p.de(1).hora, undefined, 'quem cedeu a vez é refeito logo depois');
});
teste('vale a pena?: avalia o que passou na tela, e o anúncio some depois de meia hora', () => {
  const p = mercado(); const O = new Ofertas({ precos: p, vendas: p.vendas }); const nome = (id) => ({ 1: 'Boss Token', 2: 'Fire Stone' })[id]; const justo = p.precosDe(F(130, 700, { nota: 4 })).gold.justo;
  O.receber(1, [{ id: 1, preco: Math.round(justo * 0.4), moeda: 'gold', ficha: { ...F(130, 700, { nota: 4 }), id: 9 } }, { id: 2, preco: Math.round(justo * 1.3), moeda: 'gold', ficha: { ...F(130, 700, { nota: 4 }), id: 10 } }, { id: 3, itemId: 2, preco: 10, moeda: 'gold' }, { id: 4, itemId: 99, preco: 10, moeda: 'gold' }, { id: 5, preco: 5, moeda: 'gold', estado: 'vendido', ficha: F(6, 9) }], nome);
  const v = new Map(O.lista().map((x) => [x.id, x.v])); assert.equal(v.size, 3); assert.notEqual(v.get(1), 'nao'); assert.equal(v.get(2), 'nao'); assert.equal(v.get(3), 'nao', 'pedra fica presa à conta'); O.m.get(1).em -= 31 * 60e3; O.cache = null; assert(!O.lista().some((x) => x.id === 1));
});
teste('radar: todas as regras, cinco por conta, sem repetir, com as pedras por último', () => {
  const b = Array.from({ length: 15 }, (_, i) => ({ id: `r${i}`, pedra: i > 11 })); let r = Buscas.repartir(b, [1, 2, 3, 4]); assert.deepEqual(r.contas.map((c) => c.buscas.length), [4, 4, 4, 3]); assert.deepEqual(r.contas.flatMap((c) => c.buscas).sort(), b.map((x) => x.id).sort()); assert.equal(r.sobra.length, 0);
  r = Buscas.repartir(b, [1, 2], { 2: [{ chave: 'r0' }, { chave: 'outra' }] }); assert(r.contas[1].buscas.includes('r0')); assert.deepEqual(r.contas.map((c) => c.buscas.length), [5, 4]); assert.equal(r.sobra.length, 6); assert(['r12', 'r13', 'r14'].every((x) => r.sobra.includes(x)));
  r = Buscas.repartir(b, [1, 2, 3], { 3: [{ chave: 'r1' }] }, [2, 3]); assert.deepEqual(r.contas.map((c) => [c.buscas.length, c.livres, c.semVip]), [[5, 0, false], [0, 0, true], [1, 0, true]]); assert.equal(r.sobra.length, 9, 'o Radar é do VIP'); assert.equal(Buscas.repartir(b, [1], {}, [1]).sobra.length, 15);
});
// Um mercado inventado em que se sabe o preço de verdade: shiny multiplica por nota, potência, nível e espécie
function mercadoDeRaros() {
  let s = 7; const ale = () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; const agora = Date.now(); const linhas = [];
  const vale = (x) => Math.exp(6 + (x.n - 6) * 1.2 + (x.p - 1) * 0.6 + Math.log(x.l / 100) * 0.35 + (x.e === 395 ? 0.5 : 0));
  for (let i = 0; i < 700; i++) { const x = { e: [395, 393, 6, 9, 3, 149, 248][i % 7], l: Math.round(50 * 60 ** ale()), n: 5.2 + ale() * 2, p: 1 + Math.floor(ale() * 3), q: 1.3, s: 1, z: 0, a: 0, r: 0 }; linhas.push({ ...x, id: `s${i}`, pid: 5000 + i, m: 'orb', v: Math.max(2, Math.round(vale(x) * Math.exp((ale() - 0.5) * 0.4))), em: agora - ale() * 10 * 864e5, iv: '16.16.16.16.16.16' }); }
  for (let i = 0; i < 700; i++) linhas.push({ id: `c${i}`, e: [395, 6, 9, 3][i % 4], l: 50 + i, n: 3.5 + ale(), p: 1, q: 1.2, s: 0, z: 0, a: 0, r: 0, m: i % 2 ? 'orb' : 'gold', v: i % 2 ? 5 : 3e7, em: agora - ale() * 10 * 864e5 });
  return { linhas, vale, agora };
}
teste('preço dos raros: shiny tem conta própria, acerta o que o mercado paga e não desaba em potência que nunca vendeu', () => {
  const { Precos } = require('../src/precos'); const { Vendas } = require('../src/vendas'); const { linhas, vale } = mercadoDeRaros();
  const V = new Vendas(arq('raros.txt')); for (const v of linhas) V.guardar({ ...v }); const P = new Precos({ vendas: V, historico: {}, arquivo: arq('nada.json'), config: () => ({}) });
  const erros = []; for (const l of [80, 400, 1500]) for (const n of [5.6, 6.4, 7]) for (const p of [1, 2, 3]) { const x = { e: 395, l, n, p, q: 1.3, s: 1, z: 0, a: 0, r: 0 }; erros.push(Math.abs(Math.log(P.preco(x, 'orb').justo / vale(x)))); }
  erros.sort((a, b) => a - b); assert(erros[13] < 0.15 && erros[26] < 0.6, `erro ${erros[13].toFixed(2)} e ${erros[26].toFixed(2)}`);
  const p = [1, 2, 3, 4, 5].map((k) => P.preco({ e: 395, l: 7000, n: 6.6 + k * 0.4, p: k, q: 1.4, s: 1, z: 0, a: 0, r: 0 }, 'orb')); for (let i = 1; i < 5; i++) assert(p[i].justo > p[i - 1].justo, 'mais potência vale mais'); assert(p[4].raro && p[4].confianca === 'baixa' && p[4].justo > 20 * p[0].justo / 4); assert(!p[0].raro);
  // anúncio abaixo da conta puxa o preço para baixo; anúncio caro não ensina nada
  const topo = { e: 395, l: 9000, n: 8, p: 3, q: 1.4, s: 1, z: 0, a: 0, r: 0 }; const sem = P.preco(topo, 'orb').justo; const an = (vezes) => { P.todosAnuncios = () => Array.from({ length: 40 }, (_, i) => ({ f: { id: 900 + i, speciesId: 395, level: 8000 + i * 20, quality: 1.4, potencia: 3, shiny: true, nota: 7.8 + i / 100, ivs: { hp: 16, atk: 16, def: 16, spAtk: 16, spDef: 16, speed: 16 }, refinoTotal: 0 }, preco: Math.round(sem * vezes), moeda: 'orb' })); P.mudou(); const r = P.preco(topo, 'orb').justo; P.todosAnuncios = null; P.mudou(); return r; };
  assert(an(0.3) < sem * 0.6); assert(Math.abs(Math.log(an(0.01) / sem)) < 0.05, 'anúncio absurdo é ignorado'); assert(Math.abs(Math.log(an(5) / sem)) < 0.02);
  // a venda do próprio Pokémon manda; a de mentira sai quando chega a de verdade
  const f = { id: 77, speciesId: 395, nome: 'Empoleon', level: 7000, quality: 1.4, potencia: 5, shiny: true, nota: 8.9, ivs: { hp: 16, atk: 16, def: 16, spAtk: 16, spDef: 16, speed: 16 }, refinoTotal: 0 };
  const antes = P.precosDe(f).orb.justo; V.dizer(f, 'orb', antes * 2); P.mudou(); const dito = P.precosDe(f).orb; assert(Math.abs(Math.log(dito.justo / (antes * 2))) < 0.25, `${antes} ${dito.justo}`); assert(dito.propria.dito && dito.propria.v === antes * 2);
  assert.equal(V.somar([{ id: 'real', bruto: antes * 3, moeda: 'orb', em: Date.now(), pokemonId: 77, ficha: f }]), 1); assert.equal(V.vendeu(77).v, antes * 3); assert(!V.ids.has('c:77'));
  assert.equal(P.precosDe({ ...f, shiny: true }).gold.justo, null, 'shiny não se vende em coins');
});
teste('preço: um igual ou melhor à venda por menos segura o valor; pior, dele mesmo ou em outra moeda não conta', () => {
  const { Precos } = require('../src/precos'); const { Vendas } = require('../src/vendas'); const { linhas } = mercadoDeRaros();
  const V = new Vendas(arq('raros2.txt')); for (const v of linhas) V.guardar({ ...v }); const P = new Precos({ vendas: V, historico: {}, arquivo: arq('nada.json'), config: () => ({}) });
  const alvo = { e: 395, l: 1000, n: 6.5, p: 2, q: 1.3, s: 1, z: 0, a: 0, r: 0, pid: 1 }; const livre = P.preco(alvo, 'orb').justo; const an = (o, preco, moeda = 'orb') => ({ f: { id: 2, speciesId: 395, level: 1100, nota: 6.6, potencia: 2, shiny: true, refinoTotal: 0, ...o }, preco, moeda });
  const com = (l) => { P.anuncios = () => l; return P.preco(alvo, 'orb'); }; const meio = Math.round(livre / 2);
  const x = com([an({}, meio)]); assert.equal(x.justo, meio); assert.equal(x.semTeto, livre); assert(x.baixo <= x.justo && x.logo <= x.justo && x.alto >= x.justo); assert.equal(x.teto.preco, meio);
  for (const o of [an({ id: 1 }, meio), an({ level: 500 }, meio), an({ nota: 6 }, meio), an({ potencia: 1 }, meio), an({ shiny: false }, meio), an({}, meio, 'gold'), an({}, livre * 2)]) assert.equal(com([o]).justo, livre);
});
teste('Tabela de preços: recentes até onde já se conhece, a volta completa uma vez por dia, e a do Pokémon aberto pelo número', async () => {
  const { Coleta, VOLTAS } = require('../src/coleta'); const pedidos = []; const cfg = { d: {}, get() { return this.d; }, mudar(f) { f(this.d); } }; const ja = new Set(); let n = 0;
  const C = new Coleta({ cfg, aoChegar: (l) => l.filter((x) => !ja.has(x.id) && ja.add(x.id)).length, consultas: { folga: async () => {}, lista: async (q) => { pedidos.push(q); return { linhas: q.pagina < 2 ? [{ id: `${q.soShiny}${q.soP5}${q.ordem}${q.pagina}${n}` }] : [], temMais: q.pagina < 1 }; } } });
  await C.vez(); assert.equal(cfg.d.coleta.fundo > 0, true); assert.equal(pedidos.length, VOLTAS.fundo.length * 2); assert(pedidos.every((q) => q.lista === 'vendas')); assert(pedidos[0].soShiny && pedidos[0].soP5 && pedidos[0].ordem === 'caros', 'começa pelo mais raro');
  pedidos.length = 0; await C.vez(); assert.equal(pedidos.length, 6); assert(cfg.d.coleta.recentes > 0); pedidos.length = 0; await C.vez(); assert.equal(pedidos.length, 0, 'nada a fazer');
  cfg.d.coleta.recentes = 0; await C.vez(); assert.equal(pedidos.length, 3, 'sem novidade, para na primeira página'); n++;
  pedidos.length = 0; const f = { id: 9, speciesId: 395, shiny: true, potencia: 5 }; await C.deUm(f, 'Empoleon'); assert.deepEqual(pedidos.map((q) => [q.pid ?? 0, q.busca ?? '', q.ordem ?? '']), [[9, '', ''], [0, 'Empoleon', ''], [0, 'Empoleon', 'caros']]); await C.deUm(f, 'Empoleon'); assert.equal(pedidos.length, 3, 'não repete em meia hora');
  cfg.d.coleta = {}; let vezes = 0; await C.vez(() => ++vezes < 4); assert.equal(cfg.d.coleta.fundo, undefined, 'parada no meio não conta como feita');
});
teste('planilha sem IVs: a linha é completada quando a mesma venda aparece na Tabela de preços', () => {
  const { Vendas } = require('../src/vendas'); const V = new Vendas(arq('completa.txt')); const em = Date.now() - 6e6; V.guardar({ id: 'p:1', e: 395, l: 500, n: 6, p: 1, q: 1.3, s: 1, z: 0, a: 0, r: 0, m: 'orb', v: 900, em });
  assert.equal(V.somar([{ id: 'z9', bruto: 900, moeda: 'orb', em, pokemonId: 31, ficha: { speciesId: 395, level: 500, nota: 6.01, quality: 1.31, potencia: 1, shiny: true, tmElemental: 'WATER', refinoTotal: 4, ivs: { hp: 1, atk: 2, def: 3, spAtk: 4, spDef: 5, speed: 6 } } }]), 0); const [v] = V.daEspecie(395); assert.equal(V.daEspecie(395).length, 1); assert.deepEqual([v.iv, v.z, v.r, v.pid], ['1.2.3.4.5.6', 1, 4, 31]); assert.equal(V.vendeu(31).v, 900);
});
teste('o que sai para o jogo: só as cinco consultas às listas públicas, e o programa não tem outro caminho', () => {
  const src = path.join(__dirname, '..', 'src'); const rede = /\bfetch\(|WebSocket|XMLHttpRequest|sendBeacon|EventSource|importScripts\(/; const arqs = fs.readdirSync(src).filter((x) => x.endsWith('.js'));
  for (const f of arqs.filter((x) => x !== 'escuta-pagina.js')) assert(!rede.test(fs.readFileSync(path.join(src, f), 'utf8')), f);
  const t = fs.readFileSync(path.join(src, 'escuta-pagina.js'), 'utf8'); assert.equal(t.match(/\.send\b/g).length, 1, 'um envio só'); assert(/ws\.send\(JSON\.stringify\(q\)\)/.test(t)); assert(!/prototype\.send|\bget\s*\(alvo|isTrusted|webdriver|\.click\(|dispatchEvent/.test(t));
  assert.deepEqual([...t.matchAll(/'((?:p5|shiny|ranking|market|team|pokemon|colecao|pvp|torre|hunt|auto|shop|casa|orbs|boss|xpshare)\.[a-zA-Z.]+)'/g)].map((x) => x[1]).filter((x) => !/\.lista$/.test(x)).sort(), ['market.historicoGlobal', 'market.listar', 'p5.listar', 'ranking.pedir', 'shiny.listar']);
  assert(!/team\.move|pokemon\.evoluir|colecao\.mover|revezarLigar|market\.(comprar|criar)|pvp\.(time\.|fila)/.test(arqs.map((x) => fs.readFileSync(path.join(src, x), 'utf8')).join('\n')), 'nada joga pela pessoa');
});
teste('o programa do Windows: sem Sniper, sem compra e sem nada que jogue; ranking, lives e /hunt continuam', () => {
  const dir = path.join(__dirname, '..', '..', 'src'); const arqs = []; (function ler(d) { for (const x of fs.readdirSync(d, { withFileTypes: true })) if (x.isDirectory()) { if (!['obj', 'bin', 'Central'].includes(x.name) || path.basename(d) === 'Modules') ler(path.join(d, x.name)); } else if (/\.(cs|js|xaml|csproj)$/.test(x.name)) arqs.push(path.join(d, x.name)); })(dir); const t = arqs.map((f) => fs.readFileSync(f, 'utf8')).join('\n');
  assert(!/market\.comprar|market\.criar|pvp\.time\.salvar|pvp\.fila|team\.move|pokemon\.evoluir|SniperEngine|PageMarketChannel|market-bridge/.test(t)); assert(!/button\.caido/.test(t), 'não clica nos Pokémon caídos'); const m = fs.readFileSync(path.join(dir, 'IdleDeck.App/Modules/ModuleHost.cs'), 'utf8'); for (const x of ['CentralModule', 'PvpModule', 'RankingModule', 'AutoModule', 'HuntModule', 'LivesModule']) assert(m.includes(x), x); assert(!m.includes('SniperModule'));
  assert(/LiveBonus/.test(fs.readFileSync(path.join(dir, 'IdleDeck.Core/Settings/AppSettings.cs'), 'utf8'))); for (const x of ['Modules/Hunt/hunt-page.js', 'Modules/Hunt/hunt-engine.js']) assert(!/\.send\(|\.click\(/.test(fs.readFileSync(path.join(dir, 'IdleDeck.App', x), 'utf8')), x);
});
teste('Sniper antigo: vira busca do Radar, sem repetir, sem pedra e com o preço que ainda dá lucro', async () => {
  const B = require('../src/buscas'); const regra = (tipo, nome, gold, orb, o = {}) => ({ tipo, nome, gold, orb, ...o });
  const l = B.deRegras([{ regras: [regra('Item', 'Bronze Boss Token', 60e6, 3), regra('Item', 'Boss Token', 5e6, 9), regra('Item', 'Leaf Stone', 5000, 0), regra('MinNota', 'x', 1e8, 38, { notaMin: 5.5 }), regra('AnyShiny', 'x', 0, 150), regra('AnyP5', 'x', 0, 0), regra('Pokemon', 'x', 40e6, 0, { especie: 248 }), regra('Outra', 'x', 1, 1)] }, null]);
  assert.deepEqual(l.map((b) => [b.tipo, b.nome, b.gold, b.orb, b.pedra]), [['item', 'Boss Token', 60e6, 9, false], ['item', 'Leaf Stone', 5000, 0, true], ['nota', 'Nota 5,5 ou mais', 1e8, 38, false], ['shiny', 'Qualquer shiny', 0, 150, false], ['pokemon', 'Tyranitar', 40e6, 0, false]]);
  assert.deepEqual(B.deRegras(undefined), []); const p = mercado(); const r = await p.testarBuscas(l); const t = new Map(r.lista.map((x) => [x.id, x]));
  assert.equal(t.get(l[1].id).estado, 'pedra'); const ty = t.get(l[4].id); assert(ty.vistas > 0 && ty.moedas.gold.vezes >= 0); assert.equal((await p.testarBuscas(l)), r, 'a mesma conta não é refeita');
  const s = t.get(l[0].id); if (s.moedas.gold.normal) assert(s.moedas.gold.teto < s.moedas.gold.normal);
});
teste('configuração: completa o que falta e guarda o que você mudou', () => {
  fs.writeFileSync(arq('cfg.json'), JSON.stringify({ a: { x: 5 } })); const c = abrir(arq('cfg.json'), { a: { x: 1, y: 2 }, b: 3 }); assert.deepEqual(c.get(), { a: { x: 5, y: 2 }, b: 3 }); c.mudar((v) => { v.b = 9; }); c.gravar(); assert.equal(JSON.parse(fs.readFileSync(arq('cfg.json'))).b, 9);
});

(async () => {
  let ok = 0; let ruins = 0;
  for (const [nome, fn] of testes.filter(([x]) => !process.env.SO || x.includes(process.env.SO))) { const t = Date.now(); try { await fn(); ok++; console.log('ok   ', nome, `${Date.now() - t} ms`); } catch (err) { ruins++; console.log('FALHA', nome, '\n     ', err.stack.split('\n').slice(0, 4).join('\n      ')); } }
  fs.rmSync(pasta, { recursive: true, force: true }); console.log(`${ok} passaram, ${ruins} falharam`); process.exit(ruins ? 1 : 0);
})();
