// Preços e lucro, sem ligação com o jogo: tudo sai das vendas da planilha que você baixa nele e das fichas que você cola.
//   - preço justo de qualquer Pokémon ou item;
//   - as buscas que valem a pena no Radar do RMT, testadas nas vendas que já aconteceram;
//   - por quanto anunciar.
const fs = require('fs');
const { EventEmitter } = require('events');
const N = require('./nucleo-mercado');
const A = require('./nucleo-analise');
const P = require('./nucleo-preco');
const R = require('./nucleo-raros');
const MODELO_VALE = 2 * 3600e3;
const J = require('./nota-jogo');
const { avaliarIvs, arranjo } = require('./nucleo-ficha');
const { nomeDe, especieDe, STATS } = require('./motor-pvp');
const { doTexto } = require('./contas');
const { lerPlanilha } = require('./importar');

const HORA = 3600e3;
const JANELA_DIAS = 7; // o teste das buscas usa até uma semana
const DIAS_NO_AR = 2; // diária de anúncio contada em cada revenda de Pokémons
const MIN_ACERTO = 0.75;
const MIN_VEZES = 6;
const TROCA = 0.3; // vendido por menos de 30% do que vale é troca combinada entre amigos, não oportunidade
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const comIvs = (f) => { const t = STATS.reduce((s, k) => s + (Number(f.ivs?.[k]) || 0), 0); return { ...N.deFicha(f), i: arranjo(f) ?? 0, t: t || undefined, pid: f.id || undefined }; };
const mistura = (a, b) => (a && b ? Math.max(2, Math.round(Math.sqrt(a * b))) : a ?? b);
const objeto = (v) => Object.fromEntries(STATS.map((k, i) => [k, Number(v[i])]));
const redondo = (x) => { if (!(x > 0)) return 0; if (x < 100) return Math.floor(x); const p = 10 ** (Math.floor(Math.log10(x)) - 1); return Math.floor(x / p) * p; }; // dois algarismos, para digitar fácil

class Precos extends EventEmitter {
  constructor({ vendas, historico, arquivo, config }) {
    super();
    Object.assign(this, { vendas, historico, config });
    // o que o MRdeck antigo comprou e vendeu: ajuda a ligar as compras em coins às vendas em gemas no quadro de lucro
    this.posicoes = [];
    try { this.posicoes = JSON.parse(fs.readFileSync(arquivo, 'utf8')).posicoes ?? []; } catch { /* sem versão antiga */ }
    this.versao = 0;
    this.ocupado = null;
  }
  cruzadas() { return this.posicoes.filter((p) => p.estado === 'vendido' && p.moeda === 'gold' && p.moedaVenda === 'orb' && p.cambio); }
  diarias() { return new Map(this.posicoes.filter((p) => p.pid && p.diarias).map((p) => [p.pid, p.diarias])); }

  importar(texto, nicks) {
    const r = lerPlanilha(texto, nicks);
    const novas = this.vendas.somarPlanilha(r.vendas);
    const minhas = this.historico.somarPlanilha(r.minhas);
    this.mudou();
    this.vendas.salvar(); this.historico.salvar();
    return { lidas: r.lidas, novas, minhas, leilao: r.leilao, puladas: r.puladas, desconhecidos: r.desconhecidos, de: r.de, ate: r.ate };
  }
  // Vendas ou anúncios novos: os vizinhos de cada preço entram na hora. O modelo do mercado inteiro, que é pesado e quase não se mexe com
  // algumas vendas a mais, só é refeito de 2 em 2 horas ou quando as vendas crescem 3%; o dos raros, que são poucos, é refeito sempre.
  mudou(tudo = false) { this.versao++; const m = this.cacheModelos; if (tudo || !m || Date.now() - m.feito > MODELO_VALE || this.vendas.total() > m.vendas * 1.03 || this.vendas.total() < m.vendas) this.cacheModelos = null; else m.raros = null; this.cacheAnalise = null; this.cacheMaior = null; this.cacheCambio = null; this.cacheOport = null; this.cacheItens = null; this.emit('mudou'); }

