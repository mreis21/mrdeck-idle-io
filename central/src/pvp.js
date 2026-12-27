// PvP: simula o time que você montou aqui contra os times adversários guardados e diz a posição, as trocas e as formações.
// Não fala com o jogo: seu time vem das fichas que você colou, e os adversários, do seu histórico guardado, das fichas deles
// coladas por você ou, para quem está começando, de times montados com os Pokémon mais comuns do Ranqueado.
const { EventEmitter } = require('events');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { Worker } = require('worker_threads');
const { carregar, entrada, unidades, nomeDe } = require('./motor-pvp');
const { METODOS } = require('./pvp-forca');
const { avaliarIvs } = require('./nucleo-ficha');
const CAMPO = require('./campo-notas');

const MIN_ADVERSARIOS = 8;
const MAX_ADVERSARIOS = 80;
const MAX_BUSCA = 100; // muitos times com poucas lutas cada: a luta é quase sempre decidida pelos times, não pela sorte
const MAX_PROVA = 60;
const MAX_RIVAIS = 8; // os que você mais enfrenta, com posição própria calculada
const REGRAS = '2026-12-27';
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

// Reparte as lutas entre poucos processos (no máximo 3, para sobrar computador para as 4 contas)
class Simulador {
  constructor(n = Math.max(1, Math.min(3, Math.floor(os.cpus().length / 2)))) {
    this.n = n;
    this.ws = [];
    this.pend = new Map();
    this.id = 0;
  }
  abrir() {
    if (this.ws.length) return;
    const arq = path.join(__dirname, 'pvp-trabalho.js');
    for (let i = 0; i < this.n; i++) {
      const w = new Worker(arq);
      w.on('message', (m) => { const p = this.pend.get(m.id); if (!p) return; this.pend.delete(m.id); if (m.erro) p.falha(new Error(m.erro)); else p.ok(m.r); });
      w.on('error', (err) => { for (const p of this.pend.values()) p.falha(err); this.pend.clear(); this.ws = []; });
      w.unref();
      this.ws.push(w);
    }
  }
  preparar(base, bs) { this.abrir(); for (const w of this.ws) w.postMessage({ t: 'preparar', base, bs }); }
  async avaliar(cands, n, inicio = 0, placar = false, times = false, bs = null) { // bs: adversários só desta pergunta, sem mexer nos que já estão preparados
    this.abrir();
    const partes = this.ws.map((_, i) => cands.filter((_c, j) => j % this.ws.length === i));
    const rs = await Promise.all(partes.map((p, i) => (p.length ? new Promise((ok, falha) => { const id = ++this.id; this.pend.set(id, { ok, falha }); this.ws[i].postMessage({ t: 'avaliar', id, cands: p, n, inicio, placar, times, ...(bs ? { bs } : {}) }); }) : [])));
    return cands.map((_, j) => rs[j % this.ws.length][Math.floor(j / this.ws.length)]);
  }
  fechar() { for (const w of this.ws) w.terminate(); this.ws = []; }
}

const espelhar = (casas) => { const { T } = carregar(); return casas.map((k) => { const q = T.CASAS[k]; const f = T.FILEIRAS[q.fileira]; return T.CASAS.findIndex((x) => x.fileira === q.fileira && x.cx === f.de + f.ate - q.cx); }); };

