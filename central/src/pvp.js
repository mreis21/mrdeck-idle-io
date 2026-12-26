// PvP: junta as partidas que você já jogou, simula seu time contra os times que enfrentou e diz o que mudar.
// Primeiro junta dados, depois recomenda: com menos de MIN_ADVERSARIOS times conhecidos ele só coleta.
const { EventEmitter } = require('events');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { Worker } = require('worker_threads');
const { carregar, entrada, unidades, nomeDe } = require('./motor-pvp');
const { METODOS } = require('./pvp-forca');
const { avaliarIvs } = require('./nucleo-ficha');

const MIN_ADVERSARIOS = 8;
const MAX_ADVERSARIOS = 80;
const MAX_BUSCA = 100; // muitos times com poucas lutas cada: a luta é quase sempre decidida pelos times, não pela sorte
const MAX_PROVA = 60;
const MAX_PARTIDAS = 200; // com o time do adversário
const MAX_RESULTADOS = 6000; // só o resultado, para os totais de 30 dias
const MAX_RIVAIS = 8; // os que você mais enfrenta, com posição própria calculada
const VOLTAR_ATE = 15 * 60e3; // por quanto tempo insiste em voltar para a fila
const PADRAO = { ajusteAuto: false, ganhoMin: 2, cada: { modo: 'min', n: 15 } };
const TEMPOS = { folga: 3000, conferirAuto: 5000, completa: 60 * 60e3 };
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
const nomeCurto = (n) => String(n ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
// Casa a casa de cada Pokémon da gravação com o time da ficha, pelo nome (ou pela espécie). Só vale se fechar para todos.
function casasDaFita(time, atores) {
  if (!Array.isArray(atores) || atores.length !== time.length) return null;
  const livres = [...atores].sort((a, b) => b.nv - a.nv);
  const casas = new Array(time.length).fill(null);
  const ordem = time.map((p, i) => i).sort((a, b) => time[b].level - time[a].level); // dois iguais: o de nível maior com o de nível maior
  for (const i of ordem) {
    const k = livres.findIndex((a) => nomeCurto(a.n) === nomeCurto(time[i].nome) || Number(a.e) === time[i].speciesId);
    if (k >= 0) casas[i] = Number(livres.splice(k, 1)[0].cs);
  }
  if (livres.length === 1) casas[casas.indexOf(null)] = Number(livres[0].cs); // um só com apelido: sobrou a casa dele
  return casas.every((c) => Number.isInteger(c) && c >= 0 && c < 30) && new Set(casas).size === casas.length ? casas : null;
}
const margemDe = (pl) => { const n = pl.length; const m = pl.reduce((s, v) => s + v, 0) / n; return 1.96 * Math.sqrt(Math.max(1e-9, m * (1 - m)) / n); };
function diferenca(a, b) { let s = 0; let s2 = 0; const n = a.length; for (let i = 0; i < n; i++) { const d = b[i] - a[i]; s += d; s2 += d * d; } const m = s / n; return { media: m, margem: 1.96 * Math.sqrt(Math.max(0, s2 / n - m * m) / n) }; }

class Pvp extends EventEmitter {
  constructor({ contas, config, arquivo, rotulo = (id) => `Conta ${id}`, simulador = new Simulador(), intervaloMs = 10 * 60e3, tempos = {} }) {
    super();
    Object.assign(this, { contas, config, arquivo, rotulo, simulador, intervaloMs });
    this.tempos = { ...TEMPOS, ...tempos };
    this.vistas = new Map(); // conta -> partidas vistas ao vivo desde a última leitura
    this.mexendo = new Set();
    this.dados = {};
    try { this.dados = JSON.parse(fs.readFileSync(arquivo, 'utf8')) || {}; } catch { /* primeira vez */ }
    this.info = new Map();
    this.lidoEm = new Map();
    this.anuncios = new Map(); // conta -> anúncios (vem do módulo de mercado)
    this.analises = new Map();
    this.ocupado = null;
    for (const [id, d] of Object.entries(this.dados)) if (/^\d+$/.test(id) && d?.analise) this.analises.set(Number(id), d.analise);
  }
  // A última análise fica guardada: não some quando chega partida nova nem quando o programa fecha
  guardarAnalise(id, r) { this.analises.set(id, r); this.de(id).analise = r; this.salvar(); }
  posicaoAplicada(id) {
    const a = this.analises.get(id);
    if (a?.posicao) this.guardarAnalise(id, { ...a, atual: a.atual && { ...a.atual, chance: a.posicao.depois }, posicao: { ...a.posicao, melhorou: false, mudancas: [] } });
  }
  analiseDe(c) {
    const a = this.analises.get(c.id);
    if (!a) return null;
    const ids = (this.time(c) ?? []).map((x) => x.id).sort().join();
    if (!ids || (a.time && a.time !== ids)) return null; // o time mudou: a conta não vale mais
    return { ...a, novas: this.partidas(c.id).filter((p) => p.em > a.em).length };
  }
  // Vitórias e pontos por período: hoje, 7 e 30 dias
  resultados(id) {
    const inicio = (menos) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - menos); return d.getTime(); };
    const ps = this.partidas(id);
    return [['Hoje', 0], ['Últimos 7 dias', 6], ['Últimos 30 dias', 29]].map(([nome, menos]) => { const x = ps.filter((p) => p.em >= inicio(menos)); return { nome, partidas: x.length, vitorias: x.filter((p) => p.venci).length, pontos: x.reduce((s, p) => s + (Number(p.delta) || 0), 0) }; });
  }
  get cfg() { return this.config(); }
  de(id) { return (this.dados[id] ??= { partidas: {} }); }
  salvar() { try { fs.writeFileSync(`${this.arquivo}.tmp`, JSON.stringify(this.dados)); fs.renameSync(`${this.arquivo}.tmp`, this.arquivo); } catch (err) { console.error('não foi possível salvar o PvP:', err.message); } }

  iniciar() { this.rodando = true; this.laco(); }
  parar() { this.rodando = false; this.simulador.fechar(); this.salvar(); }
  async laco() {
    while (this.rodando) {
      for (const c of this.contas().filter((x) => x.conectada && x.estado)) {
        try {
          if (this.de(c.id).voltar && !this.mexendo.has(c.id)) await this.insistirNaFila(c);
          if (Date.now() - (this.lidoEm.get(c.id) ?? 0) >= this.intervaloMs || (this.vistas.get(c.id) ?? 0) >= 4) await this.coletar(c);
        } catch (err) { this.lidoEm.set(c.id, Date.now() - this.intervaloMs + 60e3); if (!err.codigo) console.error('pvp:', err); }
      }
      // uma conta por volta: primeiro quem está na fila, depois a que espera há mais tempo
      if (this.cfg.ajusteAuto && !this.ocupado && !this.esperando) {
        const [c] = this.contas().filter((x) => x.conectada && x.estado && this.vencido(x)).sort((a, b) => Number(!!b.filaPvp?.na) - Number(!!a.filaPvp?.na) || (this.de(a.id).verificado?.em ?? 0) - (this.de(b.id).verificado?.em ?? 0));
        if (c) await this.ajustarSozinho(c).catch((err) => { if (!err.codigo) console.error('pvp:', err); });
      }
      await espera(this.tempos.folga);
    }
  }

  // Uma partida acabou de começar no jogo: guarda onde cada um começou, para juntar com o time quando a ficha for lida
  viuPartida(id, p) {
    if (!p?.id) return;
    const d = this.de(id);
    const lado = Number(p.meuLado) === 2 ? 1 : 0;
    const l = [1, 2].includes(Number(p.meuLado)) ? p.atores ?? [] : [];
    const mesmo = (x) => x.nick === p.oponente?.nick;
    const antes = [...this.partidas(id), ...Object.entries(d.fitas ?? {}).filter(([k]) => !d.partidas[k]).map(([k, x]) => ({ ...x, id: Number(k) }))].filter((x) => mesmo(x) && x.id !== p.id);
    (d.fitas ??= {})[p.id] = { nick: p.oponente?.nick, venci: !!p.venci, ele: l.filter((a) => a.g !== lado), eu: l.filter((a) => a.g === lado).map((a) => [a.n, a.cs]) };
    for (const k of Object.keys(d.fitas).slice(0, -40)) delete d.fitas[k];
    d.ultimo = { nick: p.oponente?.nick ?? '', venci: !!p.venci, em: Date.now(), partidas: antes.length + 1, vitorias: antes.filter((x) => x.venci).length + (p.venci ? 1 : 0) };
    this.vistas.set(id, (this.vistas.get(id) ?? 0) + 1);
    this.emit('mudou');
  }

  // Lê o seu rank, seu time e os times das últimas partidas (o jogo mostra as 12 últimas; o programa vai guardando)
  async coletar(c) {
    this.lidoEm.set(c.id, Date.now());
    this.vistas.set(c.id, 0);
    const m = await c.pvpInfo();
    this.info.set(c.id, m);
    this.emit('mudou');
    const d = this.de(c.id);
    let novas = 0;
    for (const p of m.historico ?? []) {
      if (d.partidas[p.id]) continue;
      const r = await c.pvpFicha(p.id).catch((err) => { if (err.codigo === 'sem-conexao') throw err; return null; });
      const f = r?.ficha;
      if (!f) continue;
      const time = (f.equipeAtual ?? []).map(compacta).filter(Boolean);
      const fita = d.fitas?.[p.id];
      const casas = fita ? casasDaFita(time, fita.ele) : null;
      if (fita) delete d.fitas[p.id];
      d.partidas[p.id] = { ...(casas ? { casas } : {}), id: p.id, nick: p.oponente, pontos: p.oponentePontos, venci: !!p.venci, delta: p.delta, em: Date.parse(p.criadoEm) || Number(p.criadoEm) || Date.now(), time, meus: Array.isArray(f.eu?.pks) ? f.eu.pks.length : null };
      novas++;
      this.emit('mudou');
    }
    Object.values(d.partidas).sort((a, b) => b.em - a.em).forEach((p, i) => { if (i >= MAX_RESULTADOS) delete d.partidas[p.id]; else if (i >= MAX_PARTIDAS && p.time.length) { p.time = []; delete p.casas; } });
    if (novas) this.salvar();
  }

  // Seu time: quem está na conta e quem está preso num anúncio (esse não luta)
  time(c) {
    const m = this.info.get(c.id);
    if (!m) return null;
    const bolsa = new Map((c.estado?.pokemons ?? []).map((p) => [p.id, p]));
    const anunciados = new Map((this.anuncios.get(c.id) ?? []).filter((l) => l.pokemonId).map((l) => [l.pokemonId, l]));
    return (m.time ?? []).map((id) => {
      const an = anunciados.get(id);
      const ficha = bolsa.get(id) ?? an?.ficha ?? null;
      return { id, casa: Number(m.casas?.[id] ?? 0), ficha, entrada: ficha ? entrada(ficha) : null, anuncio: bolsa.has(id) ? null : an ? { id: an.id, preco: an.preco, moeda: an.moeda } : null, luta: bolsa.has(id) };
    });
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
  comTime(id) {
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
    const prova = l.filter((g, i) => i % 3 === 2 || g.partidas >= 4);
    return { busca: l.filter((g, i) => i % 3 !== 2 || g.partidas >= 4).slice(0, MAX_BUSCA), prova: prova.slice(0, MAX_PROVA), separado: true };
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
      if (!time) throw new Error('Ainda não li o PvP desta conta. Espere alguns segundos com ela conectada.');
      const advs = this.timesAdversarios(c.id);
      const avisos = [];
      for (const p of time.filter((x) => !x.luta)) avisos.push({ tipo: 'preso', pokemonId: p.id, anuncio: p.anuncio, nome: p.ficha?.nome ?? 'Um Pokémon do time', texto: p.anuncio ? 'está anunciado no mercado e por isso não entra na luta. Seu time luta com um a menos.' : 'está no time, mas não está nesta conta.' });
      const luta = time.filter((x) => x.luta && x.entrada);
      const ids = time.map((x) => x.id).sort().join();
      const passada = this.analises.get(c.id);
      const r = { em: Date.now(), time: ids, fase: advs.length < MIN_ADVERSARIOS ? 'coletando' : 'recomendando', adversarios: advs.length, reais: advs.filter((g) => g.casas.length).length, minimo: MIN_ADVERSARIOS, avisos, atual: null, posicao: null, trocas: leve && passada?.time === ids ? passada.trocas ?? [] : [], confrontos: [], acerto: null, cheio: null };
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
      const comp = r.confrontos.filter((x) => x.meus === null || x.meus === luta.length); // só compara com partidas em que você lutou com o mesmo número de Pokémon
      if (comp.length) r.acerto = { certos: comp.filter((x) => (x.chance >= 0.5) === x.venci).length, de: comp.length };
      prog(0.05);

      // Se há um preso no mercado, quanto valeria tê-lo de volta
      const presos = time.filter((x) => !x.luta && x.entrada);
      if (presos.length) {
        const todos = [...luta, ...presos];
        const [x] = await this.simulador.avaliar([unidades(todos.map((y) => y.entrada), todos.map((y) => y.casa))], N, 0, true, true);
        r.cheio = { chance: x.s / N, ganho: diferenca(hoje.pl, x.pl) };
      }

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
        if (r.cheio) r.cheio.chance = Math.min(1, r.atual.chance + r.cheio.ganho.media);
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
  rivais(id) { return this.comTime(id).filter((g) => g.partidas >= 2).sort((a, b) => b.partidas - a.partidas || b.em - a.em).slice(0, MAX_RIVAIS); }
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
      if (!time?.length || !advs.length) throw new Error('Preciso primeiro ler seu time e suas partidas de PvP nesta conta.');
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

  // Muda a posição no jogo. Na fila o jogo não atualiza o time: então sai, muda, confere e volta. Se já estava fora, continua fora.
  async aplicar(c, casas, ids = null) {
    if (this.mexendo.has(c.id)) return { ok: false, motivo: 'Já estou mudando a posição desta conta.' };
    this.mexendo.add(c.id);
    const d = this.de(c.id);
    const t0 = Date.now();
    let saiu = false;
    let r = { ok: false, motivo: 'O jogo não aceitou a posição nova. Tente de novo em um minuto.' };
    try {
      for (let i = 0; i < 3 && !r.ok; i++) {
        const m = await c.pvpInfo({ prioridade: 0 });
        this.info.set(c.id, m);
        if (m.fila?.na) {
          // anota antes de sair: se o programa fechar ou a internet cair no meio, ele volta para a fila depois
          if (!d.voltar) { d.voltar = { em: Date.now(), auto: !!c.estado?.pvpAutoFila }; this.salvar(); }
          saiu = true;
          c.autoFilaCaiu = false;
          await c.sairDaFila().catch((err) => { if (err.codigo !== 'sem-resposta') throw err; });
          const n = await c.pvpInfo({ prioridade: 0 });
          this.info.set(c.id, n);
          if (n.fila?.na) { r = { ok: false, motivo: 'O jogo não deixou sair da fila agora. A posição continua a mesma.' }; continue; }
        }
        r = await this.gravar(c, this.info.get(c.id), casas, ids);
        if (r.recusou) break;
      }
    } catch (err) {
      if (!err.codigo) throw err;
      r = { ok: false, motivo: err.codigo === 'sem-conexao' ? 'A conexão caiu no meio.' : 'O jogo não respondeu.' };
    } finally {
      if (d.voltar) { r.voltou = await this.voltarParaFila(c).catch(() => false); r.fora = Date.now() - t0; } else if (saiu) r.voltou = true;
      this.mexendo.delete(c.id);
    }
    if (r.ok) { d.mudouEm = c.agoraServidor(); this.posicaoAplicada(c.id); this.salvar(); }
    this.emit('mudou');
    return r;
  }
  async gravar(c, m, casas, ids = null) {
    if (ids) { // time novo: só com Pokémon que estão nesta conta, e todos com casa
      const tem = new Set((c.estado?.pokemons ?? []).map((p) => p.id));
      if (!ids.length || ids.length > 5 || new Set(ids).size !== ids.length || !ids.every((id) => tem.has(id) && Number.isInteger(casas[id]))) return { ok: false, recusou: true, motivo: 'Um dos Pokémon desse time não está mais nesta conta. Meça a força de novo.' };
      m = { ...m, time: ids };
    }
    const novas = { ...m.casas };
    for (const id of m.time) if (Number.isInteger(casas[id])) novas[id] = casas[id];
    const usadas = m.time.map((id) => novas[id]);
    if (new Set(usadas).size !== usadas.length) { // quem está fora da luta cede a casa
      const pedidas = new Set(m.time.filter((id) => Number.isInteger(casas[id])).map((id) => casas[id]));
      for (const id of m.time) if (!Number.isInteger(casas[id]) && pedidas.has(novas[id])) novas[id] = [...Array(30).keys()].find((k) => !pedidas.has(k) && !Object.values(novas).includes(k));
    }
    try { await c.pedir({ t: 'pvp.time.salvar', pokemonIds: m.time, casas: Object.fromEntries(m.time.map((id) => [id, novas[id]])) }, (x) => x.t === 'pvp' && !x.ficha, { prioridade: 0, prazoMs: 6000 }); } catch (err) { if (err.codigo === 'jogo') return { ok: false, recusou: true, motivo: `O jogo recusou: ${err.message}` }; if (err.codigo !== 'sem-resposta') throw err; }
    const n = await c.pvpInfo({ prioridade: 0 });
    this.info.set(c.id, n);
    const ok = m.time.filter((id) => Number.isInteger(casas[id])).every((id) => Number(n.casas?.[id]) === casas[id]) && (!ids || ids.every((id) => (n.time ?? []).includes(id)));
    return ok ? { ok: true } : { ok: false, motivo: 'O jogo não aceitou a posição nova. Tente de novo em um minuto.' };
  }

  // Entra de novo na fila, respeitando a espera que o jogo pede entre partidas, e religa a fila automática se ela estava ligada
  async voltarParaFila(c) {
    const d = this.de(c.id);
    let na = false;
    for (let i = 0; i < 5 && !na && c.conectada; i++) {
      const falta = (c.filaPvp?.livreEm ?? 0) - Date.now();
      if (falta > 0) await espera(Math.min(falta, 65e3) + 300);
      if (c.filaPvp?.na) { na = true; break; }
      try { na = (await c.entrarNaFila()).ok; } catch (err) { if (err.codigo === 'sem-conexao') return false; }
      if (!na) { const m = await c.pvpInfo({ prioridade: 0 }).catch(() => null); if (m) { this.info.set(c.id, m); na = !!m.fila?.na; } }
      if (!na) await espera(this.tempos.folga);
    }
    if (!na) return false;
    const m = this.info.get(c.id);
    if (m) this.info.set(c.id, { ...m, fila: { ...m.fila, na: true } });
    if (d.voltar?.auto) { // o jogo conta em seguida se a fila automática caiu; o estado da conta chega a cada 1,5 s
      const ate = Date.now() + this.tempos.conferirAuto;
      while (Date.now() < ate && c.conectada && !c.autoFilaCaiu && c.estado?.pvpAutoFila !== false) await espera(50);
      if (c.conectada && (c.autoFilaCaiu || c.estado?.pvpAutoFila === false)) { c.religarAutoFila(); c.autoFilaCaiu = false; }
    }
    delete d.voltar;
    this.salvar();
    return true;
  }
  // A volta falhou (internet, programa fechado): tenta de minuto em minuto e desiste depois de 15
  async insistirNaFila(c) {
    const v = this.de(c.id).voltar;
    if (Date.now() - v.em > VOLTAR_ATE) {
      delete this.de(c.id).voltar;
      this.salvar();
      this.emit('aviso', { tipo: 'atencao', texto: `Não consegui voltar para a fila do PvP na conta ${this.rotulo(c.id)}. Entre de novo pelo jogo.` });
      return;
    }
    if (Date.now() < (v.tentarEm ?? 0)) return;
    v.tentarEm = Date.now() + 60e3;
    this.mexendo.add(c.id);
    try { await this.voltarParaFila(c); } finally { this.mexendo.delete(c.id); }
  }

  // Está na hora de conferir a posição? Só com partida nova, ou se o time mudou.
  vencido(c) {
    if (!this.info.has(c.id) || this.mexendo.has(c.id) || this.timesAdversarios(c.id).length < MIN_ADVERSARIOS) return false;
    const v = this.de(c.id).verificado;
    if (!v) return true;
    if (v.time !== (this.time(c) ?? []).map((x) => x.id).sort().join()) return true;
    const novas = this.partidas(c.id).filter((p) => p.em > v.ultima).length + (this.vistas.get(c.id) ?? 0);
    const { modo, n } = this.cfg.cada ?? PADRAO.cada;
    return novas > 0 && (modo === 'partidas' ? novas >= n : Date.now() - v.em >= n * 60e3);
  }
  async ajustarSozinho(c) {
    const d = this.de(c.id);
    await this.coletar(c);
    const primeira = !d.verificado; // a primeira é a rápida; a completa vem na próxima e depois uma vez por hora
    d.verificado = { em: Date.now(), ultima: this.partidas(c.id)[0]?.em ?? 0, time: (this.time(c) ?? []).map((x) => x.id).sort().join() };
    const r = await this.analisar(c, { leve: primeira || Date.now() - (d.completaEm ?? 0) < this.tempos.completa });
    const p = r.posicao;
    const nota = { em: Date.now(), antes: p?.antes ?? r.atual?.chance ?? null, mudou: false };
    if (this.cfg.ajusteAuto && p?.melhorou && p.ganho * 100 >= this.cfg.ganhoMin) {
      const a = await this.aplicar(c, p.casas);
      Object.assign(nota, { mudou: a.ok, depois: p.depois, pecas: p.mudancas.map((x) => x.nome), fora: a.fora ?? 0, voltou: a.voltou ?? null, motivo: a.ok ? '' : a.motivo });
      const fila = a.voltou ? ' De volta na fila.' : a.voltou === false ? ' Ainda não consegui voltar para a fila; continuo tentando.' : '';
      this.emit('aviso', a.ok ? { tipo: 'pvp', texto: `${this.rotulo(c.id)}: posição do PvP mudou, de ${pct(p.antes)} para ${pct(p.depois)} na simulação.${fila}` } : { tipo: 'atencao', texto: `Não consegui ajustar a posição do PvP na conta ${this.rotulo(c.id)}. ${a.motivo}${fila}` });
    }
    d.diario = [nota, ...(d.diario ?? [])].slice(0, 60);
    this.salvar();
    await this.estudarRivais(c).catch((err) => { if (!/Já estou calculando/.test(err.message)) throw err; });
  }

  // Vitórias desde a última mudança de posição, para ver se ela ajudou de verdade
  desde(id) {
    const em = this.de(id).mudouEm;
    if (!em) return null;
    const ps = this.partidas(id).filter((p) => p.em > em);
    return { em, partidas: ps.length, vitorias: ps.filter((p) => p.venci).length };
  }
  resumo() {
    return {
      ocupado: this.ocupado,
      contas: this.contas().filter((c) => c.conectada && c.estado).map((c) => {
        const m = this.info.get(c.id);
        const ps = this.partidas(c.id);
        return { conta: c.id, lido: !!m, rank: m?.rank ?? null, posicao: m?.posicao ?? null, naFila: c.filaPvp?.na ?? !!m?.fila?.na, autoFila: !!c.estado?.pvpAutoFila, mexendo: this.mexendo.has(c.id), desde: this.desde(c.id), ultimo: this.de(c.id).ultimo ?? null, diario: (this.de(c.id).diario ?? []).slice(0, 12), verificado: this.de(c.id).verificado?.em ?? null,
          rivais: this.rivais(c.id).map((g) => { const x = this.de(c.id).rivais?.[g.nick]; return { nick: g.nick, partidas: g.partidas, vitorias: g.vitorias, em: g.em, pontos: g.pontos, real: g.casas.length > 0, time: g.entradas.map((e, i) => ({ nome: nomeDe(e.especie), especie: e.especie, shiny: !!e.shiny, nivel: e.nivel, casa: g.casas[0]?.[i] ?? null })), chance: x?.chance ?? null, melhor: x?.melhor ?? null, geral: x?.geral ?? null }; }),
          time: (this.time(c) ?? []).map((x) => ({ id: x.id, casa: x.casa, nome: x.ficha?.nome ?? null, especie: x.ficha?.speciesId ?? null, shiny: !!x.ficha?.shiny, nivel: x.ficha?.level ?? null, luta: x.luta, anuncio: x.anuncio })),
          ultimaPartida: ps[0]?.em ?? null, partidas: ps.length, times: this.timesAdversarios(c.id).length, minimo: MIN_ADVERSARIOS, vitorias: ps.filter((p) => p.venci).length, analise: this.analiseDe(c), forca: this.forcaDe(c), ideal: this.de(c.id).ideal ?? null, porNivel: this.porNivel(c), zmoves: this.zmovesDe(c), resultados: this.resultados(c.id) };
      }),
    };
  }
}

Object.assign(Pvp.prototype, METODOS, require('./pvp-rival').METODOS, require('./pvp-jogador').METODOS, require('./pvp-zmove').METODOS, { bancaDe: banca, diferenca, subir, variadas });

const pct = (v) => `${Math.round(v * 100)}%`;
const CAMPOS = ['id', 'speciesId', 'nome', 'level', 'quality', 'potencia', 'shiny', 'ivs', 'refino', 'tmElemental', 'tmFisico', 'tmAoe', 'zmoveInicial', 'desmoralizado'];
const compacta = (p) => (p && p.speciesId && p.ivs ? Object.fromEntries(CAMPOS.filter((k) => p[k] !== undefined && p[k] !== null).map((k) => [k, p[k]])) : null);

module.exports = { Pvp, Simulador, banca, casasDaFita, PADRAO, MIN_ADVERSARIOS };
