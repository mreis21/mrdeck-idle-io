// O guia de comps do site. Uma vez por dia refaz tudo com o que o tracker mostrou por último e com os Pokémons que existem no servidor:
// a nota de cada comp em cada elo e os melhores times para cada teto de nível, do mais alto para o mais baixo.
// Roda num processo à parte, aos pedacinhos e descansando tanto quanto trabalhou, para não pesar no computador. Cada parte pronta fica salva.
const path = require('path');
const { Worker } = require('worker_threads');
const { abrir } = require('./guarda');

const ELOS = [['bronze', 500], ['prata', 650], ['ouro', 850], ['platina', 1000], ['diamante', 2000], ['mestre', 5500], ['topo', 11000]];
const TETOS = [15000, 12000, 10000, 8000, 6500, 5000, 4000, 3000, 2500, 2000, 1500, 1000, 700, 500];
const VIRA = 5; // a hora em que o dia do guia vira: de madrugada, com o computador mais livre
const MAX_NOVAS = 12; const MEMORIA = 4; // quantos dias de lutas pesam na nota
const chave = (t) => [...t].sort((a, b) => a - b).join('.');
const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));
// O começo do dia do guia: as 5 da manhã mais recentes
const inicioDoDia = (agora) => { const d = new Date(agora); if (d.getHours() < VIRA) d.setDate(d.getDate() - 1); d.setHours(VIRA, 0, 0, 0); return d.getTime(); };
// Junta a medida de hoje com as dos dias anteriores, para a nota se apoiar em cada vez mais lutas
const somar = (antes, hoje, dias) => (antes === undefined || antes === null ? hoje : (antes * (dias - 1) + hoje) / dias);