// Os mesmos times, cada um tantas vezes quanto pesa. Com a posição de verdade (a da partida) usa ela; sem, a provável e a espelhada.
// Embaralha sempre do mesmo jeito, para as primeiras lutas já pegarem um pouco de cada time. `dono[i]` diz de quem é a unidade i.
function banca(grupos) {
  const { U, T } = carregar();
  const l = [];
  grupos.forEach((g, i) => {
    let casas = g.casas;
    if (!casas?.length) { const c = T.posicionar(g.entradas.map(() => null), g.entradas.map((e) => U.baseStats(e))); casas = [c, espelhar(c)]; }
    const us = [casas[0], casas[1] ?? casas[0]].map((c) => unidades(g.entradas, c));
    for (let k = 0; k < g.copias; k++) for (const u of us) l.push([u, i]);
  });
  let s = 20261224;
  for (let i = l.length - 1; i > 0; i--) { s = (Math.imul(s, 1103515245) + 12345) >>> 0; const j = s % (i + 1); [l[i], l[j]] = [l[j], l[i]]; }
  return { bs: l.map((x) => x[0]), dono: l.map((x) => x[1]) };
}
// Posições bem diferentes da de hoje: a natural pelo papel de cada um, as espelhadas e 40 sorteadas (novas a cada conferência)
function variadas(entradas, casas) {
  const { U, T } = carregar();
  const natural = T.posicionar(entradas.map(() => null), entradas.map((e) => U.baseStats(e)));
  const out = [espelhar(casas), natural, espelhar(natural)];
  while (out.length < 43) { const x = new Set(); while (x.size < casas.length) x.add(Math.floor(Math.random() * 30)); out.push([...x]); }
  return out;
}
// Sobe a ladeira a partir de uma posição: testa todas as vizinhas (um para uma casa livre, ou dois trocando), afunila e anda enquanto melhorar
async function subir(de, avaliar, vizinhos, semente, rodadas = 4) {
  let atual = de;
  for (let r = 0; r < rodadas; r++) {
    const ini = semente + r * 1e5;
    let l = vizinhos(atual);
    for (const [n, fica] of [[40, 14], [160, 4]]) { const rs = await avaliar(l, n, ini, false); l = l.map((x, k) => [rs[k].s, x]).sort((a, b) => b[0] - a[0]).slice(0, fica).map((x) => x[1]); }
    const rs = await avaliar([atual, ...l], 600, ini + 5e4, true);
    let m = 1; for (let k = 2; k < rs.length; k++) if (rs[k].s > rs[m].s) m = k;
    const d = diferenca(rs[0].pl, rs[m].pl);
    if (d.media <= d.margem * 0.6) break; // quem decide de verdade é a conferência no fim
    atual = l[m - 1];
  }
  return atual;
}
const margemDe = (pl) => { const n = pl.length; const m = pl.reduce((s, v) => s + v, 0) / n; return 1.96 * Math.sqrt(Math.max(1e-9, m * (1 - m)) / n); };
function diferenca(a, b) { let s = 0; let s2 = 0; const n = a.length; for (let i = 0; i < n; i++) { const d = b[i] - a[i]; s += d; s2 += d * d; } const m = s / n; return { media: m, margem: 1.96 * Math.sqrt(Math.max(0, s2 / n - m * m) / n) }; }