  cambio() { return (this.cacheCambio ??= { v: N.cambio(this.vendas.itens) }).v; }
  // "Agora" para as contas de preço: com a planilha parada, a venda de ontem ainda é a mais nova que se conhece
  agora() { const p = this.vendas.periodo(); return Math.min(Date.now(), Math.max(p.ate ?? 0, p.itensAte ?? 0) + HORA) || Date.now(); }
  modelos() {
    if (this.cacheModelos?.raros) return this.cacheModelos;
    const todas = [...this.vendas.porEspecie.values()].flat();
    const agora = this.agora();
    for (const v of todas) if (v.iv && v.i === undefined) v.i = arranjo({ speciesId: v.e, level: v.l, quality: v.q, potencia: v.p, shiny: !!v.s, ivs: objeto(v.iv.split('.')) }) ?? 0;
    const raros = R.ajustar(todas, agora, (this.todosAnuncios?.() ?? []).filter((a) => a.f?.ivs && (a.f.shiny || a.f.potencia >= 5)).map((a) => ({ ...comIvs(a.f), m: a.moeda, v: a.preco, em: agora })));
    if (this.cacheModelos) { this.cacheModelos.raros = raros; return this.cacheModelos; }
    return (this.cacheModelos = { gold: P.ajustar(todas, 'gold', agora), orb: P.ajustar(todas, 'orb', agora), raros, feito: Date.now(), vendas: this.vendas.total() });
  }
  // Shiny tem conta própria. No P5 em gemas a conta própria e a do mercado inteiro erram para lados diferentes: a média das duas foi a que menos errou.
  estimar(alvo, moeda, vendas, agora) {
    const M = this.modelos(); const g = R.grupoDe(alvo); const raro = g && M.raros[g] && moeda === 'orb' ? R.precificar(M.raros[g], alvo, moeda, agora) : null;
    if (raro && g === 'shiny') return raro;
    const c = M[moeda] ? P.precificar(M[moeda], alvo, vendas, agora) : N.estimar(alvo, vendas, moeda, agora);
    if (!raro || !c.justo) return raro ?? c;
    const forte = { nenhuma: 0, baixa: 1, media: 2, alta: 3 }; const x = Object.fromEntries(['justo', 'logo', 'baixo', 'alto'].map((k) => [k, mistura(c[k] ?? c.baixo, raro[k])]));
    if (raro.propria) Object.assign(x, { justo: raro.justo, logo: raro.logo, baixo: raro.baixo, alto: raro.alto });
    return { ...c, ...x, baixo: Math.min(x.baixo, x.justo), alto: Math.max(x.alto, x.justo), confianca: forte[raro.confianca] > forte[c.confianca] ? raro.confianca : c.confianca, raro: raro.raro, propria: raro.propria };
  }
  // O preço de agora: ninguém paga mais do que custa um igual ou melhor que está à venda neste momento
  preco(alvo, moeda, agora = this.agora()) {
    const x = this.estimar(alvo, moeda, this.vendas.daEspecie(alvo.e), agora); if (!x.justo) return x;
    let teto = null;
    for (const a of this.anuncios?.(alvo.e) ?? []) {
      if (a.moeda !== moeda || (alvo.pid && a.f.id === alvo.pid) || !(a.preco > 1) || (teto && a.preco >= teto.preco)) continue; const f = a.f;
      if (!!f.shiny !== !!alvo.s || (f.potencia || 1) < alvo.p || f.level < alvo.l * 0.97 || f.nota < alvo.n - 0.03 || (alvo.z && !f.tmElemental) || (alvo.a && !f.tmAoe) || (f.refinoTotal || 0) < (alvo.r || 0) - 2) continue;
      teto = { preco: a.preco, nivel: f.level, nota: f.nota };
    }
    if (!teto || teto.preco >= x.justo || teto.preco < x.justo * 0.2) return x; // por menos de um quinto, é troca combinada ou isca
    return { ...x, semTeto: x.justo, justo: teto.preco, logo: Math.min(x.logo ?? x.baixo, teto.preco), baixo: Math.min(x.baixo, teto.preco), alto: Math.max(teto.preco, Math.min(x.alto, Math.round(teto.preco * 1.1))), teto };
  }
  // O maior valor em coins que o mercado paga (99,9% das vendas saem por menos). Acima dele a conta em coins só estica uma reta onde ninguém
  // vende: em dezembro de 2026, nenhum dos 55 P5 vendidos acima do nível 4.000 saiu em coins, e a conta dava centenas de bilhões.
  maiorCoins() {
    return (this.cacheMaior ??= { v: (() => { const l = []; for (const vs of this.vendas.porEspecie.values()) for (const v of vs) if (v.m === 'gold') l.push(v.v); return l.length < 500 ? Infinity : l.sort((a, b) => a - b)[Math.floor(l.length * 0.999)]; })() }).v;
  }
  semCoins(gold, orb) { return gold.justo !== null && orb.justo !== null && gold.justo > this.maiorCoins(); }
  // Nas duas moedas, com o que sobra depois da taxa. Shiny só é vendido em gemas.
  precosDe(ficha) {
    const de = (m) => { const x = this.preco(comIvs(ficha), m); return { justo: x.justo, logo: x.logo ?? x.baixo, baixo: x.baixo, alto: x.alto, n: x.n, confianca: x.confianca, raro: x.raro || undefined, propria: x.propria || undefined, teto: x.teto, recebe: x.justo === null ? null : N.liquido(x.justo, m) }; };
    const nada = { justo: null, logo: null, baixo: null, alto: null, n: 0, confianca: 'nenhuma', recebe: null };
    const r = { gold: ficha.shiny ? nada : de('gold'), orb: de('orb') };
    if (this.semCoins(r.gold, r.orb)) r.gold = nada;
    r.melhor = this.melhorMoeda(r.gold, r.orb);
    return r;
  }
  melhorMoeda(gold, orb) {
    const c = this.cambio();
    if (gold.justo === null) return orb.justo === null ? null : 'orb';
    if (orb.justo === null || orb.justo < N.REGRAS_PADRAO.precoMinOrb || !c) return 'gold';
    return orb.recebe * c > gold.recebe * 1.1 ? 'orb' : 'gold'; // gemas só se render pelo menos 10% a mais: o câmbio balança
  }

