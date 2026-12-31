// O Ranqueado do servidor para o site: o que cada elo mais usa e os times de quem está na tabela, lidos no tracker público do jogo como
// qualquer visitante lê. Vai devagar, uma página a cada minuto e meio, e só no computador de quem cuida do site.
const { abrir } = require('./guarda');
const Tracker = require('./tracker');
require('../site-time/plano');
const { lerTracker } = globalThis.SimPlano;

const ELOS = ['bronze', 'prata', 'ouro', 'platina', 'diamante', 'mestre'];
const HORA = 3600e3;
const META = 6 * HORA; const TABELA = 20 * HORA; const MAX = 700; const PARTIDAS = 14; const VELHO = 8 * 24 * HORA;
const TOPO = 10; // as primeiras páginas da tabela, inteiras: Mestre, Grão Mestre e Challenger
const PELO_MEIO = [0.03, 0.08, 0.15, 0.25, 0.4, 0.55, 0.7, 0.82, 0.9, 0.94, 0.97, 0.99]; const DE_CADA = 12; // e um pouco de cada altura
const elo = (pontos, pos = 1e9) => (pos <= 100 || pontos >= 5200 ? 'topo' : pos <= 500 || pontos >= 4800 ? 'mestre' : pontos >= 1200 ? 'diamante' : pontos >= 900 ? 'platina' : pontos >= 600 ? 'ouro' : pontos >= 300 ? 'prata' : 'bronze');

