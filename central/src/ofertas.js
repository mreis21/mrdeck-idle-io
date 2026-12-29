// "Vale a pena?": os anúncios do RMT que passaram na sua tela ou numa consulta que você pediu, com o preço justo, o lucro e se melhoram o
// seu time. O programa só faz a conta. Quem compra é você, no jogo.
const N = require('./nucleo-mercado');
const { nomeDe } = require('./motor-pvp');

const VALE = 30 * 60e3; // depois disso o anúncio já pode ter saído
const MAX = 600;

class Ofertas {
  constructor({ precos, vendas }) { Object.assign(this, { precos, vendas }); this.m = new Map(); }
  receber(conta, l, nomeItem) {
    const agora = Date.now(); let n = 0;
    for (const x of Array.isArray(l) ? l : []) {
      const preco = Number(x?.preco);
      if (!x?.id || !(preco > 0) || (x.estado && x.estado !== 'aberto')) { this.m.delete(x?.id); continue; }
      const nome = x.ficha ? nomeDe(x.ficha.speciesId) : nomeItem(x.itemId);
      if (!nome) continue;
      this.m.set(x.id, { id: x.id, conta, em: agora, moeda: x.moeda === 'orb' ? 'orb' : 'gold', preco, qtd: Number(x.qtd) || 1, vendedor: String(x.vendedor ?? '').slice(0, 30), nome, itemId: x.itemId ?? null, ficha: x.ficha ? { ...x.ficha, id: x.pokemonId ?? x.ficha.id } : null }); n++;
    }
    for (const [k, x] of this.m) if (agora - x.em > VALE) this.m.delete(k);
    while (this.m.size > MAX) this.m.delete(this.m.keys().next().value);
    if (n) this.versao = (this.versao ?? 0) + 1;
    return n;
  }
  achar(id) { return this.m.get(Number(id)) ?? this.m.get(id) ?? null; }
  avaliar(x) {
    if (x.ficha) {
      const a = this.precos.valeComprar(x.ficha, x.moeda, x.preco);
      return { justo: a.justo, confianca: a.confianca, lucro: a.lucro ?? null, margem: a.margem ?? null, vender: a.vender ?? x.moeda };
    }
    if (N.ehPedra(x.nome)) return { justo: null, confianca: 'nenhuma', lucro: null, margem: null, pedra: true };
    const e = N.estimarItem(x.nome, this.vendas.itens, x.moeda, this.precos.agora());
    if (!e.justo || e.n < 3) return { justo: null, confianca: 'nenhuma', lucro: null, margem: null };
    const lucro = N.liquido(Math.floor(e.baixo ?? e.justo), x.moeda, N.regrasPara('item')) - x.preco;
    return { justo: Math.round(e.justo), confianca: e.confianca, lucro, margem: (lucro / x.preco) * 100, vender: x.moeda };
  }
  // sim: dá lucro com preço conhecido; talvez: daria, mas o preço é incerto; nao
  veredito(a) {
    if (a.pedra) return ['nao', 'pedra fica presa à conta e não dá para revender'];
    if (a.justo === null || a.lucro === null) return ['semdados', 'ainda sem vendas parecidas para comparar'];
    if (a.lucro <= 0) return ['nao', 'está no preço normal ou acima'];
    if (a.confianca === 'baixa') return ['talvez', 'parece barato, mas há poucas vendas parecidas'];
    return a.margem >= 10 ? ['sim', 'abaixo do preço que costuma vender'] : ['talvez', 'o lucro é pequeno'];
  }
  lista() {
    const agora = Date.now(); const chave = `${this.versao ?? 0}|${this.precos.versao}|${Math.floor(agora / 60e3)}`;
    if (this.cache?.chave === chave) return this.cache.l;
    const ordem = { sim: 0, talvez: 1, semdados: 2, nao: 3 };
    const l = [...this.m.values()].filter((x) => agora - x.em <= VALE).map((x) => { const a = this.avaliar(x); const [v, porque] = this.veredito(a); return { ...x, a, v, porque }; })
      .sort((p, q) => ordem[p.v] - ordem[q.v] || (q.a.margem ?? -1e9) - (p.a.margem ?? -1e9));
    this.cache = { chave, l };
    return l;
  }
}

module.exports = { Ofertas, VALE };
