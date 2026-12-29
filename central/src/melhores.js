// As melhores compras agora, de 15 em 15 minutos: para lucrar e para o time de cada conta, sempre dentro do seu limite de coins e gemas.
// Só olha a vitrine e faz a conta. Quem abre o jogo e compra é você.
const J = require('./nota-jogo');
const { entrada } = require('./motor-pvp');

const ENTRE = 15 * 60e3;
const POR_CONTA = 4; // testes no time por conta em cada olhada
const NIVEL_MIN = 150;

class Melhores {
  // consultar(q) -> { linhas }; receber(linhas, lista); contas() -> [{ id, nome, nivel, gold, orbs, time: [fichas], assinatura }]; testar(id, ficha) -> { atual, melhor } ou lança { cedeu }
  constructor({ ofertas, config, consultar, receber, contas, testar, avisar, aoMudar = () => {}, entre = ENTRE }) { Object.assign(this, { ofertas, config, consultar, receber, contas, testar, avisar, aoMudar, entre }); this.testes = new Map(); this.ditos = new Set(); this.em = null; this.indo = false; this.erro = null; }
  limite(moeda) { const c = this.config(); return moeda === 'orb' ? c.limOrb : c.limGold; }
  cabe(x) { return x.preco > 0 && x.preco <= this.limite(x.moeda); }
  proxima() { return this.em ? this.em + this.entre : Date.now(); }
  consultas() {
    const l = [{ lista: 'rmt', pagina: 0 }, { lista: 'rmt', pagina: 1 }, { lista: 'p5', soAVenda: true, pagina: 0 }, { lista: 'shiny', soAVenda: true, pagina: 0 }];
    // os de nível mais alto que cabem no seu limite, em cada moeda: é dali que sai reforço
    for (const moeda of ['gold', 'orb']) if (this.limite(moeda) > 0) l.push({ lista: 'rmt', moeda, precoMax: this.limite(moeda), criterios: ['nivel'], pagina: 0 });
    return l.map((q) => ({ busca: '', tipos: [], ordem: 'recentes', criterios: [], ...q }));
  }
  async olhar({ sozinho = false } = {}) {
    if (this.indo) throw new Error('Já estou olhando o RMT. O resultado aparece aqui.');
    this.indo = true; this.erro = null; this.aoMudar(); let vistos = 0;
    try { for (const q of this.consultas()) { const r = await this.consultar(q); vistos += r.linhas.length; this.receber(r.linhas, q.lista); this.aoMudar(); } } catch (e) { this.erro = e.message; if (!sozinho) throw e; } finally { this.em = Date.now(); this.indo = false; this.aoMudar(); }
    await this.testarTimes(); this.dizer(sozinho);
    return { vistos, lucro: this.lucro().length, time: this.paraTime().length };
  }
  lucro() { const min = this.config().margem; return this.ofertas.lista().filter((x) => x.v === 'sim' && this.cabe(x) && x.a.margem >= min).sort((a, b) => b.a.margem - a.a.margem).slice(0, 12); }
  chave(c, x) { return `${c.id}|${x.id}|${c.assinatura}`; }
  // Quem vale testar no time: cabe no limite, a conta pode usar e não é bem mais fraco que o mais fraco de lá
  candidatos(c) {
    if (c.time.length < 3) return [];
    const piso = Math.min(...c.time.map((f) => J.poderDe(f) ?? 0)) * 0.8; const vi = new Set();
    return this.ofertas.lista().filter((x) => x.ficha && this.cabe(x) && x.ficha.level >= NIVEL_MIN && (!c.nivel || x.ficha.level <= c.nivel + 5) && entrada(x.ficha)).map((x) => [J.poderDe(x.ficha) ?? 0, x]).filter(([p]) => p >= piso).sort((a, b) => b[0] - a[0]).map((x) => x[1])
      .filter((x) => { const k = `${x.ficha.speciesId}|${x.ficha.level}|${x.preco}`; if (vi.has(k)) return false; vi.add(k); return true; }).slice(0, 12);
  }
  async testarTimes() {
    if (this.testando) return; this.testando = true;
    try {
      for (const c of this.contas()) {
        let n = 0;
        for (const x of this.candidatos(c)) {
          if (n >= POR_CONTA) break; const k = this.chave(c, x); if (this.testes.has(k)) continue; n++;
          try { this.testes.set(k, await this.testar(c.id, x.ficha)); } catch (e) { if (e.cedeu) { this.falta = true; return; } this.testes.set(k, null); }
          if (this.testes.size > 2000) this.testes.delete(this.testes.keys().next().value);
          this.aoMudar();
        }
      }
      this.falta = false;
    } finally { this.testando = false; }
  }
  paraTime() {
    const l = [];
    for (const c of this.contas()) for (const x of this.ofertas.lista()) { if (!x.ficha || !this.cabe(x)) continue; const m = this.testes.get(this.chave(c, x)); const g = m?.melhor; if (g && g.media > g.margem && g.media >= 0.01) l.push({ ...x, conta: c.id, atual: m.atual, chance: g.chance, sai: g.sai, ganho: g.media }); }
    const por = new Map(); // cada anúncio uma vez, na conta em que mais ajuda
    for (const x of l.sort((a, b) => b.ganho - a.ganho)) if (!por.has(x.id)) por.set(x.id, x);
    return [...por.values()].slice(0, 12);
  }
  podem(x) { return this.contas().filter((c) => (x.moeda === 'orb' ? c.orbs : c.gold) >= x.preco).map((c) => c.id); }
  dizer(sozinho) {
    const v = (n, m) => (m === 'orb' ? `${n.toLocaleString('pt-BR')} gemas` : `${n >= 1e6 ? `${(n / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mi` : n.toLocaleString('pt-BR')} coins`); const nome = (id) => this.contas().find((c) => c.id === id)?.nome ?? '';
    const l = [...this.paraTime().map((x) => [`t${x.id}`, `Para o time de ${nome(x.conta)}: ${x.nome} Nv ${x.ficha.level.toLocaleString('pt-BR')} por ${v(x.preco, x.moeda)}. No treino sobe de ${Math.round(x.atual * 100)}% para ${Math.round(x.chance * 100)}%.`]), ...this.lucro().map((x) => [`l${x.id}`, `Para lucrar: ${x.nome} por ${v(x.preco, x.moeda)}. Costuma vender perto de ${v(x.a.justo, x.moeda)}.`])].filter(([k]) => !this.ditos.has(k));
    for (const [k] of l) this.ditos.add(k);
    if (!sozinho || !l.length) return;
    this.avisar(l.length === 1 ? l[0][1] : `${l[0][1]} E mais ${l.length - 1} em Vale a pena?`);
  }
  // Chamado de tempos em tempos: olha quando deu a hora e termina os testes que cederam a vez
  async vez() {
    if (this.indo || this.testando || !this.config().avisoMercado || !this.contas().length) return;
    if (Date.now() >= this.proxima()) await this.olhar({ sozinho: true }).catch((e) => { this.erro = e.message; });
    else if (this.falta) { await this.testarTimes(); this.dizer(true); }
  }
  paraTela() { return { em: this.em, proxima: this.proxima(), indo: this.indo, testando: !!this.testando, erro: this.erro, lucro: this.lucro().map((x) => ({ ...x, podem: this.podem(x) })), time: this.paraTime().map((x) => ({ ...x, podem: this.podem(x) })) }; }
}
module.exports = { Melhores, ENTRE };