  // Quanto vale um Pokémon: pela ficha colada (vale ela) ou pelos campos preenchidos à mão
  precificar({ texto, ...p }) {
    let ficha = null; let avisos = [];
    if (texto) { const x = doTexto(texto); ficha = x.ficha; avisos = x.avisos; p = { especie: ficha.speciesId, nivel: ficha.level, nota: ficha.nota, potencia: ficha.potencia, refino: ficha.refinoTotal, shiny: ficha.shiny, tmElemental: ficha.tmElemental, tmAoe: ficha.tmAoe, qualidade: ficha.quality, ivs: ficha.ivs, refinos: ficha.refino }; }
    const e = Number(p.especie);
    if (!especieDe(e)) throw new Error('Não encontrei esse Pokémon.');
    const vendas = this.vendas.daEspecie(e);
    const num = (v, min, max, padrao) => (v === '' || v === null || v === undefined || !Number.isFinite(Number(v)) ? padrao : Math.min(max, Math.max(min, Number(v))));
    const s = p.shiny ? 1 : 0;
    const notas = vendas.filter((v) => v.s === s).map((v) => v.n).sort((a, b) => a - b);
    const comum = notas.length >= 5 ? notas[notas.length >> 1] : s ? 5 : 3.6;
    const alvo = { e, l: Math.round(num(p.nivel, 1, 100000, 100)), n: num(p.nota, 0, 10, comum), p: Math.round(num(p.potencia, 1, 5, 1)), q: num(p.qualidade, 0.8, 1.8, 1.3), s, z: p.tmElemental ? 1 : 0, a: p.tmAoe ? 1 : 0, r: Math.round(num(p.refino, 0, 100, 0)) };
    const completos = p.ivs && STATS.every((k) => Number(p.ivs[k]) >= 1 && Number(p.ivs[k]) <= 32);
    const inteira = completos ? { speciesId: e, level: alvo.l, quality: num(p.qualidade, 0.8, 1.8, 1.4), potencia: alvo.p, shiny: !!s, nota: alvo.n, ivs: objeto(STATS.map((k) => p.ivs[k])), refino: p.refinos } : null;
    if (inteira) { alvo.i = arranjo(inteira); alvo.t = STATS.reduce((t, k) => t + inteira.ivs[k], 0); }
    if (ficha?.id) alvo.pid = ficha.id;
    const r = { ficha, avisos, especie: e, nome: nomeDe(e), alvo, vendas: vendas.length, cambio: this.cambio(), modelo: !!this.modelos().gold };
    for (const m of ['gold', 'orb']) { const x = this.preco(alvo, m); r[m] = { ...x, recebe: x.justo === null ? null : N.liquido(x.justo, m) }; }
    if (s || this.semCoins(r.gold, r.orb)) r.gold = { ...r.gold, justo: null, recebe: null, n: 0, exemplos: [] };
    const firme = { alta: 3, media: 2, baixa: 1 };
    const mm = s || r.gold.justo === null || (firme[r.orb.confianca] ?? 0) > (firme[r.gold.confianca] ?? 0) ? 'orb' : 'gold';
    const g = R.grupoDe(alvo); const proprio = g && mm === 'orb' ? this.modelos().raros[g] : null; const modelo = this.modelos()[mm]; const cheio = r[mm].semTeto ?? r[mm].justo;
    if (cheio && (proprio || modelo)) r.conta = { moeda: mm, de: proprio ? g : null, passos: proprio ? R.passos(proprio, alvo, mm, cheio) : P.passos(modelo, alvo, cheio), vendasComIv: (proprio ?? modelo).comIv, vendas: (proprio ?? modelo).n };
    if (inteira) r.variacoes = this.variacoes(inteira, mm);
    if (inteira) { const a = avaliarIvs(inteira); if (a) r.ivs = { ...a, ivs: inteira.ivs, lugar: Math.round((Math.exp(alvo.i ?? 0) - 1) * 1000) / 10 }; }
    r.apto = alvo.l >= J.APTO.nivel && (s || alvo.n >= J.APTO.nota);
    return r;
  }
  // O mesmo Pokémon (mesmos IVs e qualidade) com uma coisa diferente: quanto cada uma muda o preço
  variacoes(f, moeda) {
    const vale = (x) => { const g = { ...x, nota: J.notaDe(x) ?? x.nota }; const a = comIvs({ ...g, refinoTotal: g.refinoTotal ?? 0 }); delete a.pid; return { nota: g.nota, valor: this.estimar(a, moeda, this.vendas.daEspecie(a.e), this.agora()).justo }; };
    const puro = { ...f, id: undefined, refino: undefined, refinoTotal: 0 }; const nele = vale(puro); if (!nele.valor) return null;
    const linha = (k, nome, x, igual = false) => { const r = vale(x); return r.valor ? { k, nome, nota: r.nota, valor: r.valor, vezes: r.valor / nele.valor, igual } : null; };
    const l = [];
    for (const e of J.familia(f.speciesId).slice(0, 9)) l.push(linha('evolucao', nomeDe(e), { ...puro, speciesId: e }, e === f.speciesId));
    for (const n of [100, 500, 1000, 3000, 7000]) l.push(linha('nivel', `Nível ${n.toLocaleString('pt-BR')}`, { ...puro, level: n }));
    if (moeda === 'orb' || !f.shiny) for (const p of [1, 2, 3, 4, 5]) l.push(linha('potencia', `P${p}`, { ...puro, potencia: p }, p === (f.potencia || 1)));
    if (moeda === 'orb') for (const s of [false, true]) l.push(linha('shiny', s ? 'Shiny' : 'Comum', { ...puro, shiny: s }, s === !!f.shiny));
    return { moeda, lista: l.filter(Boolean) };
  }
  // Vale a pena comprar este anúncio, por este preço? (você cola a ficha do anúncio e diz o preço)
  valeComprar(ficha, moeda, preco) {
    const p = this.precosDe(ficha);
    const est = p[moeda];
    const cfg = { margemMin: 0, confiancaMin: 'baixa', diasAnuncio: DIAS_NO_AR };
    const oferta = { tipo: 'pokemon', preco, moeda };
    const paraN = (x) => ({ justo: x.justo, baixo: x.logo, confianca: x.confianca, n: x.n });
    const a = N.melhorSaida(N.analisar({ oferta, est: paraN(est), cfg }), moeda === 'gold' ? N.analisarGemas({ oferta, est: paraN(p.orb), cambio: this.cambio(), cfg }) : null);
    return { ...a, moeda, preco, justo: est.justo, confianca: est.confianca };
  }