class Pvp extends EventEmitter {
  // infoDe(id) -> { time: [ids], casas: { id: casa }, regras }: o time que você montou no programa
  constructor({ contas, infoDe, arquivo, rotulo = (id) => `Conta ${id}`, simulador = new Simulador() }) {
    super();
    Object.assign(this, { contas, arquivo, rotulo, simulador });
    this.info = { get: (id) => { try { return infoDe(id); } catch { return null; } }, has: (id) => !!this.info.get(id) };
    this.dados = {};
    try { this.dados = JSON.parse(fs.readFileSync(arquivo, 'utf8')) || {}; } catch { /* primeira vez */ }
    this.analises = new Map();
    this.ocupado = null;
    for (const [id, d] of Object.entries(this.dados)) if (/^\d+$/.test(id)) {
      // contas feitas com as regras de antes de 27/12/2026 (alcance e alvo mudaram): os resultados ficam, as contas são refeitas
      if (d?.regras !== REGRAS) { for (const k of ['analise', 'forca', 'rodizio', 'ideal', 'rivais', 'boas', 'zmoves', 'formacoes', 'voltar', 'verificado', 'fitas', 'diario', 'ultimo']) delete d[k]; d.regras = REGRAS; }
      if (d?.analise) this.analises.set(Number(id), d.analise);
    }
  }
  // A última análise fica guardada: não some quando chega partida nova nem quando o programa fecha
  guardarAnalise(id, r) { this.analises.set(id, r); this.de(id).analise = r; this.salvar(); }
  // Você usou a posição sugerida: a chance de hoje passa a ser a dela
  posicaoAplicada(id, casas) {
    const a = this.analises.get(id);
    if (a?.posicao) this.guardarAnalise(id, { ...a, casas, atual: a.atual && { ...a.atual, chance: a.posicao.depois }, posicao: { ...a.posicao, melhorou: false, mudancas: [] } });
  }
  analiseDe(c) {
    const a = this.analises.get(c.id);
    if (!a) return null;
    const ids = (this.time(c) ?? []).map((x) => x.id).sort().join();
    if (!ids || (a.time && a.time !== ids)) return null; // o time mudou: a conta não vale mais
    return { ...a, moveu: !!a.casas && a.casas !== this.chaveCasas(c) };
  }
  chaveCasas(c) { return (this.time(c) ?? []).map((x) => `${x.id}:${x.casa}`).sort().join(); }
  // Vitórias e pontos por período: hoje, 7 e 30 dias
  resultados(id) {
    const inicio = (menos) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - menos); return d.getTime(); };
    const ps = this.partidas(id);
    return [['Hoje', 0], ['Últimos 7 dias', 6], ['Últimos 30 dias', 29]].map(([nome, menos]) => { const x = ps.filter((p) => p.em >= inicio(menos)); return { nome, partidas: x.length, vitorias: x.filter((p) => p.venci).length, pontos: x.reduce((s, p) => s + (Number(p.delta) || 0), 0) }; });
  }
  de(id) { return (this.dados[id] ??= { partidas: {}, regras: REGRAS }); }
  salvar() { try { fs.writeFileSync(`${this.arquivo}.tmp`, JSON.stringify(this.dados)); fs.renameSync(`${this.arquivo}.tmp`, this.arquivo); } catch (err) { console.error('não foi possível salvar o PvP:', err.message); } }




  // Seu time, com as fichas que você colou
  time(c) {
    const m = this.info.get(c.id);
    if (!m) return null;
    const bolsa = new Map((c.estado?.pokemons ?? []).map((p) => [p.id, p]));
    return (m.time ?? []).filter((id) => bolsa.has(id)).map((id) => ({ id, casa: Number(m.casas?.[id] ?? 0), ficha: bolsa.get(id), entrada: entrada(bolsa.get(id)), anuncio: null, luta: true }));
  }
  partidas(id) { return Object.values(this.de(id).partidas).sort((a, b) => b.em - a.em); }
  // Cada adversário uma vez, com o placar contra ele, o time mais novo e as posições em que ele começou
  grupos(id) {
    const m = new Map();
    const agora = Date.now();
    for (const p of this.partidas(id)) {
      let g = m.get(p.nick);
      if (!g) m.set(p.nick, g = { nick: p.nick, pontos: p.pontos, venci: p.venci, meus: p.meus, em: p.em, partidas: 0, vitorias: 0, peso: 0, time: null, casas: [] });
      g.partidas++;
      if (p.venci) g.vitorias++;
      g.peso += 0.5 ** ((agora - p.em) / 1728e5); // metade do peso a cada dois dias
      if (p.time.length < 3) continue;
      if (!g.time) { g.time = p.time; g.sig = p.time.map((x) => x.id ?? x.speciesId).join(); }
      if (p.casas && g.casas.length < 2 && p.time.map((x) => x.id ?? x.speciesId).join() === g.sig && !g.casas.some((c) => c.join() === p.casas.join())) g.casas.push(p.casas);
    }
    return [...m.values()];
  }
  // Os times conhecidos desta conta, os que você colou à mão e, se ainda forem poucos, os das outras contas e os times comuns
  comTime(id) {
    const chave = `${id}:${this.versao ?? 0}`;
    if (this.cacheTimes?.chave === chave && Date.now() - this.cacheTimes.em < 60e3) return this.cacheTimes.l;
    const meus = this.vistos(id);
    const colados = this.colados();
    const l = [...colados, ...meus.filter((g) => !colados.some((x) => x.nick === g.nick))];
    if (l.length < 24) {
      const tem = new Set(l.map((g) => g.nick));
      for (const k of Object.keys(this.dados).map(Number).filter((k) => k && k !== Number(id))) for (const g of this.vistos(k)) if (!tem.has(g.nick)) { tem.add(g.nick); l.push({ ...g, partidas: 0, vitorias: 0 }); }
    }
    if (l.length < MIN_ADVERSARIOS) l.push(...this.comuns(id));
    this.cacheTimes = { chave, em: Date.now(), l };
    return l;
  }
  mudouTimes() { this.versao = (this.versao ?? 0) + 1; }
  // Para quem não tem histórico: doze times com os Pokémon que mais aparecem no Ranqueado (dezembro de 2026), no nível do seu time
  comuns(id) {
    const c = this.contas().find((x) => x.id === Number(id));
    const es = c ? (this.time(c) ?? []).map((x) => x.entrada).filter(Boolean) : [];
    const nivel = es.length ? Math.round(es.reduce((s, e) => s + e.nivel, 0) / es.length) : 1000;
    const todos = CAMPO.map(([especie, potencia, qualidade, shiny, ivs, z, fisico, aoe]) => ({ uid: null, especie, nivel, potencia, qualidade, shiny: !!shiny, ivs: ivs.split('.').map(Number), refino: [0, 0, 0, 0, 0, 0], zmove: z || null, zInicial: false, fisico: !!fisico, aoe: !!aoe }));
    return Array.from({ length: 12 }, (_, i) => {
      const entradas = [];
      for (let k = 0; entradas.length < 5 && k < todos.length; k++) { const e = todos[(i * 7 + k * 11) % todos.length]; if (!entradas.some((x) => x.especie === e.especie)) entradas.push(e); }
      return { nick: `Time comum ${i + 1}`, comum: true, pontos: null, venci: null, meus: null, em: 0, partidas: 0, vitorias: 0, peso: 1, time: null, casas: [], sig: `comum${i}:${nivel}`, entradas, copias: 1 };
    });
  }
  vistos(id) {
    return this.grupos(id).filter((g) => g.time).map((g) => {
      const entradas = g.time.map(entrada);
      return { ...g, entradas: entradas.filter(Boolean), casas: entradas.every(Boolean) ? g.casas : [], copias: Math.max(1, Math.min(3, Math.round(g.peso))) };
    }).filter((g) => g.entradas.length >= 3);
  }
  timesAdversarios(id) { return this.comTime(id).slice(0, MAX_ADVERSARIOS); }
  // Os times para procurar a posição e os times para conferir. Quem confere não participa da busca: assim a melhora vale para
  // adversário novo, e não só para os que já passaram. Quem você enfrenta sempre entra nos dois.
  repartir(id) {
    const l = this.comTime(id).slice(0, MAX_BUSCA + MAX_PROVA);
    if (l.length < 24) return { busca: l, prova: l, separado: false };
    const prova = l.filter((g, i) => i % 3 === 2 || g.partidas >= 4 || g.colado);
    return { busca: l.filter((g, i) => i % 3 !== 2 || g.partidas >= 4 || g.colado).slice(0, MAX_BUSCA), prova: prova.slice(0, MAX_PROVA), separado: true };
  }

  // Pedido seu não falha porque a conferência automática está rodando: espera ela acabar, e ela não começa outra na sua frente
  async quandoDer() {
    this.esperando = (this.esperando ?? 0) + 1;
    try {
      const limite = Date.now() + 5 * 60e3;
      while (this.ocupado) { if (Date.now() > limite) throw new Error('Ainda estou calculando outra coisa. Tente de novo daqui a pouco.'); await espera(200); }
    } finally { this.esperando--; }
  }
  async comVez(id, nome, fn) {
    if (this.ocupado) throw new Error('Já estou calculando. Espere terminar.');
    this.ocupado = { conta: id, nome, pct: 0 };
    this.emit('mudou');
    try { return await fn((pct) => { this.ocupado.pct = Math.round(pct * 100); this.emit('mudou'); }); } finally { this.ocupado = null; this.emit('mudou'); }
  }

  // A análise: chance de hoje, melhor posição, trocas com o que há na conta e avisos.
  // `leve` é a conferência de rotina: procura perto da posição de agora e aproveita as trocas da última análise completa.
  async analisar(c, { leve = false } = {}) {
    return this.comVez(c.id, leve ? 'Conferindo a posição do seu time' : 'Analisando seu time', async (prog) => {
      const time = this.time(c);
      if (!time) throw new Error('Monte primeiro o time desta conta.');
      const advs = this.timesAdversarios(c.id);
      const avisos = [];
      const luta = time.filter((x) => x.luta && x.entrada);
      const ids = time.map((x) => x.id).sort().join();
      const passada = this.analises.get(c.id);
      const r = { em: Date.now(), time: ids, casas: this.chaveCasas(c), fase: advs.length < MIN_ADVERSARIOS ? 'coletando' : 'recomendando', adversarios: advs.length, reais: advs.filter((g) => g.casas.length).length, minimo: MIN_ADVERSARIOS, avisos, atual: null, posicao: null, trocas: leve && passada?.time === ids ? passada.trocas ?? [] : [], confrontos: [], acerto: null, cheio: null };
      if (!luta.length || !advs.length) { this.guardarAnalise(c.id, r); return r; }
      const geral = banca(advs);
      const base = unidades(luta.map((x) => x.entrada), luta.map((x) => x.casa));
      const casas = luta.map((x) => x.casa);
      this.simulador.preparar(base, geral.bs);
      const N = geral.bs.length * Math.max(4, Math.ceil((leve ? 1200 : 2400) / geral.bs.length));
      const [hoje] = await this.simulador.avaliar([casas], N, 0, true);
      r.atual = { chance: hoje.s / N, margem: margemDe(hoje.pl) };
      const soma = advs.map(() => [0, 0]);
      hoje.pl.forEach((v, k) => { const x = soma[geral.dono[k % geral.bs.length]]; x[0] += v; x[1]++; });
      r.confrontos = advs.map((a, i) => ({ nick: a.nick, pontos: a.pontos, venci: a.venci, meus: a.meus, partidas: a.partidas, vitorias: a.vitorias, real: a.casas.length > 0, chance: soma[i][0] / soma[i][1], time: a.entradas.map((e) => ({ nome: nomeDe(e.especie), especie: e.especie, nivel: e.nivel, shiny: e.shiny })) }));
      const comp = r.confrontos.filter((x) => x.partidas > 0 && x.venci !== null && (x.meus === null || x.meus === luta.length)); // só compara com partidas em que você lutou com o mesmo número de Pokémon
      if (comp.length) r.acerto = { certos: comp.filter((x) => (x.chance >= 0.5) === x.venci).length, de: comp.length };
      prog(0.05);

      // Melhor posição: procura contra uns times e confere contra outros
      const { BP } = carregar();
      const rep = this.repartir(c.id);
      this.simulador.preparar(base, banca(rep.busca).bs);
      // Vários pontos de partida: a melhor conhecida, a natural do time e umas bem diferentes. As boas ficam guardadas, então
      // cada conferência continua de onde a outra parou em vez de começar do zero.
      const av = (l, n, ini, placar) => this.simulador.avaliar(l.map((x) => [...x]), n, ini, placar);
      const melhores = async (l, n, ini, fica) => { const rs = await av(l, n, ini, false); return l.map((x, k) => [rs[k].s, x]).sort((a, b) => b[0] - a[0]).slice(0, fica).map((x) => x[1]); };
      const conhecidas = this.boas(c.id, luta, [casas]);
      const [melhorAte] = await melhores(conhecidas, 400, 5e8, 1);
      const novas0 = await melhores(variadas(luta.map((x) => x.entrada), casas), 120, 5.1e8, leve ? 2 : 4);
      const partidas = [melhorAte, ...novas0];
      const achadas = [];
      for (const [i, de] of partidas.entries()) { achadas.push(await subir(de, av, BP.vizinhos, 1e6 * (i + 1) + Math.floor(Math.random() * 1000) * 1e7)); prog(0.05 + 0.55 * ((i + 1) / partidas.length)); }
      const pos = !this.cancelar;
      if (pos) {
        const d = this.de(c.id);
        let lista = this.boas(c.id, luta, [casas, ...achadas]);
        if (lista.length > 5) lista = await melhores(lista, 400, 6e8, 5);
        const ordem = await melhores(lista, 1200, 6.5e8, 5);
        let novas = ordem[0];
        for (const x of ordem.slice(0, 3).reverse()) if (x.join() !== casas.join()) this.lembrarBoa(d, luta, x);
        prog(0.63);
        const muda = novas.join() !== casas.join();
        const pr = { melhorou: false, antes: r.atual.chance, depois: r.atual.chance, ganho: 0, margem: 0 };
        // a chance que aparece na tela é sempre esta, contra os times de conferir
        this.simulador.preparar(base, banca(rep.prova).bs);
        const [x, y] = await this.simulador.avaliar(muda ? [casas, novas] : [casas], 2400, 7e8, true);
        r.atual = { chance: x.s / 2400, margem: margemDe(x.pl) };
        pr.antes = pr.depois = r.atual.chance;
        if (muda) {
          const dif = diferenca(x.pl, y.pl);
          Object.assign(pr, { melhorou: dif.media - dif.margem > 0, depois: y.s / 2400, ganho: dif.media, margem: dif.margem });
        }
        if (!pr.melhorou) novas = casas;
        r.posicao = { ...pr, provas: rep.separado ? rep.prova.length : 0,
          casas: Object.fromEntries(luta.map((x, i) => [x.id, novas[i]])), mudancas: luta.map((x, i) => ({ id: x.id, nome: x.ficha.nome, especie: x.entrada.especie, de: x.casa, para: novas[i] })).filter((x) => x.de !== x.para) };
      }
      prog(0.7);
      if (leve) { this.guardarAnalise(c.id, r); return r; }

      // Trocas com quem está na conta (precisa do nível mínimo do Ranqueado)
      const conf = banca(rep.prova).bs;
      this.simulador.preparar(base, conf);
      const melhorCasas = r.posicao?.melhorou ? luta.map((x) => r.posicao.casas[x.id]) : casas;
      const minimo = Number(this.info.get(c.id)?.regras?.nivelMin) || 150;
      const banco = (c.estado.pokemons ?? []).filter((p) => !time.some((x) => x.id === p.id) && p.level >= minimo).sort((a, b) => b.level - a.level).slice(0, 12);
      const cands = [];
      for (const p of banco) {
        const e = entrada(p);
        if (!e) continue;
        if (luta.length < 5) { const livre = [9, 10, 2, 3, 17, 18].find((k) => !melhorCasas.includes(k)); cands.push({ entra: p, sai: null, time: unidades([...luta.map((x) => x.entrada), e], [...melhorCasas, livre]) }); }
        luta.forEach((x, i) => cands.push({ entra: p, sai: x, time: unidades(luta.map((y, j) => (j === i ? e : y.entrada)), melhorCasas) }));
      }
      if (cands.length) {
        const n = Math.max(1000, conf.length * 4);
        const [ref] = await this.simulador.avaliar([melhorCasas], n, 5e6, true);
        for (let i = 0; i < cands.length; i += 6) {
          const lote = cands.slice(i, i + 6);
          const rs = await this.simulador.avaliar(lote.map((x) => x.time), n, 5e6, true, true);
          lote.forEach((x, k) => { x.dif = diferenca(ref.pl, rs[k].pl); x.chance = rs[k].s / n; });
          prog(0.7 + 0.3 * Math.min(1, (i + 6) / cands.length));
        }
        r.trocas = cands.filter((x) => x.dif.media - x.dif.margem > 0.01).sort((a, b) => b.dif.media - a.dif.media).slice(0, 3).map((x) => ({ entra: { id: x.entra.id, nome: x.entra.nome, nivel: x.entra.level }, sai: x.sai ? { id: x.sai.id, nome: x.sai.ficha.nome } : null, chance: x.chance, ganho: x.dif.media, margem: x.dif.margem }));
      }
      this.de(c.id).completaEm = Date.now();
      this.guardarAnalise(c.id, r);
      return r;
    });
  }

  // Posições que já deram certo com este mesmo time, para nunca esquecer uma boa
  boas(id, luta, comeco) {
    const l = [...comeco];
    for (const b of this.de(id).boas ?? []) { const c = luta.map((x) => b[x.id]); if (c.every(Number.isInteger) && new Set(c).size === c.length) l.push(c); }
    const vistos = new Set();
    return l.filter((c) => !vistos.has(c.join()) && vistos.add(c.join()));
  }
  lembrarBoa(d, luta, casas) {
    const b = Object.fromEntries(luta.map((x, i) => [x.id, casas[i]]));
    const k = JSON.stringify(b);
    d.boas = [b, ...(d.boas ?? []).filter((x) => JSON.stringify(x) !== k)].slice(0, 16);
  }

  // ---- Quem você mais enfrenta ----
  rivais(id) { return this.comTime(id).filter((g) => g.partidas >= 2 || g.colado).sort((a, b) => b.partidas - a.partidas || b.em - a.em).slice(0, MAX_RIVAIS); }
  // A melhor posição contra cada um deles. Fica guardada: só refaz quando muda o seu time, a sua posição ou o time dele.
  async estudarRivais(c) {
    const luta = this.time(c)?.filter((x) => x.luta && x.entrada);
    if (!luta?.length) return;
    const casas = luta.map((x) => x.casa);
    const d = this.de(c.id);
    const guardado = (d.rivais ??= {});
    const lista = this.rivais(c.id).map((g) => ({ g, chave: [luta.map((x) => `${x.id}:${x.casa}`).join(), g.sig, g.casas.map((k) => k.join('.')).join('/')].join('|') }));
    for (const nick of Object.keys(guardado)) if (!lista.some((x) => x.g.nick === nick)) delete guardado[nick];
    const faltam = lista.filter((x) => guardado[x.g.nick]?.chave !== x.chave);
    if (!faltam.length) return;
    await this.comVez(c.id, 'Estudando quem você mais enfrenta', async (prog) => {
      const { BP } = carregar();
      const base = unidades(luta.map((x) => x.entrada), casas);
      const novos = [];
      const topo = (l, rs, n) => l.map((x, i) => [rs[i].s, x]).sort((a, b) => b[0] - a[0]).slice(0, n).map((x) => x[1]);
      for (const [i, { g, chave }] of faltam.entries()) {
        this.simulador.preparar(base, banca([{ ...g, copias: 1 }]).bs);
        const av = (l, n, ini, pl = false) => this.simulador.avaliar(l, n, ini, pl);
        const pool = this.boas(c.id, luta, [casas, espelhar(casas)]);
        const [ponto] = topo(pool, await av(pool, 120, 1e6), 1);
        let l = BP.vizinhos(ponto);
        l = topo(l, await av(l, 40, 2e6), 10);
        l = [ponto, ...l];
        l = topo(l, await av(l, 200, 3e6), 3);
        const [hoje, ...rs] = await av([casas, ...l], 600, 4e6, true);
        let m = 0; rs.forEach((x, k) => { if (x.s > rs[m].s) m = k; });
        const dif = diferenca(hoje.pl, rs[m].pl);
        const muda = dif.media - dif.margem > 0.02;
        const x = { chave, em: Date.now(), chance: hoje.s / 600, melhor: muda ? { chance: rs[m].s / 600, casas: Object.fromEntries(luta.map((y, k) => [y.id, l[m][k]])), lista: l[m] } : null };
        guardado[g.nick] = x;
        if (muda) novos.push(x);
        prog((i + 1) / (faltam.length + 1));
      }
      // quanto essa posição renderia contra todo mundo: a fila não deixa escolher adversário
      if (novos.length) {
        const geral = banca(this.repartir(c.id).prova).bs;
        const n = Math.max(800, geral.length * 4);
        this.simulador.preparar(base, geral);
        const [ref, ...rs] = await this.simulador.avaliar([casas, ...novos.map((x) => x.melhor.lista)], n, 8e6);
        novos.forEach((x, k) => { x.geral = { hoje: ref.s / n, com: rs[k].s / n }; this.lembrarBoa(d, luta, x.melhor.lista); delete x.melhor.lista; });
      }
      this.salvar();
    });
  }

  ataqueDe(ficha) { return avaliarIvs(ficha)?.ataque === 'especial' ? 3 : 1; }

  // Um Pokémon à venda melhoraria o seu time? Testa no lugar de cada um.
  async testar(c, ficha) {
    return this.comVez(c.id, `Testando ${ficha.nome ?? 'o Pokémon'} no seu time`, async () => {
      const time = this.time(c)?.filter((x) => x.luta && x.entrada);
      const advs = this.timesAdversarios(c.id);
      const e = entrada(ficha);
      if (!time?.length || !advs.length) throw new Error('Monte primeiro o seu time em PvP, Meu time.');
      if (!e) throw new Error('Não conheço esse Pokémon ainda.');
      const { bs } = banca(advs);
      const casas = time.map((x) => x.casa);
      this.simulador.preparar(unidades(time.map((x) => x.entrada), casas), bs);
      const N = Math.max(1200, bs.length * 5);
      const [ref] = await this.simulador.avaliar([casas], N, 7e6, true);
      const cands = time.map((x, i) => ({ sai: x, time: unidades(time.map((y, j) => (j === i ? e : y.entrada)), casas) }));
      if (time.length < 5) { const livre = [9, 10, 2, 3, 17, 18].find((k) => !casas.includes(k)); cands.push({ sai: null, time: unidades([...time.map((x) => x.entrada), e], [...casas, livre]) }); }
      const rs = await this.simulador.avaliar(cands.map((x) => x.time), N, 7e6, true, true);
      const m = cands.map((x, i) => ({ sai: x.sai?.ficha.nome ?? null, chance: rs[i].s / N, ...diferenca(ref.pl, rs[i].pl) })).sort((a, b) => b.media - a.media)[0];
      return { atual: ref.s / N, melhor: m, adversarios: advs.length, abaixoDoNivel: ficha.level < (Number(this.info.get(c.id)?.regras?.nivelMin) || 150) };
    });
  }




  // De onde vêm os adversários desta conta, para a tela dizer sem enrolar
  fonteDosTimes(id) {
    const l = this.comTime(id);
    return { times: l.length, seus: this.vistos(id).length, colados: this.colados().length, comuns: l.filter((g) => g.comum).length, ultimo: Math.max(0, ...this.partidas(id).slice(0, 1).map((p) => p.em)) || null };
  }
  resumoDa(c) {
    const ps = this.partidas(c.id);
    return {
      conta: c.id, fonte: this.fonteDosTimes(c.id),
      rivais: this.rivais(c.id).map((g) => { const x = this.de(c.id).rivais?.[g.nick]; return { nick: g.nick, colado: !!g.colado, partidas: g.partidas, vitorias: g.vitorias, em: g.em, pontos: g.pontos, real: g.casas.length > 0, time: g.entradas.map((e, i) => ({ nome: nomeDe(e.especie), especie: e.especie, shiny: !!e.shiny, nivel: e.nivel, casa: g.casas[0]?.[i] ?? null })), chance: x?.chance ?? null, melhor: x?.melhor ?? null, geral: x?.geral ?? null }; }),
      time: (this.time(c) ?? []).map((x) => ({ id: x.id, casa: x.casa, nome: x.ficha?.nome ?? null, especie: x.ficha?.speciesId ?? null, shiny: !!x.ficha?.shiny, nivel: x.ficha?.level ?? null, luta: x.luta })),
      partidas: ps.length, vitorias: ps.filter((p) => p.venci).length, ultimaPartida: ps[0]?.em ?? null, minimo: MIN_ADVERSARIOS,
      analise: this.analiseDe(c), forca: this.forcaDe(c), formacoes: this.formacoesDe(c), rodizio: this.rodizioDe(c), ideal: this.idealDe(c), porNivel: this.porNivel(c), zmoves: this.zmovesDe(c), resultados: ps.length ? this.resultados(c.id) : null,
    };
  }
}

Object.assign(Pvp.prototype, METODOS, require('./pvp-rival').METODOS, require('./pvp-adversarios').METODOS, require('./pvp-zmove').METODOS, require('./pvp-rodizio').METODOS, require('./pvp-formacoes').METODOS, { bancaDe: banca, diferenca, subir, variadas });

module.exports = { Pvp, Simulador, banca, espelhar, MIN_ADVERSARIOS };
