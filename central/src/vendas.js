// Vendas feitas no jogo inteiro, guardadas neste computador para calcular o preço justo. Entram pela planilha que você baixa no
// próprio jogo (Tabela de preços → Exportar planilha). O arquivo é um texto simples, uma venda por linha; as de mais de 30 dias saem sozinhas.
const fs = require('fs');
const { STATS } = require('./motor-pvp');
const N = require('./nucleo-mercado');

const MAX_DIAS = 30; // o mesmo que o jogo guarda
const CONHECIDAS = require('./vendas-conhecidas.json');
const MAX_LINHAS = { pokemon: 70000, itens: 40000 };

const CAMPOS = ['id', 'e', 'l', 'n', 'p', 'q', 's', 'z', 'a', 'r', 'm', 'v', 'em', 'pid', 'iv', 'dito'];
const encurtar = (v) => (v.nome !== undefined ? JSON.stringify(v) : JSON.stringify(CAMPOS.map((k) => (k === 'n' || k === 'q' ? Math.round(v[k] * 1000) / 1000 : v[k]))));
const alongar = (a) => Object.fromEntries(CAMPOS.map((k, i) => [k, a[i]]));

const ivsDe = (f) => (f?.ivs && STATS.every((k) => f.ivs[k] >= 1) ? STATS.map((k) => Math.round(f.ivs[k])).join('.') : undefined);
class Vendas {
  constructor(arquivo) {
    this.arquivo = arquivo;
    this.ids = new Set();
    this.porEspecie = new Map(); // especie -> linhas
    this.itens = [];
    this.lidoEm = {}; // chave (espécie ou 'itens') -> quando foi buscada
    this.sujo = false;
    this.carregar();
    this.lembrarConhecidas();
  }
  // Vendas de raros que se sabe que aconteceram. Só entram quando já há vendas suficientes para comparar
  lembrarConhecidas() { if (this.ids.size > 300) for (const v of CONHECIDAS) if (!this.vendeu(v.pid)) this.guardar({ ...v }); }
  // A última venda conhecida de um Pokémon, pelo número dele
  vendeu(pid) { this.porPid ??= new Map(); return this.porPid.get(Number(pid)) ?? null; }
  // Uma venda que você sabe que aconteceu e não está na Tabela de preços
  dizer(f, m, valor) { const id = `c:${f.id}`; this.tirar(id); const novo = this.guardar(N.deFicha(f, { id, m, v: valor, em: Date.now(), pid: Number(f.id), iv: ivsDe(f), dito: 1 })); this.sujo = true; return novo; }
  tirar(id) { if (!this.ids.has(id)) return; this.ids.delete(id); for (const [e, l] of this.porEspecie) { const i = l.findIndex((v) => v.id === id); if (i >= 0) { const [v] = l.splice(i, 1); if (this.porPid?.get(v.pid) === v) this.porPid.delete(v.pid); if (!l.length) this.porEspecie.delete(e); } } }

  carregar() {
    let texto;
    try { texto = fs.readFileSync(this.arquivo, 'utf8'); } catch { return; }
    const limite = Date.now() - MAX_DIAS * N.DIA_MS;
    for (const l of texto.split('\n')) {
      if (!l) continue;
      try {
        const v = l[0] === '[' ? alongar(JSON.parse(l)) : JSON.parse(l);
        if (v.lido) { Object.assign(this.lidoEm, v.lido); continue; }
        if (v.em > limite) this.guardar(v);
      } catch { /* linha cortada: ignora só ela */ }
    }
  }

  guardar(v) {
    if (this.ids.has(v.id)) {
      const velha = v.iv && this.porEspecie.get(v.e)?.find((x) => x.id === v.id);
      if (velha && !velha.iv) { velha.iv = v.iv; this.sujo = true; } // vendas guardadas por versões antigas não tinham os IVs
      return false;
    }
    this.ids.add(v.id);
    if (v.nome !== undefined) this.itens.push(v);
    else {
      let a = this.porEspecie.get(v.e);
      if (!a) this.porEspecie.set(v.e, (a = []));
      a.push(v);
      if (v.pid) { this.porPid ??= new Map(); if (!v.dito && this.ids.has(`c:${v.pid}`)) this.tirar(`c:${v.pid}`); const u = this.porPid.get(v.pid); if (!u || v.em > u.em) this.porPid.set(v.pid, v); }
    }
    return true;
  }