  // ---- O que pôr no Radar do RMT ----
  // Para cada busca possível (espécie, nível e nota mínimos, P5 ou shiny, preço máximo) refaz as vendas guardadas: das que
  // entrariam na busca, quantas dariam lucro na revenda pelo preço para vender rápido, já com a taxa e as diárias?
  // Só passa a busca que deu lucro na maioria das vezes, nas duas metades do período.
  async oportunidades() {
    const c = this.config();
    const chave = [this.versao, c.margem, c.limGold, c.limOrb].join('|');
    if (this.cacheOport?.chave === chave) return this.cacheOport.r;
    if (this.fazendoOport) return this.fazendoOport;
    this.fazendoOport = this.calcularOport(c).then((r) => { this.cacheOport = { chave, r }; return r; }).finally(() => { this.fazendoOport = null; this.ocupado = null; this.emit('mudou'); });
    return this.fazendoOport;
  }
  async calcularOport(c) {
    const agora = this.agora();
    const de = agora - JANELA_DIAS * N.DIA_MS;
    const cambio = this.cambio();
    const margem = Math.max(0, Number(c.margem) || 0) / 100;
    const lim = { gold: Number(c.limGold) || Infinity, orb: Number(c.limOrb) || Infinity };
    const out = [];
    const modelos = this.modelos();
    let t0 = Date.now(); let feitas = 0;
    const especies = [...this.vendas.porEspecie].filter(([, v]) => v.length >= 12);
    const p = this.vendas.periodo();
    const dias = Math.max(0.25, Math.min(JANELA_DIAS, ((p.ate ?? agora) - Math.max(de, p.de ?? de)) / N.DIA_MS));
    this.ocupado = { nome: 'Testando as buscas nas vendas guardadas', pct: 0 };
    for (const [e, todas] of especies) {
      if (Date.now() - t0 > 40) { this.ocupado.pct = Math.round((feitas / especies.length) * 100); this.emit('mudou'); await espera(0); t0 = Date.now(); }
      feitas++;
      const vs = todas.filter((v) => v.em >= de && !v.z && !v.a).sort((x, y) => x.em - y.em);
      if (vs.length < 10 || !modelos.gold) continue;
      for (const moeda of ['gold', 'orb']) {
        const dessa = vs.filter((v) => v.m === moeda && v.v <= lim[moeda] && v.v >= 3);
        if (dessa.length < 8) continue;
        for (const v of dessa) this.revenda(v, todas, modelos, cambio);
        const melhor = this.melhorBusca(dessa.filter((v) => v._l > -Infinity), margem, dias);
        if (melhor) out.push({ tipo: 'pokemon', e, nome: nomeDe(e), moeda, ...melhor });
      }
    }
    // itens: o Radar pede o preço máximo por unidade. Pedra comprada fica presa à conta e não entra.
    const nomes = new Map();
    for (const v of this.vendas.itens) if (v.em >= de && !N.ehPedra(v.nome)) { const k = `${v.nome}|${v.m}`; const a = nomes.get(k); if (a) a.push(v); else nomes.set(k, [v]); }
    for (const [k, a] of nomes) {
      if (a.length < 20) continue;
      await espera(0);
      const [nome, moeda] = k.split('|');
      const vs = a.sort((x, y) => x.em - y.em).slice(-1500);
      const m = this.melhorBusca(this.revendaDoItem(nome, moeda, vs, lim[moeda]), margem, Math.max(0.25, Math.min(dias, (vs[vs.length - 1].em - vs[0].em) / N.DIA_MS)), true);
      if (m) out.push({ tipo: 'item', nome, moeda, ...m });
    }
    for (const x of out) x.porDiaCoins = x.lucro * x.porDia * (x.moeda === 'orb' ? cambio ?? 0 : 1);
    out.sort((a, b) => b.porDiaCoins - a.porDiaCoins);
    return { em: Date.now(), dias, cambio, lista: out.slice(0, 40), testadas: especies.length, vendas: p.pokemon + p.itens };
  }
  // Quanto teria sobrado comprando nesta venda e revendendo, só com o que se sabia antes dela. Anota em _l (lucro) e _em (moeda da revenda).
  revenda(v, todas, modelos, cambio) {
    const est = (m) => (modelos[m] ? this.estimar(v, m, todas, v.em - 1) : null);
    const x = est(v.m);
    v._em = v.m;
    if (!x?.justo || v.v < x.justo * TROCA) { v._l = -Infinity; return; }
    let recebe = x.logo ? N.liquido(x.logo, v.m) - (v.m === 'gold' ? DIAS_NO_AR * N.REGRAS_PADRAO.taxaDiaria : 0) : 0;
    if (v.m === 'gold' && cambio && !v.s) { const g = est('orb'); if (g?.logo >= 3 && (g.confianca === 'alta' || (g.confianca === 'media' && g.n >= 8))) { const r = N.liquido(g.logo, 'orb') * cambio - DIAS_NO_AR * N.REGRAS_PADRAO.taxaDiaria; if (r > recebe * 1.1) { recebe = r; v._em = 'orb'; } } }
    v._l = x.confianca === 'baixa' ? -Infinity : recebe - v.v;
  }
  revendaDoItem(nome, moeda, vs, limite) {
    const l = [];
    for (let i = 10; i < vs.length; i++) {
      const v = vs[i]; const un = v.v / v.q;
      if (un > limite || un < 2) continue;
      const est = N.estimarItem(nome, vs.slice(Math.max(0, i - 200), i), moeda, v.em);
      if (!est.baixo || un < est.justo * TROCA) continue;
      l.push({ v: un, q: v.q, em: v.em, l: 0, n: 0, p: 1, s: 0, _em: moeda, _l: N.liquido(Math.floor(est.baixo), moeda, N.regrasPara('item')) - un });
    }
    return l;
  }
  // Entre os mínimos e preços máximos possíveis, a busca que mais lucro somou sem errar demais
  melhorBusca(vs, margem, dias, item = false) {
    if (vs.length < MIN_VEZES) return null;
    const meio = vs[vs.length >> 1].em;
    let m = null;
    const tipos = item ? [{}] : [{}, { p5: 1 }, { s: 1 }];
    const niveis = item ? [0] : [50, 100, 200, 400, 800, 1500];
    const notas = item ? [0] : [3.5, 4, 4.5];
    for (const t of tipos) for (const l of niveis) for (const n of notas) {
      const s = vs.filter((v) => (item || (v.l >= l && v.n >= n)) && (t.p5 ? v.p >= 5 && !v.s : t.s ? v.s : item || (v.p < 5 && !v.s)));
      if (s.length < MIN_VEZES) continue;
      const por = [...s].sort((x, y) => x.v - y.v);
      let soma = 0; let custo = 0; let certos = 0; const lados = [0, 0]; let emGemas = 0;
      for (let i = 0; i < por.length; i++) {
        const v = por[i];
        soma += v._l; custo += v.v; certos += v._l > 0 ? 1 : 0; lados[v.em < meio ? 0 : 1] += v._l; emGemas += v._em === 'orb' ? 1 : 0;
        const k = i + 1;
        if (k < MIN_VEZES || por[i + 1]?.v === v.v) continue;
        if (soma <= 0 || lados[0] <= 0 || lados[1] <= 0 || certos / k < MIN_ACERTO || soma / custo < margem) continue;
        if (!m || soma > m.soma) m = { soma, max: v.v, vezes: k, certos, lucro: soma / k, retorno: soma / custo, custo: custo / k, porDia: k / dias, nivelMin: l, notaMin: n, p5: !!t.p5, shiny: !!t.s, vender: emGemas > k / 2 ? 'orb' : null, vendas: s.length };
      }
    }
    if (!m) return null;
    const max = redondo(m.max);
    return { ...m, max, quantos: Math.max(1, Math.min(5, Math.round(m.porDia))), soma: undefined };
  }

