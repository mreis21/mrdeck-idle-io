// Compras e vendas das SUAS contas no mercado, guardadas neste computador, e o lucro por período.
//   - entram pelo histórico do mercado que você abre no jogo, pelas compras que o jogo confirma, pela planilha de preços ou anotadas por você;
//   - lucro de revenda = o que entrou (já sem a taxa) menos o que você pagou pela mesma coisa;
//   - o que foi vendido sem compra no mercado (capturado, caçado) aparece como venda, separado do lucro de revenda.
const fs = require('fs');
const N = require('./nucleo-mercado');

const MAX_DIAS = 100;
const MAX_LINHAS = 20000;
const PERTO_MS = 5 * 60e3;
const instante = (v) => (typeof v === 'number' ? v : Date.parse(v));
const itemDe = (d) => { const x = /^\s*([\d.]+)\s*[×x]\s+(.+)$/.exec(String(d ?? '')); return x ? { qtd: Number(x[1].replace(/\./g, '')) || 1, nome: x[2].trim() } : null; };

// O jogo diz de que lado a conta estava de mais de um jeito possível: usa o que vier e, sem nada, a taxa (só quem vende paga)
function ladoDe(l, nick) {
  const eu = String(nick ?? '').toLowerCase();
  const nome = (v) => String(typeof v === 'object' && v ? v.nick ?? v.nome ?? '' : v ?? '').toLowerCase();
  const txt = [l.lado, l.papel, l.op, l.operacao, l.acao, l.sentido, l.evento, l.k, l.direcao].filter((x) => typeof x === 'string').join(' ').toLowerCase();
  if (/compr|buy/.test(txt)) return 'compra';
  if (/vend|sell|sold/.test(txt)) return 'venda';
  for (const k of ['vendi', 'souVendedor', 'venda']) if (typeof l[k] === 'boolean') return l[k] ? 'venda' : 'compra';
  for (const k of ['comprei', 'souComprador', 'compra']) if (typeof l[k] === 'boolean') return l[k] ? 'compra' : 'venda';
  if (eu && nome(l.vendedor) === eu) return 'venda';
  if (eu && nome(l.comprador) === eu) return 'compra';
  if (l.valor !== undefined && l.valor !== null) return Number(l.valor) >= 0 && Number(l.valor) < Number(l.bruto) ? 'venda' : 'compra';
  return null;
}

class Historico {
  constructor(arquivo) {
    this.arquivo = arquivo;
    this.linhas = [];
    this.ids = new Set();
    this.sujo = false;
    try {
      const d = JSON.parse(fs.readFileSync(arquivo, 'utf8'));
      const limite = Date.now() - MAX_DIAS * N.DIA_MS;
      for (const l of d.linhas ?? []) if (l.em > limite) { this.linhas.push(l); this.ids.add(l.id); }
    } catch { /* primeira vez */ }
  }

  // Linhas suas achadas na planilha. A mesma venda pode já estar aqui (de outra planilha ou do MRdeck antigo): conta, lado, moeda,
  // Linhas do histórico do jogo. Devolve quantas eram novas.
  somar(conta, nick, linhas, regras) {
    let novas = 0;
    for (const l of Array.isArray(linhas) ? linhas : []) {
      const bruto = Number(l?.bruto ?? l?.total);
      const em = instante(l?.em);
      if (!l?.id || !(bruto > 0) || !(em > 0)) continue;
      const lado = ladoDe(l, nick);
      if (!lado) continue;
      const id = `${conta}:${lado[0]}:${l.id}`;
      if (this.ids.has(id)) continue;
      const it = l.ficha ? null : itemDe(l.descricao);
      const moeda = l.moeda === 'orb' ? 'orb' : 'gold'; const min = Math.floor(em / 60e3);
      if (this.linhas.some((x) => x.conta === conta && x.lado === lado && x.moeda === moeda && x.bruto === bruto && !x.visto && Math.floor(x.em / 60e3) === min)) continue; // já veio pela planilha
      const r = { id, conta, em, lado, tipo: l.ficha || l.pokemonId ? 'pokemon' : 'item', nome: l.ficha?.nome ?? it?.nome ?? String(l.descricao ?? 'Item').slice(0, 60), qtd: it?.qtd ?? (Number(l.qtd) || 1), moeda, bruto,
        valor: lado === 'venda' ? Number(l.valor) > 0 ? Number(l.valor) : N.liquido(bruto, moeda, N.regrasPara(l.tipo ?? (l.pokemonId || l.ficha ? 'pokemon' : 'item'), regras)) : bruto, pid: Number(l.pokemonId ?? l.ficha?.id) || null, nivel: Number(l.ficha?.level) || null };
      if (lado === 'compra') this.linhas = this.linhas.filter((x) => { const igual = x.visto && x.conta === conta && x.moeda === moeda && x.bruto === bruto && Math.abs(x.em - em) < PERTO_MS; if (igual) this.ids.delete(x.id); return !igual; });
      this.linhas.push(r);
      this.ids.add(id);
      novas++;
    }
    if (novas) this.arrumar();
    return novas;
  }

