// O guia de comps do site: parte da edição que vem com o programa e refaz as notas de um elo por vez, com o que o tracker mostrou por último.
// Roda num processo à parte, aos pedacinhos e descansando o mesmo tempo que trabalhou, para não pesar no computador.
const path = require('path');
const { Worker } = require('worker_threads');
const { abrir } = require('./guarda');

const DIA = 24 * 3600e3;
const ELOS = [['bronze', 500], ['prata', 650], ['ouro', 850], ['platina', 1000], ['diamante', 2000], ['mestre', 5500], ['topo', 11000]];
const MAX_NOVAS = 12;
const chave = (t) => [...t].sort((a, b) => a - b).join('.');
const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));

class Guia {
  // base: a edição do guia que veio com o programa (site-time/guia-base.json). ranqueado: o que foi lido no tracker.
  constructor({ arquivo, base, ranqueado, criar = () => new Worker(path.join(__dirname, 'pvp-trabalho.js')), folga = 1 }) { Object.assign(this, { base, ranqueado, criar, folga }); this.g = abrir(arquivo, { elos: {}, novas: [] }, { compacto: true }); this.indo = null; this.w = null; }
  comps() { return [...this.base.comps, ...this.g.get().novas]; }
  pedir(m) {
    if (!this.w) { this.w = this.criar(); this.w.unref?.(); this.w.on('message', (r) => { const p = this.p; this.p = null; if (r.erro) p?.falha(new Error(r.erro)); else p?.ok(r.r); }); this.w.on('error', (e) => { const p = this.p; this.p = null; this.w = null; p?.falha(e); }); }
    return new Promise((ok, falha) => { this.p = { ok, falha }; this.w.postMessage({ ...m, t: 'guia', id: 1 }); });
  }
  // Os adversários do elo: o que o tracker diz que se usa nele e os times que apareceram
  campoDe(k) { const d = this.ranqueado.get(); const uso = (d.meta[k] ?? (k === 'topo' ? null : d.meta.diamante))?.l ?? []; const reais = this.ranqueado.times()[k].map(([, t]) => t).filter((t) => t.length === 5); return { uso: k === 'topo' ? [] : uso, reais: [...new Map(reais.map((t) => [chave(t), t])).values()] }; }
  proximo(agora = Date.now()) { const e = this.g.get().elos; return ELOS.filter(([k]) => agora - (e[k]?.em ?? this.base.em) > DIA).sort((a, b) => (e[a[0]]?.em ?? 0) - (e[b[0]]?.em ?? 0)).find(([k]) => { const c = this.campoDe(k); return c.reais.length >= 25 || (k !== 'topo' && c.uso.length >= 20); }) ?? null; }
  async vez(podeIr = () => true) {
    if (this.indo) return null; const x = this.proximo(); if (!x || !podeIr()) return null; const [k, L] = x; this.indo = k;
    const passo = async (m) => { while (!podeIr()) await espera(3000); const t = Date.now(); const r = await this.pedir({ k, ...m }); if (this.folga) await espera(Math.min(8000, (Date.now() - t) * this.folga)); return r; };
    try {
      const c = this.campoDe(k); await passo({ op: 'campo', L, uso: c.uso, reais: c.reais }); const h = {}; await this.acharNovas(k, passo);
      for (const y of this.comps()) if (y.h[k] !== undefined) { const r = await passo({ op: 'folga', time: y.t, c: y.c }); h[y.i] = [r.f, r.w]; }
      const pokes = {}; const quem = new Set([...Object.keys(this.base.pokes?.[k] ?? {}).map(Number), ...c.uso.slice(0, 30).map((u) => u[0])]); for (const e of quem) pokes[e] = await passo({ op: 'rende', e });
      this.g.mudar((d) => { d.elos[k] = { em: Date.now(), h, pokes }; }); return k;
    } finally { this.indo = null; this.w?.terminate(); this.w = null; }
  }
  // Time que aparece muito neste elo e ainda não está no guia: ganha posição, papéis e nota como os outros
  async acharNovas(k, passo) {
    if (this.g.get().novas.length >= MAX_NOVAS) return; const m = new Map(); for (const [, t] of this.ranqueado.times()[k]) if (new Set(t).size === 5) { const c = chave(t); m.set(c, (m.get(c) ?? 0) + 1); }
    const tem = this.comps().map((y) => y.t); const nova = [...m].filter(([, n]) => n >= 12).sort((a, b) => b[1] - a[1]).map(([c]) => c.split('.').map(Number)).find((t) => tem.every((y) => t.filter((e) => y.includes(e)).length <= 4)); if (!nova) return;
    let p = null; for (const semente of [1, 2]) { const r = await passo({ op: 'posicao', time: nova, semente }); if (!p || r.chance > p.chance) p = r; } const r = await passo({ op: 'papeis', time: nova, c: p.casas }); const zo = await passo({ op: 'filaZ', time: nova, c: p.casas }); const mega = this.base.comps.find((y) => y.h.topo !== undefined && nova.some((e) => y.t.includes(e) && e >= 3000 && e < 4000)); const onde = mega ? ['mestre', 'topo'] : ELOS.slice(0, 6).map(([q]) => q);
    const h = {}; const w = {}; const r0 = await passo({ op: 'folga', time: nova, c: p.casas }); for (const q of onde) { h[q] = r0.f; w[q] = r0.w; } if (h[k] === undefined) return;
    this.g.mudar((d) => { d.novas.push({ i: 1000 + d.novas.length, g: 'popular', t: nova, c: p.casas, pos: [50, 50], h, w, zo, tr: [], du: { g: [], p: [] }, ...r }); });
  }
  em() { return Math.max(this.base.em, ...Object.values(this.g.get().elos).map((x) => x.em)); }
  paraSite() {
    const e = this.g.get().elos; const comps = this.comps().map((y) => { const h = { ...y.h }; const w = { ...y.w }; for (const [k] of ELOS) { const r = e[k]?.h?.[y.i]; if (r) [h[k], w[k]] = r; } return { ...y, h, w }; }); const pokes = { ...this.base.pokes }; for (const [k] of ELOS) if (e[k]?.pokes) pokes[k] = e[k].pokes;
    return { ...this.base, em: this.em(), comps, pokes };
  }
}
module.exports = { Guia, ELOS };