  // Vendas da planilha do jogo, que não traz o número de cada uma: a mesma venda pode vir em duas planilhas. Conta quantas iguais
  // Linhas da Tabela de preços, como o jogo mostra quando você a abre. A mesma venda pode já ter vindo pela planilha: mesmo minuto e valor.
  somar(linhas) {
    let novas = 0;
    for (const l of Array.isArray(linhas) ? linhas : []) {
      const bruto = Number(l?.bruto);
      const em = typeof l?.em === 'number' ? l.em : Date.parse(l?.em);
      if (!l?.id || !(bruto > 0) || !(em > 0) || l.ficha?.leilao) continue;
      const m = l.moeda === 'orb' ? 'orb' : 'gold'; const min = Math.floor(em / 60e3);
      if (!this.ids.has(l.id)) {
        const igual = (l.ficha ? this.daEspecie(l.ficha.speciesId) : this.itens).find((x) => x.m === m && x.v === bruto && Math.floor(x.em / 60e3) === min && (!l.ficha || x.l === Number(l.ficha.level)));
        if (igual) { // a planilha não traz IVs, TMs, refino nem o número do Pokémon: completa a linha que já estava aqui
          if (l.ficha && !igual.iv && ivsDe(l.ficha)) { Object.assign(igual, N.deFicha(l.ficha), { pid: Number(l.pokemonId ?? l.ficha.id) || null, iv: ivsDe(l.ficha), i: undefined, t: undefined }); if (igual.pid) (this.porPid ??= new Map()).set(igual.pid, igual); this.sujo = true; }
          continue;
        }
      }
      const base = { id: l.id, m: l.moeda === 'orb' ? 'orb' : 'gold', v: bruto, em };
      if (l.ficha) novas += this.guardar(N.deFicha(l.ficha, { ...base, pid: Number(l.pokemonId ?? l.ficha.id) || null, iv: ivsDe(l.ficha) })) ? 1 : 0;
      else {
        const x = /^\s*([\d.]+)\s*[×x]\s+(.+)$/.exec(String(l.descricao ?? ''));
        if (x) novas += this.guardar({ ...base, nome: x[2].trim(), q: Number(x[1].replace(/\./g, '')) || 1 }) ? 1 : 0;
      }
    }
    if (novas) this.sujo = true;
    return novas;
  }

  // (mesmo minuto, mesmo Pokémon ou item, mesmo preço) já estão guardadas e só entra a diferença. Devolve quantas eram novas.
  somarPlanilha(linhas) {
    if (!linhas.length) return 0;
    let de = Infinity; let ate = 0;
    for (const v of linhas) { de = Math.min(de, v.em); ate = Math.max(ate, v.em); }
    const chave = (v) => `${Math.floor(v.em / 60e3)}|${v.nome !== undefined ? `${v.nome}|${v.q}` : `${v.e}|${v.l}|${Math.round(v.n * 100)}`}|${v.m}|${v.v}`;
    const tem = new Map();
    const olha = (v) => { if (v.em >= de - 60e3 && v.em <= ate + 60e3) { const k = chave(v); tem.set(k, (tem.get(k) ?? 0) + 1); } };
    this.itens.forEach(olha);
    for (const a of this.porEspecie.values()) a.forEach(olha);
    const conta = new Map();
    let novas = 0;
    for (const v of linhas) {
      const k = chave(v);
      const n = (conta.get(k) ?? 0) + 1;
      conta.set(k, n);
      if (n <= (tem.get(k) ?? 0)) continue;
      novas += this.guardar({ ...v, id: `p:${k}:${n}` }) ? 1 : 0;
    }
    if (novas) this.sujo = true;
    return novas;
  }
  // De quando até quando vão as vendas guardadas
  periodo() {
    let de = Infinity; let ate = 0; let pokemon = 0;
    for (const a of this.porEspecie.values()) for (const v of a) { pokemon++; if (v.em < de) de = v.em; if (v.em > ate) ate = v.em; }
    let itens = 0; let itensAte = 0;
    for (const v of this.itens) { itens++; if (v.em > itensAte) itensAte = v.em; }
    return { de: pokemon ? de : null, ate: ate || null, itensAte: itensAte || null, pokemon, itens };
  }

  daEspecie(e) { return this.porEspecie.get(Number(e)) ?? []; }
  total() { return this.ids.size; }

  salvar() {
    if (!this.sujo) return;
    this.lembrarConhecidas();
    this.sujo = false;
    const limite = Date.now() - MAX_DIAS * N.DIA_MS;
    const novas = (l, n) => { const x = l.filter((v) => v.em > limite); return x.length > n ? x.sort((a, b) => b.em - a.em).slice(0, n) : x; };
    const linhas = novas([...this.porEspecie.values()].flat(), MAX_LINHAS.pokemon).concat(novas(this.itens, MAX_LINHAS.itens));
    const tmp = `${this.arquivo}.tmp`;
    try {
      fs.writeFileSync(tmp, linhas.map(encurtar).concat(JSON.stringify({ lido: this.lidoEm })).join('\n'));
      fs.renameSync(tmp, this.arquivo);
    } catch (err) { this.sujo = true; console.error('não foi possível salvar as vendas:', err.message); }
  }
}

module.exports = { Vendas };