  // ---- As buscas que você já tinha: o que cada uma acharia, e com que preço máximo daria mais lucro ----
  async testarBuscas(lista) {
    const c = this.config();
    const chave = JSON.stringify([this.versao, c.margem, lista]);
    if (this.cacheBuscas?.chave === chave) return this.cacheBuscas.r;
    const agora = this.agora(); const per = this.vendas.periodo();
    const de = agora - JANELA_DIAS * N.DIA_MS;
    const r = { em: Date.now(), dias: Math.max(0.25, Math.min(JANELA_DIAS, ((per.ate ?? agora) - Math.max(de, per.de ?? de)) / N.DIA_MS)), lista: [] };
    const margem = Math.max(0, Number(c.margem) || 0) / 100;
    const modelos = this.modelos(); const cambio = this.cambio();
    for (const b of lista) { await espera(0); r.lista.push({ id: b.id, ...(await this.testarBusca(b, { de, agora, dias: r.dias, margem, modelos, cambio })) }); }
    this.cacheBuscas = { chave, r };
    return r;
  }
  async testarBusca(b, { de, agora, dias, margem, modelos, cambio }) {
    if (b.pedra) return { estado: 'pedra', moedas: {} };
    const moedas = {}; let vistas = 0;
    for (const m of ['gold', 'orb']) {
      let l; let normal = null; let teto = null; let menor = null;
      if (b.tipo === 'item') {
        const vs = this.vendas.itens.filter((v) => v.nome === b.nome && v.m === m && v.em >= de && v.q > 0).sort((x, y) => x.em - y.em).slice(-1500);
        vistas += vs.length;
        const est = N.estimarItem(b.nome, vs, m, agora);
        normal = est.n >= 3 ? Math.round(est.justo) : null;
        if (normal) teto = redondo(N.liquido(Math.floor(est.baixo), m, N.regrasPara('item')) / (1 + margem)) || null; // acima disso não sobra o lucro mínimo
        l = this.revendaDoItem(b.nome, m, vs, Infinity);
      } else {
        l = []; let t0 = Date.now();
        for (const [e, todas] of this.vendas.porEspecie) {
          if (b.especie && e !== b.especie) continue;
          for (const v of todas) {
            if (v.m !== m || v.em < de || v.z || v.a || v.v < 3) continue;
            if (b.tipo === 'p5' ? v.p < 5 || v.s : b.tipo === 'shiny' ? !v.s : b.tipo === 'nota' ? !(v.n >= b.notaMin) : false) continue;
            vistas++;
            this.revenda(v, todas, modelos, cambio);
            if (v._l > -Infinity) l.push(v);
            if (Date.now() - t0 > 40) { await espera(0); t0 = Date.now(); }
          }
        }
      }
      if (l.length >= 5) menor = [...l].sort((x, y) => x.v - y.v)[Math.floor(l.length * 0.05)].v;
      const dentro = l.filter((v) => v.v <= (b[m] || 0));
      const certos = dentro.filter((v) => v._l > 0).length;
      moedas[m] = { max: b[m] || null, normal, teto, noTeto: teto ? l.filter((v) => v.v <= teto).length : null, menor, vezes: dentro.length, certos, lucro: dentro.length ? dentro.reduce((s, v) => s + v._l, 0) / dentro.length : null, sugerido: this.melhorMax(l, margem, dias) };
    }
    const g = moedas.gold; const o = moedas.orb;
    const vezes = g.vezes + o.vezes; const certos = g.certos + o.certos;
    const estado = !vistas ? 'semvendas' : !vezes ? 'nada' : certos / vezes >= MIN_ACERTO ? 'bom' : 'fraco';
    return { estado, vistas, moedas, vezes, certos };
  }
  // Só o preço máximo: até onde subir sem passar a perder
  melhorMax(l, margem, dias) {
    const por = [...l].sort((a, b) => a.v - b.v);
    let m = null; let soma = 0; let custo = 0; let certos = 0;
    for (let i = 0; i < por.length; i++) {
      soma += por[i]._l; custo += por[i].v; certos += por[i]._l > 0 ? 1 : 0;
      const k = i + 1;
      if (k < MIN_VEZES || por[i + 1]?.v === por[i].v || soma <= 0 || certos / k < MIN_ACERTO || soma / custo < margem) continue;
      if (!m || soma > m.soma) m = { soma, max: redondo(por[i].v), vezes: k, certos, lucro: soma / k, porDia: k / dias };
    }
    return m && { ...m, soma: undefined };
  }

