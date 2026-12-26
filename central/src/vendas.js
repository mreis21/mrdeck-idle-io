// Vendas feitas no jogo inteiro (o histórico geral do mercado), guardadas neste computador para calcular o preço justo.
// O arquivo é um texto simples, uma venda por linha; vendas com mais de 21 dias saem sozinhas.
const fs = require('fs');
const N = require('./nucleo-mercado');

const MAX_DIAS = 21;
const MAX_LINHAS = 60000;

const CAMPOS = ['id', 'e', 'l', 'n', 'p', 'q', 's', 'z', 'a', 'r', 'm', 'v', 'em', 'pid', 'iv'];
const STATS = ['hp', 'atk', 'def', 'spAtk', 'spDef', 'speed'];
const ivsDe = (f) => (f?.ivs && STATS.every((k) => f.ivs[k] >= 1) ? STATS.map((k) => Math.round(f.ivs[k])).join('.') : undefined);
const encurtar = (v) => (v.nome !== undefined ? JSON.stringify(v) : JSON.stringify(CAMPOS.map((k) => (k === 'n' || k === 'q' ? Math.round(v[k] * 1000) / 1000 : v[k]))));
const alongar = (a) => Object.fromEntries(CAMPOS.map((k, i) => [k, a[i]]));

class Vendas {
  constructor(arquivo) {
    this.arquivo = arquivo;
    this.ids = new Set();
    this.porEspecie = new Map(); // especie -> linhas
    this.itens = [];
    this.lidoEm = {}; // chave (espécie ou 'itens') -> quando foi buscada
    this.sujo = false;
    this.carregar();
  }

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
    }
    return true;
  }

  // Linhas como o jogo manda. Devolve quantas eram novas.
  somar(linhas) {
    let novas = 0;
    for (const l of Array.isArray(linhas) ? linhas : []) {
      const bruto = Number(l?.bruto);
      const em = typeof l?.em === 'number' ? l.em : Date.parse(l?.em);
      if (!l?.id || !(bruto > 0) || !(em > 0)) continue;
      const base = { id: l.id, m: l.moeda === 'orb' ? 'orb' : 'gold', v: bruto, em };
      if (l.ficha) novas += this.guardar(N.deFicha(l.ficha, { ...base, pid: l.pokemonId ?? l.ficha.id ?? null, iv: ivsDe(l.ficha) })) ? 1 : 0;
      else {
        const x = /^\s*([\d.]+)\s*[×x]\s+(.+)$/.exec(String(l.descricao ?? ''));
        if (x) novas += this.guardar({ ...base, nome: x[2].trim(), q: Number(x[1].replace(/\./g, '')) || 1 }) ? 1 : 0;
      }
    }
    if (novas) this.sujo = true;
    return novas;
  }

  daEspecie(e) { return this.porEspecie.get(Number(e)) ?? []; }
  total() { return this.ids.size; }
  marcarLido(chave) { this.lidoEm[chave] = Date.now(); this.sujo = true; }
  idade(chave) { return Date.now() - (this.lidoEm[chave] ?? 0); }

  salvar() {
    if (!this.sujo) return;
    this.sujo = false;
    const limite = Date.now() - MAX_DIAS * N.DIA_MS;
    let linhas = [...this.porEspecie.values()].flat().concat(this.itens).filter((v) => v.em > limite);
    if (linhas.length > MAX_LINHAS) linhas = linhas.sort((a, b) => b.em - a.em).slice(0, MAX_LINHAS);
    const tmp = `${this.arquivo}.tmp`;
    try {
      fs.writeFileSync(tmp, linhas.map(encurtar).concat(JSON.stringify({ lido: this.lidoEm })).join('\n'));
      fs.renameSync(tmp, this.arquivo);
    } catch (err) { this.sujo = true; console.error('não foi possível salvar as vendas:', err.message); }
  }
}

module.exports = { Vendas };
