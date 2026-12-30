// PvP: olha para o SEU time e diz em que casa pôr cada um. As lutas são simuladas contra os times das suas últimas partidas e outros comuns
// no Ranqueado (treino.js). Não mexe no PvP do jogo: quem põe a posição é você.
const { EventEmitter } = require('events');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { Worker } = require('worker_threads');
const { carregar, entrada, unidades, nomeDe } = require('./motor-pvp');
const { usoDosIvs } = require('./nucleo-ivs');
const Treino = require('./treino');

const LIVRES = [9, 10, 2, 3, 17, 18];
const NIVEL_MIN = 150;
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

// O que roda sozinho larga a vez para o que a pessoa pediu, e é refeito depois
class Cedeu extends Error { constructor() { super('Deu a vez para o que você pediu.'); this.cedeu = true; } }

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
  // larga no meio o que estiver rodando: quem estava esperando a resposta recebe Cedeu
  largar() { this.largado = true; for (const p of this.pend.values()) p.falha(new Cedeu()); this.pend.clear(); this.fechar(); }
  preparar(base, bs) { if (this.largado) throw new Cedeu(); this.abrir(); for (const w of this.ws) w.postMessage({ t: 'preparar', base, bs }); }
  async avaliar(cands, n, inicio = 0, placar = false, times = false, bs = null) { // bs: adversários só desta pergunta, sem mexer nos que já estão preparados
    if (this.largado) throw new Cedeu();
    this.abrir();
    const partes = this.ws.map((_, i) => cands.filter((_c, j) => j % this.ws.length === i));
    const rs = await Promise.all(partes.map((p, i) => (p.length ? new Promise((ok, falha) => { const id = ++this.id; this.pend.set(id, { ok, falha }); this.ws[i].postMessage({ t: 'avaliar', id, cands: p, n, inicio, placar, times, ...(bs ? { bs } : {}) }); }) : [])));
    return cands.map((_, j) => rs[j % this.ws.length][Math.floor(j / this.ws.length)]);
  }
  fechar() { for (const w of this.ws) w.terminate(); this.ws = []; }
}

const espelhar = (casas) => { const { T } = carregar(); return casas.map((k) => { const q = T.CASAS[k]; const f = T.FILEIRAS[q.fileira]; return T.CASAS.findIndex((x) => x.fileira === q.fileira && x.cx === f.de + f.ate - q.cx); }); };
// Os times de treino viram unidades, cada um dos dois lados. Embaralha sempre igual, para as primeiras lutas já pegarem um pouco de cada time.
function banca(grupos) {
  const l = [];
  for (const g of grupos) for (const c of [g.casas[0], espelhar(g.casas[0])]) l.push(unidades(g.entradas, c));
  let s = 20261224;
  for (let i = l.length - 1; i > 0; i--) { s = (Math.imul(s, 1103515245) + 12345) >>> 0; const j = s % (i + 1); [l[i], l[j]] = [l[j], l[i]]; }
  return { bs: l };
}
function diferenca(a, b) { let s = 0; let s2 = 0; const n = a.length; for (let i = 0; i < n; i++) { const d = b[i] - a[i]; s += d; s2 += d * d; } const m = s / n; return { media: m, margem: 1.96 * Math.sqrt(Math.max(0, s2 / n - m * m) / n) }; }

class Pvp extends EventEmitter {
  // infoDe(id) -> { time: [ids], casas: { id: casa }, palpite }: o time que está no jogo ou, sem ele, os cinco mais fortes da conta
  constructor({ contas, infoDe, arquivo, partidas = null, simulador = new Simulador() }) {
    super();
    Object.assign(this, { contas, arquivo, partidas, simulador });
    this.info = { get: (id) => { try { return infoDe(id); } catch { return null; } } };
    this.dados = {};
    try { this.dados = JSON.parse(fs.readFileSync(arquivo, 'utf8')) || {}; } catch { /* primeira vez */ }
    this.ocupado = null;
  }
  de(id) { return (this.dados[id] ??= {}); }
  salvar() { try { fs.writeFileSync(`${this.arquivo}.tmp`, JSON.stringify(this.dados)); fs.renameSync(`${this.arquivo}.tmp`, this.arquivo); } catch (err) { console.error('não foi possível salvar o PvP:', err.message); } }