class Ranqueado {
  // eu(): o nick da conta principal, que é relida com mais frequência
  constructor({ arquivo, consultas, eu = () => null, entre = 90e3, gravarEm = 10 * 60e3 }) {
    Object.assign(this, { consultas, eu, entre, gravarEm }); this.g = abrir(arquivo, { temporada: null, meta: {}, tabela: { em: 0, falta: [], fila: [], total: 0 }, j: {} }, { compacto: true });
    this.ultima = 0; this.pausa = 0; this.indo = false; this.mudou = 0; this.gravado = Date.now();
  }
  get() { return this.g.get(); }
  guardar(ja = false) { this.mudou++; if (ja || Date.now() - this.gravado > this.gravarEm) { this.gravado = Date.now(); this.g.gravar(); } }
  // O que ler agora: o que cada elo usa, a tabela, a sua conta e o próximo da fila
  proxima(agora = Date.now()) {
    const d = this.get(); const k = ELOS.find((e) => agora - (d.meta[e]?.em ?? 0) > META); if (k) return { t: 'meta', k };
    const t = d.tabela; if (t.falta.length) return { t: 'tabela', pagina: t.falta[0] }; const eu = this.eu(); if (eu && agora - (d.j[eu.toLowerCase()]?.lido ?? 0) > 3 * HORA && agora - (this.tenteiEu ?? 0) > HORA) return { t: 'jogador', nick: eu, eu: true };
    if (t.fila.length) return { t: 'jogador', nick: t.fila[0] }; if (agora - t.em > TABELA) return { t: 'tabela', pagina: 0, nova: true };
    return null;
  }
  // Uma leitura por vez. Chamado de tempos em tempos; quase sempre ainda não é hora.
  async vez(podeIr = () => true) {
    const agora = Date.now(); if (this.indo || agora - this.ultima < this.entre || agora < this.pausa || this.consultas.livre?.() === false || !podeIr()) return null; const q = this.proxima(agora); if (!q) return null;
    this.indo = true; this.ultima = agora;
    try { if (q.t === 'meta') await this.lerMeta(q.k); else if (q.t === 'tabela') await this.lerTabela(q.pagina); else await this.lerJogador(q.nick, q.eu); return q; } catch (e) { if (/Abra /.test(e.message)) return null; this.pausa = Date.now() + (/esperar um pouco|muitas consultas/.test(e.message) ? 30 : 5) * 60e3 * (this.entre < 1000 ? 0 : 1); throw e; } finally { this.indo = false; }
  }
  async lerMeta(k) {
    const m = await Tracker.meta(this.consultas, k, true, 2); const d = this.get();
    d.meta[k] = { em: Date.now(), a: m.amostra, l: m.linhas.map((x) => [x.especie, x.partidas, Math.round(x.vence * 1000)]) }; d.temporada = m.temporada ?? d.temporada; this.guardar(true);
  }
  async lerTabela(pagina) {
    const r = await this.consultas.tracker({ rota: 'ladder', pagina }, true); const l = (Array.isArray(r?.linhas) ? r.linhas : []).map((x) => String(x.nick ?? '').slice(0, 30)).filter(Boolean); const d = this.get(); const t = d.tabela;
    if (pagina === 0) { const n = Math.ceil((r?.total ?? 0) / (r?.porPagina || 50)); t.em = Date.now(); t.total = r?.total ?? 0; t.fila = [...l]; t.falta = [...new Set([...PELO_MEIO.map((x) => Math.floor(x * n)), ...Array.from({ length: TOPO - 1 }, (_, i) => i + 1)])].filter((p) => p > 0 && p < n); } else {
      t.falta = t.falta.filter((p) => p !== pagina); const passo = pagina < TOPO ? 1 : Math.max(1, Math.floor(l.length / DE_CADA)); const novos = l.filter((_, i) => i % passo === 0).slice(0, pagina < TOPO ? 50 : DE_CADA); t.fila.push(...novos.filter((n) => !t.fila.includes(n)));
    } this.guardar(true);
  }
  async lerJogador(nick, eu = false) {
    if (eu) this.tenteiEu = Date.now(); const r = await this.consultas.tracker({ rota: 'time', nick }, true); const d = this.get(); if (!eu) d.tabela.fila = d.tabela.fila.filter((x) => x !== nick);
    const x = r ? resumir(r) : null; if (x) d.j[x.n.toLowerCase()] = x;
    const l = Object.entries(d.j); const agora = Date.now(); const dono = this.eu()?.toLowerCase(); if (l.length > MAX || l.some(([, y]) => agora - y.lido > VELHO)) d.j = Object.fromEntries(l.filter(([k, y]) => k === dono || agora - y.lido <= VELHO).sort((a, b) => (b[0] === dono) - (a[0] === dono) || b[1].lido - a[1].lido).slice(0, MAX));
    this.guardar();
  }
  // Os times que apareceram em cada elo, com quem ganhou. Sem nick: é o que o guia de comps usa.
  times() {
    const m = Object.fromEntries([...ELOS, 'topo'].map((k) => [k, []])); for (const x of Object.values(this.get().j)) { const meu = x.t.map((y) => y[0]); for (const [pontos, v, ...l] of x.r) { const k = elo(pontos); m[k].push([1 - v, l.filter((_, i) => i % 3 === 0)]); m[k].push([v, meu]); } } return m;
  }
  // Os trios que mais aparecem em cada elo e quanto ganham
  trios() {
    const r = {}; for (const [k, l] of Object.entries(this.times())) { const m = new Map(); for (const [v, t] of l) { const u = [...new Set(t)].sort((a, b) => a - b); for (let a = 0; a < u.length; a++) for (let b = a + 1; b < u.length; b++) for (let c = b + 1; c < u.length; c++) { const id = `${u[a]}.${u[b]}.${u[c]}`; const y = m.get(id) ?? [0, 0]; y[0]++; y[1] += v; m.set(id, y); } } const bons = [...m].filter(([, y]) => y[0] >= 30).sort((a, b) => b[1][0] - a[1][0]).slice(0, 10).map(([id, [n, v]]) => [id.split('.').map(Number), n, Math.round((1000 * v) / n)]); if (bons.length >= 3) r[k] = bons; } return r;
  }
  lidos() { const l = Object.values(this.get().j); return { jogadores: l.length, partidas: l.reduce((s, x) => s + x.r.length, 0), em: l.reduce((m, x) => Math.max(m, x.lido), 0) }; }
  paraSite() { const d = this.get(); return { meta: { v: 1, em: Date.now(), temporada: d.temporada, lidos: this.lidos(), meta: d.meta, trios: this.trios() }, times: { v: 1, em: Date.now(), j: Object.values(d.j) } }; }
}
// Da página do jogador fica o que o simulador do site usa: o time, os Z-Moves vistos, o placar e os adversários das últimas partidas
function resumir(r, agora = Date.now()) {
  const t = lerTracker(JSON.stringify(r)); if (!t || t.vazio || !t.time.length) return null; const pontos = (r.partidas ?? []).map((p) => Number(p?.oponente?.pontos) || 0);
  return { n: t.nick, l: t.nivel, em: t.em, lido: agora, t: t.time.map((x) => [x.e, x.n, x.s, x.hp]), z: t.zs.map(([k, i]) => [k, i ? 1 : 0]), v: t.venceu, p: t.partidas, c: t.comEste, k: t.rank ? [t.rank.pontos, t.rank.pos, t.rank.elo, t.rank.v, t.rank.n] : null,
    r: t.reais.slice(0, PARTIDAS).map((l, i) => [pontos[i], r.partidas[i].venci === true ? 1 : 0, ...l.flatMap((y) => [y.e, y.n, y.s])]), x: t.perde.map((y) => [y.e, Math.round(y.v * 1000), y.n]), g: t.ganha.map((y) => [y.e, Math.round(y.v * 1000), y.n]) };
}
module.exports = { Ranqueado, resumir, elo, ELOS };