  // ---- Por quanto vender os itens ----
  itens() {
    if (this.cacheItens) return this.cacheItens;
    const agora = this.agora();
    const c = this.cambio();
    const nomes = [...new Set(this.vendas.itens.map((v) => v.nome))];
    const l = nomes.map((nome) => {
      const de = (m) => { const e = N.estimarItem(nome, this.vendas.itens, m, agora); const dia = this.vendas.itens.filter((v) => v.nome === nome && v.m === m && agora - v.em < N.DIA_MS).reduce((s, v) => s + v.q, 0); return { justo: e.justo === null ? null : Math.floor(e.justo), logo: e.baixo === null ? null : Math.floor(e.baixo), n: e.n, confianca: e.confianca, dia, recebe: e.justo === null ? null : N.liquido(Math.floor(e.justo), m, N.regrasPara('item')) }; };
      const gold = de('gold'); const orb = de('orb');
      if (N.ehPedra(nome) || orb.confianca === 'baixa') Object.assign(orb, { justo: null, logo: null, recebe: null }); // pedra em gemas é troca combinada: não é preço
      const temOrb = orb.justo >= N.REGRAS_PADRAO.precoMinOrb && orb.n >= 3;
      return { nome, pedra: N.ehPedra(nome), gold, orb, melhor: gold.justo === null ? (temOrb ? 'orb' : null) : temOrb && c && orb.recebe * c > gold.recebe * 1.1 ? 'orb' : 'gold' };
    }).filter((x) => x.gold.n + x.orb.n >= 3).sort((a, b) => b.gold.dia + b.orb.dia - a.gold.dia - a.orb.dia);
    return (this.cacheItens = l);
  }

