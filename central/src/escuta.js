// Uma conta aberta no programa: guarda o que o jogo contou a ela e avisa quem usa. Os pedidos daqui são respondidos pela própria página
// e só consultam: desenhos, contas de hunt, as listas públicas do jogo e o tracker do PvP. Nenhum mexe na conta.
const { EventEmitter } = require('events');
const { REGRAS_PADRAO } = require('./nucleo-mercado');

class Escuta extends EventEmitter {
  // perguntar(texto): entrega à página da conta uma pergunta que ela responde sozinha (desenhos, contas de hunt)
  constructor(id, perguntar) {
    super();
    Object.assign(this, { id, mandar: perguntar, regras: REGRAS_PADRAO, catalogo: new Map(), conectada: false, estado: null, seq: 0, espera: new Map(), vistos: {} });
  }
  receber(m) {
    if (!m || typeof m !== 'object') return;
    this.vistos[m.t === 'market' ? `market/${m.aba ?? ''}` : m.t] = (this.vistos[m.t === 'market' ? `market/${m.aba ?? ''}` : m.t] ?? 0) + 1;
    if (m.t === 'central.conexao') {
      this.conectada = !!m.aberta;
      if (!m.aberta) this.estado = null;
      this.emit('conexao', this.conectada);
    } else if (m.t === 'central.regras') {
      const { catalogo, ...regras } = m.mercado ?? {};
      this.regras = { ...REGRAS_PADRAO, ...regras };
      this.catalogo = new Map((Array.isArray(catalogo) ? catalogo : []).filter((c) => c?.id).map((c) => [Number(c.id), String(c.nome ?? c.name ?? `#${c.id}`)]));
    } else if (m.t === 'central.estado') { this.conectada = true; this.estado = m.estado; this.emit('estado', m.estado); } else if (m.t === 'central.resposta') {
      const p = this.espera.get(m.seq);
      if (p) { this.espera.delete(m.seq); clearTimeout(p.t); if (m.erro) p.falha(new Error(m.erro)); else p.ok(m.r); }
    } else if (m.t === 'batalha') this.emit('eventos', m.ev ?? []);
    else if (m.t === 'pvp') { if (Array.isArray(m.time)) this.emit('pvp', m); } else if (m.t === 'market') this.emit('mercado', m);
  }
  pedirPagina(q, v, prazoMs = 30e3) {
    return new Promise((ok, falha) => {
      if (!this.conectada) { falha(new Error('sem-conexao')); return; }
      const seq = ++this.seq;
      this.espera.set(seq, { ok, falha, t: setTimeout(() => { this.espera.delete(seq); falha(new Error('sem-resposta')); }, prazoMs) });
      this.mandar(JSON.stringify({ q, v, seq }));
    });
  }
  bonecos(l) { return this.pedirPagina('bonecos', l); }
  figuras(l) { return this.pedirPagina('figuras', l, 45e3); }
  hunts(l) { return this.pedirPagina('hunts', l, 60e3); }
  consultar(q) { return this.pedirPagina('consultar', q, 15e3); }
  tracker(q) { return this.pedirPagina('tracker', q, 20e3); }
  fechar() { for (const p of this.espera.values()) { clearTimeout(p.t); p.falha(new Error('fechada')); } this.espera.clear(); this.conectada = false; this.estado = null; this.removeAllListeners(); }
}
module.exports = { Escuta };