  time(c) {
    const m = this.info.get(c.id);
    if (!m) return null;
    const bolsa = new Map((c.estado?.pokemons ?? []).map((p) => [p.id, p]));
    return (m.time ?? []).filter((id) => bolsa.has(id)).map((id) => ({ id, conta: c.id, casa: Number(m.casas?.[id] ?? 0), ficha: bolsa.get(id), entrada: entrada(bolsa.get(id)) }));
  }
  exigeTime(c) {
    const l = (this.time(c) ?? []).filter((x) => x.entrada);
    if (!l.length) throw new Error('Ainda não sei o time desta conta. Espere o jogo carregar.');
    return l;
  }
  // Os times de treino do porte do seu time
  treino(luta, quantos = 40, semente = 1) { return Treino.times(Treino.nivelMedio(luta.map((x) => x.entrada)), quantos, semente, luta[0]?.conta ? this.partidas?.times(luta[0].conta) ?? [] : []); }

  // Uma conta de cada vez. O que a pessoa pede passa na frente: o de fundo larga na hora; outro pedido dela espera a vez.
  async quandoDer(chave) {
    if (this.ocupado?.chave === chave && !this.ocupado.fundo) throw new Error('Já estou calculando isso. O resultado aparece aqui.');
    this.esperando = (this.esperando ?? 0) + 1;
    try {
      const limite = Date.now() + 10 * 60e3;
      while (this.ocupado) {
        if (this.ocupado.fundo && !this.ocupado.cedeu) { this.ocupado.cedeu = true; this.simulador.largar?.(); }
        if (Date.now() > limite) throw new Error('Ainda estou calculando outra coisa. Tente de novo daqui a pouco.');
        await espera(100);
      }
    } finally { this.esperando--; }
  }
  // o time da conta mudou no meio da conta de fundo: larga, e ela recomeça com o time certo
  largarFundo(id) { const o = this.ocupado; if (o?.fundo && !o.cedeu && o.conta === Number(id)) { o.cedeu = true; this.simulador.largar?.(); } }
  async comVez(id, nome, fn, fundo = false) {
    const chave = `${id}|${nome}`;
    if (!fundo) await this.quandoDer(chave); else if (this.ocupado || this.esperando) throw new Cedeu();
    const o = this.ocupado = { conta: id, nome, pct: 0, chave, fundo };
    this.simulador.largado = false;
    this.emit('mudou');
    try { return await fn((pct) => { if (o.cedeu) throw new Cedeu(); o.pct = Math.round(pct * 100); this.emit('mudou'); }); } finally { this.ocupado = null; this.emit('mudou'); }
  }

  ataqueDe(ficha) { return usoDosIvs(ficha?.speciesId)?.especial >= 0.5 ? 3 : 1; }

  // Um Pokémon à venda no lugar de cada um do time: melhora?
  async testar(c, ficha, fundo = false) {
    const luta = this.exigeTime(c); const e = entrada(ficha);
    if (!e) throw new Error('Não conheço esse Pokémon ainda.');
    return this.comVez(c.id, 'Testando no seu time', async () => {
      const { bs } = banca(this.treino(luta)); const casas = luta.map((x) => x.casa);
      this.simulador.preparar(unidades(luta.map((x) => x.entrada), casas), bs);
      const N = Math.max(1200, bs.length * 5);
      const [ref] = await this.simulador.avaliar([casas], N, 7e6, true);
      const cands = luta.map((x, i) => ({ sai: x, time: unidades(luta.map((y, j) => (j === i ? e : y.entrada)), casas) }));
      if (luta.length < 5) cands.push({ sai: null, time: unidades([...luta.map((x) => x.entrada), e], [...casas, LIVRES.find((k) => !casas.includes(k))]) });
      const rs = await this.simulador.avaliar(cands.map((x) => x.time), N, 7e6, true, true);
      const m = cands.map((x, i) => ({ sai: x.sai?.ficha.nome ?? null, chance: rs[i].s / N, ...diferenca(ref.pl, rs[i].pl) })).sort((a, b) => b.media - a.media)[0];
      return { atual: ref.s / N, melhor: m, abaixoDoNivel: ficha.level < NIVEL_MIN };
    }, fundo);
  }

  resumoDa(c) {
    return {
      conta: c.id, palpite: !!this.info.get(c.id)?.palpite,
      time: (this.time(c) ?? []).map((x) => ({ id: x.id, casa: x.casa, nome: x.ficha.nome ?? nomeDe(x.ficha.speciesId), especie: x.ficha.speciesId, shiny: !!x.ficha.shiny, nivel: x.ficha.level, luta: true })),
      forca: this.forcaDe(c), formacoes: this.formacoesDe(c), zmoves: this.zmovesDe(c), partidas: this.partidas?.resumo(c.id) ?? null,
    };
  }
}

Object.assign(Pvp.prototype, require('./pvp-forca').METODOS, require('./pvp-zmove').METODOS, require('./pvp-formacoes').METODOS, { bancaDe: banca, diferenca });

module.exports = { Pvp, Simulador, banca, espelhar, LIVRES };