  // Compra que o programa viu o jogo confirmar (sua ou do Radar do RMT)
  somarCompra(conta, e, agora = Date.now()) {
    const bruto = Number(e.total);
    if (!(bruto > 0)) return false;
    const moeda = e.moeda === 'orb' ? 'orb' : 'gold';
    if (this.linhas.some((x) => x.lado === 'compra' && x.conta === conta && x.moeda === moeda && x.bruto === bruto && Math.abs(x.em - agora) < (x.visto ? 1500 : PERTO_MS))) return false;
    const it = itemDe(e.descricao);
    const id = `${conta}:v:${agora}:${bruto}`;
    this.linhas.push({ id, conta, em: agora, lado: 'compra', tipo: it && !e.pid ? 'item' : 'pokemon', nome: e.nome ?? it?.nome ?? String(e.descricao ?? 'Compra').slice(0, 60), qtd: it?.qtd ?? 1, moeda, bruto, valor: bruto, pid: e.pid ?? null, nivel: e.nivel ?? null, visto: 1 });
    this.ids.add(id);
    this.arrumar();
    return true;
  }

  // valor e minuto iguais. Devolve quantas eram novas.
  somarPlanilha(linhas) {
    const chave = (l) => `${l.conta}|${l.lado}|${l.moeda}|${l.bruto}|${l.qtd}|${Math.floor(l.em / 60e3)}`;
    const tem = new Map();
    for (const l of this.linhas) { const k = chave(l); const a = tem.get(k); if (a) a.push(l); else tem.set(k, [l]); }
    let novas = 0;
    for (const l of linhas) {
      const k = chave(l);
      // a compra que o MRdeck antigo viu na hora podia cair no minuto vizinho
      const igual = tem.get(k)?.pop() ?? this.linhas.find((x) => x.visto && x.lado === l.lado && x.conta === l.conta && x.moeda === l.moeda && x.bruto === l.bruto && Math.abs(x.em - l.em) < PERTO_MS && !x.casada);
      if (igual) { if (igual.visto) igual.casada = 1; igual.fp ??= l.pid; igual.nivel ??= l.nivel; if (/ Nv \d+$/.test(igual.nome)) igual.nome = l.nome; this.sujo = true; this.cache = null; continue; }
      const id = `${l.conta}:p:${k}:${this.linhas.length}`;
      this.linhas.push({ ...l, id, fp: l.pid, pid: null });
      this.ids.add(id);
      novas++;
    }
    if (novas) this.arrumar();
    return novas;
  }
  // Uma compra ou venda anotada por você
  anotar({ conta, lado, tipo = 'pokemon', nome, moeda, bruto, qtd = 1, nivel = null, em = Date.now() }) {
    bruto = Math.round(Number(bruto));
    if (!String(nome ?? '').trim()) throw new Error('Diga o que foi comprado ou vendido.');
    if (!(bruto > 0)) throw new Error('Diga o valor total.');
    moeda = moeda === 'orb' ? 'orb' : 'gold';
    lado = lado === 'venda' ? 'venda' : 'compra';
    const id = `${conta}:m:${em}:${bruto}`;
    this.linhas.push({ id, conta: Number(conta), em, lado, tipo: tipo === 'item' ? 'item' : 'pokemon', nome: String(nome).trim().slice(0, 60), qtd: Math.max(1, Math.round(Number(qtd)) || 1), moeda, bruto, valor: lado === 'venda' ? N.liquido(bruto, moeda, N.regrasPara(tipo)) : bruto, pid: null, nivel: Number(nivel) || null, meu: 1 });
    this.ids.add(id);
    this.arrumar();
  }
  apagar(id) { this.linhas = this.linhas.filter((l) => l.id !== id); this.ids.delete(id); this.arrumar(); }

  arrumar() {
    this.linhas.sort((a, b) => a.em - b.em);
    if (this.linhas.length > MAX_LINHAS) for (const x of this.linhas.splice(0, this.linhas.length - MAX_LINHAS)) this.ids.delete(x.id);
    this.sujo = true;
    this.cache = null;
  }
  salvar() {
    if (!this.sujo) return;
    this.sujo = false;
    try { fs.writeFileSync(`${this.arquivo}.tmp`, JSON.stringify({ linhas: this.linhas })); fs.renameSync(`${this.arquivo}.tmp`, this.arquivo); } catch (err) { this.sujo = true; console.error('não foi possível salvar o histórico:', err.message); }
  }