  // ---- Monitor ----
  monitor() {
    if (this.cacheAnalise) return this.cacheAnalise;
    const agora = this.agora();
    const todas = [...this.vendas.porEspecie.values()].flat();
    const nome = (x) => ({ ...x, nome: nomeDe(x.e) });
    const dia = todas.filter((v) => agora - v.em < N.DIA_MS);
    const antiga = todas.reduce((m, v) => Math.min(m, v.em), agora);
    return (this.cacheAnalise = {
      itens: A.itens({ pisos: new Map(), nomes: new Map(), vendas: this.vendas.itens, historico: {}, agora }),
      especies: { gold: A.especies(this.vendas.porEspecie, agora, 'gold').slice(0, 60).map(nome), orb: A.especies(this.vendas.porEspecie, agora, 'orb').slice(0, 60).map(nome) },
      nivel: { gold: { pesos: A.pesos(todas, 'gold'), faixas: A.faixasGerais(this.vendas.porEspecie, 'gold') }, orb: { pesos: A.pesos(todas, 'orb'), faixas: A.faixasGerais(this.vendas.porEspecie, 'orb') } },
      vendasDia: { gold: dia.filter((v) => v.m === 'gold').length, orb: dia.filter((v) => v.m === 'orb').length }, horas: (agora - antiga) / HORA, total: todas.length, cambio: this.cambio(),
    });
  }
  nivelDe(especie) {
    if (!especieDe(especie)) throw new Error('Não encontrei esse Pokémon.');
    const v = this.vendas.daEspecie(especie);
    const de = (m) => ({ faixas: A.faixasDaEspecie(v, m), pesos: A.pesos(v, m, { especie: Number(especie), minimo: 25 }) });
    return { e: Number(especie), nome: nomeDe(especie), n: v.length, gold: de('gold'), orb: de('orb') };
  }
}

module.exports = { Precos, redondo };