class Guia {
  // base: a edição que veio com o programa (site-time/guia-base.json). ranqueado: o que foi lido no tracker. elenco(): as colunas do ranking, com todos os Pokémons conhecidos.
  constructor({ arquivo, base, ranqueado, elenco = () => null, criar = () => new Worker(path.join(__dirname, 'pvp-trabalho.js')), folga = 1, tetos = TETOS, peso = 1 }) {
    Object.assign(this, { base, ranqueado, elenco, criar, folga, tetos, peso }); this.g = abrir(arquivo, { base: 0, elos: {}, novas: [], faixas: {}, lutas: 0, hoje: [0, 0] }, { compacto: true }); this.indo = null; this.w = null;
    if (this.g.get().base !== base.em) this.g.mudar((d) => { Object.assign(d, { base: base.em, elos: {}, novas: [], faixas: {} }); }); // edição nova do guia: as notas guardadas eram das comps antigas
  }
  comps() { return [...this.base.comps, ...this.g.get().novas]; }
  pedir(m) {
    if (!this.w) { this.w = this.criar(); this.w.unref?.(); this.w.on('message', (r) => { const p = this.p; this.p = null; if (r.erro) p?.falha(new Error(r.erro)); else p?.ok(r.r); }); this.w.on('error', (e) => { const p = this.p; this.p = null; this.w = null; p?.falha(e); }); }
    return new Promise((ok, falha) => { this.p = { ok, falha }; this.w.postMessage({ ...m, t: 'guia', id: 1 }); });
  }
  timesPorElo(agora = Date.now()) { if (!this.lidos || agora - this.lidos.em > 10 * 60e3) this.lidos = { em: agora, t: this.ranqueado.times() }; return this.lidos.t; }
  // Os adversários do elo: o que o tracker diz que se usa nele e os times que apareceram
  campoDe(k) { const d = this.ranqueado.get(); const uso = (d.meta[k] ?? (k === 'topo' ? null : d.meta.diamante))?.l?.slice(0, 80) ?? []; const reais = this.timesPorElo()[k].map(([, t]) => t).filter((t) => t.length === 5); return { uso: k === 'topo' ? [] : uso, reais: [...new Map(reais.map((t) => [chave(t), t])).values()].slice(-1500) }; }
  ultimaDoElo(k) { return this.g.get().elos[k]?.em ?? this.base.em; }
  ultimaDoTeto(t) { return this.g.get().faixas[t]?.em ?? this.base.servidor?.em ?? 0; }
  // O que ainda não foi feito hoje: o mais atrasado primeiro
  proximo(agora = Date.now()) {
    const dia = inicioDoDia(agora); const l = [...(this.elenco() ? this.tetos.map((t) => ({ t: 'teto', teto: t, em: this.ultimaDoTeto(t) })) : []), ...ELOS.map(([k, L]) => ({ t: 'elo', k, L, em: this.ultimaDoElo(k) }))].filter((x) => x.em < dia).sort((a, b) => a.em - b.em);
    return l.find((x) => { if (x.t === 'teto') return (this.ranqueado.lidos?.().partidas ?? 0) >= 300; const c = this.campoDe(x.k); return c.reais.length >= 25 || (x.k !== 'topo' && c.uso.length >= 20); }) ?? null;
  }
  // Quanto falta para o guia de hoje ficar pronto
  andamento(agora = Date.now()) { const dia = inicioDoDia(agora); const l = [...this.tetos.map((t) => this.ultimaDoTeto(t)), ...ELOS.map(([k]) => this.ultimaDoElo(k))]; const d = this.g.get(); return { feitas: l.filter((em) => em >= dia).length, total: l.length, indo: this.indo, lutas: d.lutas, hoje: d.hoje[0] >= dia ? d.hoje[1] : 0 }; }
  async vez(podeIr = () => true) {
    if (this.indo) return null; const x = this.proximo(); if (!x || !podeIr()) return null; this.indo = x.t === 'teto' ? String(x.teto) : x.k;
    const passo = async (m) => { while (!podeIr()) await espera(3000); const t = Date.now(); const r = await this.pedir({ k: x.k, ...m }); if (this.folga) await espera(Math.min(20000, (Date.now() - t) * this.folga)); return r; };
    try { const r = x.t === 'teto' ? await this.fazTeto(x.teto, passo) : await this.fazElo(x.k, x.L, passo); const feitas = await this.pedir({ op: 'lutas' }); const dia = inicioDoDia(Date.now()); this.g.mudar((d) => { d.lutas += feitas; d.hoje = d.hoje[0] >= dia ? [d.hoje[0], d.hoje[1] + feitas] : [Date.now(), feitas]; }); this.g.gravar(); return r; } finally { this.indo = null; this.w?.terminate(); this.w = null; }
  }
  async fazElo(k, L, passo) {
    const c = this.campoDe(k); const dia = Math.floor(Date.now() / 864e5); await passo({ op: 'campo', L, uso: c.uso, reais: c.reais, semente: 21 + (dia % 997) }); const h = {}; const ontem = this.g.get().elos[k]; const pesa = Math.min(MEMORIA, (ontem?.dias ?? 0) + 1); await this.acharNovas(k, passo);
    for (const y of this.comps()) if (y.h[k] !== undefined) { const r = await passo({ op: 'folga', time: y.t, c: y.c, n: 400 * this.peso }); const a = ontem?.h?.[y.i]; h[y.i] = [Math.round(somar(a?.[0], r.f, pesa) * 10) / 10, Math.round(somar(a?.[1], r.w, pesa)), (a?.[2] ?? 0) + r.n]; }
    const pokes = {}; const quem = new Set([...Object.keys(this.base.pokes?.[k] ?? {}).map(Number), ...c.uso.slice(0, 30).map((u) => u[0])]); for (const e of quem) pokes[e] = Math.round(somar(ontem?.pokes?.[e], await passo({ op: 'rende', e }), pesa));
    this.g.mudar((d) => { d.elos[k] = { em: Date.now(), dias: pesa, h, pokes }; }); return k;
  }
  // Os melhores times para um teto de nível, com os Pokémons que existem hoje: parte dos de ontem e procura melhores
  async fazTeto(teto, passo) {
    const cols = this.elenco(); const lados = this.ranqueado.lados().filter((x) => x.l.length === 5); const l = lados.length > 5000 ? lados.slice(-5000) : lados; await passo({ op: 'escada', times: l.map((x) => ({ l: x.l, z: x.z })) }); await passo({ op: 'elenco', cols });
    const antes = this.g.get().faixas[teto] ?? this.base.servidor?.l?.find((f) => f.teto === teto); const velhos = (antes?.t ?? []).filter((x) => x.g === 'busca'); const dia = Math.floor(Date.now() / 864e5); const times = []; const evitar = []; let nivel = teto;
    for (let q = 0; q < 5; q++) { const r = await passo({ op: 'busca', teto, nivel, evitar, de: velhos[q]?.m.map((m) => `${m[0]}|${m[5].join('.')}|${m[4]}`) ?? null, semente: dia * 31 + teto + q, passos: 90 * this.peso }); if (!r) break; nivel = r.nivel; evitar.push(r.b); const c = await passo({ op: 'casasT', chaves: r.t, nivel: r.a, semente: q + 1, peso: this.peso }); times.push({ g: 'busca', t: r.t, c: c.c, a: r.a }); }
    for (const r of await passo({ op: 'populares', teto })) { const c = await passo({ op: 'casasT', chaves: r.t, nivel: r.a, semente: 3, peso: this.peso }); times.push({ g: 'popular', t: r.t, c: c.c, a: r.a }); }
    const t = []; for (const y of times) { const r = await passo({ op: 'ateT', chaves: y.t, c: y.c, n: 500 * this.peso, de: y.a, ini: (dia % 500) * 2000 }); const m = await passo({ op: 'linhas', chaves: y.t }); const v = antes?.t?.find((o) => chave(o.m.map((a) => a[0])) === chave(m.map((a) => a[0])) && o.m.every((a) => m.some((b) => a[0] === b[0] && a[1] === b[1] && a[4] === b[4]))); const dias = Math.min(MEMORIA, (v?.dias ?? 0) + 1); t.push({ g: y.g, x: Math.round(somar(v?.x, r.x, dias)), n: (v?.n ?? 0) + r.lutas, dias, c: y.c, m }); }
    t.sort((a, b) => b.x - a.x); const reais = []; for (const j of this.daFaixa(teto)) { const r = await passo({ op: 'ateR', l: j.t, z: j.z.length, nick: j.n, n: 200 * this.peso, de: j.contra }); reais.push({ n: j.n, l: j.l, x: r.x, ps: j.k?.[1] ?? 0, pt: j.k?.[0] ?? 0, v: j.v, p: j.p, a: Math.round(j.contra), t: j.t.map((y) => y.slice(0, 3)) }); } reais.sort((a, b) => b.x - a.x);
    this.g.mudar((d) => { d.faixas[teto] = { teto, em: Date.now(), t, reais }; }); return teto;
  }
  // Os jogadores lidos no tracker que estão nessa faixa de nível, os de melhor posição primeiro
  daFaixa(teto, quantos = 5) {
    const abaixo = this.tetos[this.tetos.indexOf(teto) + 1] ?? 0; const acima = this.tetos.indexOf(teto) === 0 ? Infinity : teto; const medio = (l) => l.reduce((s, v) => s + Math.log(Math.max(1, v)), 0) / Math.max(1, l.length);
    return Object.values(this.ranqueado.get().j ?? {}).filter((j) => j.l > abaixo && j.l <= acima && j.t.length === 5 && j.r.length >= 8 && j.c >= 8).sort((a, b) => (a.k?.[1] || 1e9) - (b.k?.[1] || 1e9)).slice(0, quantos).map((j) => ({ ...j, contra: Math.exp(j.r.reduce((s, [, , ...l]) => s + medio(l.filter((_, i) => i % 3 === 1)), 0) / j.r.length) }));
  }
  // Time que aparece muito neste elo e ainda não está no guia: ganha posição, papéis e nota como os outros
  async acharNovas(k, passo) {
    if (this.g.get().novas.length >= MAX_NOVAS) return; const m = new Map(); for (const [, t] of this.timesPorElo()[k]) if (new Set(t).size === 5) { const c = chave(t); m.set(c, (m.get(c) ?? 0) + 1); }
    const tem = this.comps().map((y) => y.t); const nova = [...m].filter(([, n]) => n >= 12).sort((a, b) => b[1] - a[1]).map(([c]) => c.split('.').map(Number)).find((t) => tem.every((y) => t.filter((e) => y.includes(e)).length <= 4)); if (!nova) return;
    let p = null; for (const semente of [1, 2]) { const r = await passo({ op: 'posicao', time: nova, semente }); if (!p || r.chance > p.chance) p = r; } const r = await passo({ op: 'papeis', time: nova, c: p.casas }); const zo = await passo({ op: 'filaZ', time: nova, c: p.casas }); const mega = this.base.comps.find((y) => y.h.topo !== undefined && nova.some((e) => y.t.includes(e) && e >= 3000 && e < 4000)); const onde = mega ? ['mestre', 'topo'] : ELOS.slice(0, 6).map(([q]) => q);
    const h = {}; const w = {}; const r0 = await passo({ op: 'folga', time: nova, c: p.casas }); for (const q of onde) { h[q] = r0.f; w[q] = r0.w; } if (h[k] === undefined) return;
    this.g.mudar((d) => { d.novas.push({ i: 1000 + d.novas.length, g: 'popular', t: nova, c: p.casas, pos: [50, 50], h, w, zo, tr: [], du: { g: [], p: [] }, ...r }); });
  }
  em() { const d = this.g.get(); return Math.max(this.base.em, ...Object.values(d.elos).map((x) => x.em), ...Object.values(d.faixas).map((x) => x.em)); }
  paraSite() {
    const d = this.g.get(); const e = d.elos; const todas = this.comps(); const provas = this.ranqueado.provas?.(todas.map((y) => y.t), 4) ?? [];
    const comps = todas.map((y, i) => { const h = { ...y.h }; const w = { ...y.w }; let n = y.nl ?? 0; for (const [k] of ELOS) { const r = e[k]?.h?.[y.i]; if (r) { [h[k], w[k]] = r; n += r[2] ?? 0; } } return { ...y, h, w, nl: n, ...(provas[i]?.[0] >= 10 ? { r: provas[i] } : {}) }; });
    const pokes = { ...this.base.pokes }; for (const [k] of ELOS) if (e[k]?.pokes) pokes[k] = e[k].pokes;
    const faixas = this.tetos.map((t) => d.faixas[t] ?? this.base.servidor?.l?.find((f) => f.teto === t)).filter(Boolean); const grupos = faixas.flatMap((f) => f.t); const pf = this.ranqueado.provas?.(grupos.map((g) => g.m.map((m) => m[0])), 3) ?? []; let i = 0; const l = faixas.map((f) => ({ ...f, t: f.t.map((g) => { const r = pf[i++]; return r?.[0] >= 10 ? { ...g, r } : g; }) }));
    // a prova: o nível que as lutas deram para times de verdade contra o nível dos adversários que eles enfrentam, ganhando perto de metade
    const erros = faixas.flatMap((f) => f.reais ?? []).map((r) => Math.abs(Math.log(r.x / r.a))).sort((a, b) => a - b); const prova = erros.length >= 20 ? { j: erros.length, erro: Math.round(100 * (Math.exp(erros[erros.length >> 1]) - 1)) } : this.base.servidor?.prova ?? null;
    return { ...this.base, em: this.em(), lutas: (this.base.lutas ?? 0) + d.lutas, comps, pokes, servidor: l.length ? { em: Math.max(...l.map((f) => f.em ?? this.base.servidor?.em ?? 0)), prova, l } : undefined };
  }
}
module.exports = { Guia, ELOS, TETOS, inicioDoDia };