  // Liga cada venda ao que foi pago. Pokémon: pelo número dele, pelo nascimento (que a planilha mostra) ou, no que você anotou, pelo nome. Item: a compra mais antiga ainda não vendida, na mesma conta e moeda.
  // `cruzadas`: vendas em gemas de coisas compradas em coins; `cambio`: para as que a Central não acompanhou
  casar(diarias = new Map(), cruzadas = [], cambio = null) {
    const usadas = new Set();
    const porPid = new Map();
    const porFp = new Map(); // nascimento -> compra ainda não vendida
    const porNome = new Map();
    const tira = (c) => { for (const m of [porPid, porFp, porNome]) for (const [k, v] of m) if (v === c) m.delete(k); };
    const compraDe = (l) => porPid.get(l.pid) ?? porFp.get(l.fp) ?? (l.tipo === 'pokemon' && (l.meu || porNome.get(`${l.conta}|${l.nome}`)?.meu) ? porNome.get(`${l.conta}|${l.nome}`) : undefined);
    const lotes = new Map();
    const out = [];
    for (const l of this.linhas) {
      const x = { ...l };
      if (l.lado === 'compra') {
        if (l.tipo === 'pokemon') { if (l.pid) porPid.set(l.pid, l); if (l.fp) porFp.set(l.fp, l); porNome.set(`${l.conta}|${l.nome}`, l); } else { const k = `${l.conta}|${l.moeda}|${l.nome}`; const a = lotes.get(k); const lote = { resta: l.qtd, un: l.bruto / l.qtd }; if (a) a.push(lote); else lotes.set(k, [lote]); }
      } else if (l.tipo === 'pokemon' && compraDe(l)) {
        const c = compraDe(l);
        tira(c);
        if (c.moeda === l.moeda) { x.custo = c.bruto + (l.moeda === 'gold' ? diarias.get(l.pid) ?? 0 : 0); x.lucro = l.valor - x.custo; } else if (c.moeda === 'gold') { // comprou em coins e vendeu em gemas
          const taxa = cruzadas.find((p) => p.pid === l.pid)?.cambio ?? cambio;
          x.custoCoins = c.bruto + (diarias.get(l.pid) ?? 0);
          if (taxa) x.lucro = l.valor - x.custoCoins / taxa;
        }
      } else if (l.tipo !== 'pokemon') {
        const cr = l.moeda === 'orb' ? cruzadas.find((p) => p.tipo === 'item' && !usadas.has(p) && p.conta === l.conta && p.nome === l.nome && p.qtd === l.qtd && p.recebido === l.valor && Math.abs(p.vendidoEm - l.em) < 3600e3) : null;
        if (cr) {
          usadas.add(cr);
          x.custoCoins = cr.custo;
          x.lucro = l.valor - cr.custo / cr.cambio;
          const g = lotes.get(`${l.conta}|gold|${l.nome}`) ?? []; // essas unidades já saíram do estoque comprado em coins
          for (let falta = l.qtd; falta > 0 && g.length;) { const n = Math.min(falta, g[0].resta); falta -= n; if ((g[0].resta -= n) <= 0) g.shift(); }
          out.push(x);
          continue;
        }
        const a = lotes.get(`${l.conta}|${l.moeda}|${l.nome}`) ?? [];
        let falta = l.qtd;
        let custo = 0;
        while (falta > 0 && a.length) { const n = Math.min(falta, a[0].resta); custo += n * a[0].un; falta -= n; if ((a[0].resta -= n) <= 0) a.shift(); }
        const casadas = l.qtd - falta;
        if (casadas > 0) { x.custo = custo; x.casadas = casadas; x.lucro = l.valor * casadas / l.qtd - custo; }
      }
      out.push(x);
    }
    return out;
  }

  // Tudo que a tela mostra: cartões por período (com o período anterior do mesmo tamanho), um ponto por dia e as linhas
  resumo({ conta = 0, agora = Date.now(), diarias, cruzadas, cambio } = {}) {
    const chave = `${conta}|${new Date(agora).toDateString()}`;
    if (this.cache?.chave === chave) return this.cache.r;
    const r = this.contar(conta, agora, diarias, cruzadas, cambio);
    this.cache = { chave, r };
    return r;
  }
  contar(conta, agora, diarias, cruzadas, cambio) {
    const todas = this.casar(diarias, cruzadas, cambio).filter((l) => !conta || l.conta === conta);
    const inicio = (t, menos = 0) => { const d = new Date(t); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - menos); return d.getTime(); };
    const soma = (de, ate) => {
      const r = {};
      for (const m of ['gold', 'orb']) r[m] = { lucro: 0, revendas: 0, vendido: 0, vendas: 0, comprado: 0, compras: 0 };
      for (const l of todas) {
        if (l.em < de || l.em >= ate) continue;
        const x = r[l.moeda];
        if (l.lado === 'compra') { x.comprado += l.bruto; x.compras++; } else { x.vendido += l.valor; x.vendas++; if (l.lucro !== undefined) { x.lucro += l.lucro; x.revendas++; } }
      }
      return r;
    };
    const amanha = inicio(agora, -1);
    const periodos = [['hoje', 'Hoje', 1], ['semana', 'Últimos 7 dias', 7], ['mes', 'Últimos 30 dias', 30]].map(([id, nome, n]) => ({ id, nome, agora: soma(inicio(agora, n - 1), amanha), antes: soma(inicio(agora, 2 * n - 1), inicio(agora, n - 1)) }));
    const dias = Array.from({ length: 30 }, (_, i) => { const de = inicio(agora, 29 - i); return { dia: de, ...soma(de, inicio(agora, 28 - i)) }; });
    return { periodos, dias, desde: todas[0]?.em ?? null, total: todas.length, linhas: todas.slice(-300).reverse() };
  }
}

module.exports = { Historico };
