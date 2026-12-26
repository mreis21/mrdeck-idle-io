// Uma conta do jogo vista pelo programa: guarda o que o jogo contou e faz os pedidos, um de cada vez e com folga entre eles.
const { EventEmitter } = require('events');
const { REGRAS_PADRAO } = require('./nucleo-mercado');

const FOLGA_MS = 2200; // entre dois pedidos da mesma conta
const PRAZO_MS = 10000;

class ErroPedido extends Error {
  constructor(codigo, msg = '') { super(msg || codigo); this.codigo = codigo; }
}

class Conta extends EventEmitter {
  constructor(id, enviar, { folgaMs = FOLGA_MS, prazoMs = PRAZO_MS } = {}) {
    super();
    this.id = id;
    this.enviarCru = enviar;
    this.folgaMs = folgaMs;
    this.prazoMs = prazoMs;
    this.regras = REGRAS_PADRAO;
    this.catalogo = new Map(); // itemId -> nome
    this.filas = [[], [], []]; // 0 = urgente (compra), 1 = normal, 2 = quando der
    this.atual = null;
    this.contagem = {}; // por tipo de pedido: quantos deram certo, quantos falharam e o último motivo
    this.ultimoEnvio = 0;
    this.seq = Math.floor(Math.random() * 1e6) + 1000;
    this.desconectar();
  }

  desconectar() {
    this.conectada = false;
    this.estado = null;
    this.desvios = [];
    this.desvio = null; // relógio do computador menos o do servidor
    this.filaPvp = null; // { na, livreEm }: se está na fila do PvP e desde quando pode entrar de novo
  }

  agoraServidor() { return Date.now() - (this.desvio ?? 0); }

  receber(m) {
    if (!m || typeof m !== 'object') return;
    if (m.t === 'central.conexao') {
      if (!m.aberta) { this.desconectar(); this.falhar('sem-conexao'); } else this.conectada = true;
      this.emit('conexao', this.conectada);
    } else if (m.t === 'central.regras') {
      if (m.mercado && typeof m.mercado === 'object') {
        const { catalogo, ...regras } = m.mercado;
        this.regras = { ...REGRAS_PADRAO, ...regras };
        this.catalogo = new Map((Array.isArray(catalogo) ? catalogo : []).filter((c) => c?.id).map((c) => [Number(c.id), String(c.nome ?? c.name ?? `#${c.id}`)]));
      }
    } else if (m.t === 'central.estado') {
      this.conectada = true;
      this.estado = m.estado;
      const dv = Number.isFinite(m.estado?.desvio) ? m.estado.desvio : Number(m.estado?.servidorAgora) > 0 ? Date.now() - Number(m.estado.servidorAgora) : null;
      if (dv !== null) { // a menor diferença recente é a que teve menos atraso de internet no meio: é a mais certa
        const a = Date.now();
        this.desvios = [...(this.desvios ?? []).filter((x) => a - x[0] < 300e3), [a, dv]].slice(-60);
        this.desvio = Math.min(...this.desvios.map((x) => x[1]));
      }
      this.emit('estado', this.estado);
    } else if (m.t === 'central.outro') {
      this.outroEm = Date.now(); // o Sniper ou a tela do mercado estão consultando nesta conta
    } else if (m.t === 'central.hunt') {
      this.emit('pagina', m);
    } else if (m.t === 'central.recusado') {
      if (this.atual && this.atual.msg.t === m.pedido) this.terminar(new ErroPedido(m.motivo === 'ritmo' ? 'ritmo' : 'sem-conexao', m.motivo));
    } else if (m.t === 'erro') {
      this.emit('erro-jogo', m);
      if (/devagar|muitas mensagens/i.test(`${m.chave} ${m.msg}`)) this.descansarAte = Date.now() + 20e3; // o jogo pediu calma: esta conta para um pouco
      if (this.atual?.aceitaErro) this.terminar(new ErroPedido('jogo', m.chave || m.msg));
    } else {
      if (m.t === 'batalha') this.emit('eventos', m.ev);
      if (m.t === 'pvp' && !m.ficha) this.verPvp(m);
      if (this.atual?.bate(m)) this.terminar(null, m);
      else if (this.atual) { // guarda o tipo do que chegou no lugar da resposta, para o diagnóstico
        const v = (this.atual.viu ??= []);
        if (v.length < 6) v.push(m.t === 'batalha' ? (m.ev ?? []).map((e) => `${e.k}${e.fase ? `/${e.fase}` : ''}${e.msg ? `: ${String(e.msg).slice(0, 60)}` : ''}`).join(', ') : `${m.t}/${m.aba ?? ''}`);
      }
    }
  }

  // O jogo avisa quando a fila anda, quando acha partida e quanto falta para poder entrar de novo
  verPvp(m) {
    const agora = Date.now();
    if (m.fila && typeof m.fila === 'object') this.filaPvp = { ...this.filaPvp, na: !!m.fila.na, ...(m.fila.cooldownMs !== undefined ? { livreEm: agora + Math.max(0, Number(m.fila.cooldownMs) || 0) } : {}) };
    if (m.filaRecusa) this.filaPvp = { ...this.filaPvp, na: false, livreEm: agora + Math.max(0, Number(m.filaRecusa.restaMs) || 0) };
    if (m.filaAutoDesligada) this.autoFilaCaiu = true;
    if (m.partida) { this.filaPvp = { ...this.filaPvp, na: false, livreEm: agora + 20e3 }; this.emit('partida', m.partida); }
  }

  // Faz um pedido e espera a resposta certa. prioridade: 0 compra, 1 normal, 2 coleta de histórico
  pedir(msg, bate, { prioridade = 1, prazoMs = this.prazoMs, aceitaErro = true } = {}) {
    return new Promise((ok, falha) => {
      this.filas[prioridade].push({ msg, bate, prazoMs, aceitaErro, ok, falha });
      this.andar();
    });
  }

  get esperando() { return this.filas.reduce((s, f) => s + f.length, 0) + (this.atual ? 1 : 0); }

  andar() {
    if (this.atual || this.relogio) return;
    const p = this.filas.find((f) => f.length)?.[0];
    if (!p) return;
    const urgente = this.filas[0].length > 0;
    const falta = Math.max(this.ultimoEnvio + (urgente ? Math.min(300, this.folgaMs) : this.folgaMs), this.descansarAte ?? 0) - Date.now();
    if (falta > 0) {
      this.relogio = setTimeout(() => { this.relogio = null; this.andar(); }, falta);
      return;
    }
    const x = this.filas.find((f) => f.length).shift();
    if (!this.conectada) { x.falha(new ErroPedido('sem-conexao', 'a conta não está conectada ao jogo')); this.andar(); return; }
    this.atual = x;
    this.ultimoEnvio = Date.now();
    x.relogio = setTimeout(() => this.terminar(new ErroPedido('sem-resposta', 'o jogo não respondeu')), x.prazoMs);
    this.enviarCru(x.msg);
  }

  terminar(erro, m) {
    const x = this.atual;
    if (!x) return;
    clearTimeout(x.relogio);
    this.atual = null;
    const k = (this.contagem[x.msg.t] ??= { ok: 0, falhas: 0, motivo: '' });
    if (erro) { k.falhas++; k.motivo = `${erro.codigo} ${erro.message}`.slice(0, 120); if (x.viu) k.viu = x.viu.join(' | ').slice(0, 300); } else k.ok++;
    if (erro) x.falha(erro); else x.ok(m);
    this.andar();
  }

  falhar(codigo) {
    this.terminar(new ErroPedido(codigo));
    for (const f of this.filas) for (const x of f.splice(0)) x.falha(new ErroPedido(codigo));
  }

  fechar() { clearTimeout(this.relogio); this.relogio = null; this.desconectar(); this.falhar('fechada'); this.removeAllListeners(); }

  // ---- Pedidos prontos ----
  novaSeq() { return ++this.seq; }
  listar(moeda, pagina = 0, extra = {}, opc) {
    return this.pedir({ t: 'market.listar', tipo: 'pokemon', moeda, busca: '', ordem: 'recentes', criterios: [], elementos: [], categoria: '',
      soShiny: false, soP5: false, soMega: false, soLendario: false, soTmElemental: false, soTmAoe: false, semOutland: false, nivelMin: '', nivelMax: '',
      potenciaMin: '', potenciaMax: '', ivMin: '', ivMax: '', qualidadeMin: '', qualidadeMax: '', notaMin: '', notaMax: '', ...extra, pagina },
    (m) => m.t === 'market' && m.aba === 'vitrine' && m.__nosso, opc);
  }
  historicoGlobal(tipo, busca = '', pagina = 0, opc = { prioridade: 2 }) {
    const seq = this.novaSeq();
    return this.pedir({ t: 'market.historicoGlobal', pagina, seq, tipo, busca }, (m) => m.t === 'market' && m.seq === seq, opc);
  }
  historico(pagina = 0, opc) {
    const seq = this.novaSeq();
    return this.pedir({ t: 'market.historico', pagina, seq }, (m) => m.t === 'market' && m.seq === seq, opc);
  }
  itens(opc) { return this.pedir({ t: 'market.itens', elementos: [], categoria: '' }, (m) => m.t === 'market' && m.aba === 'itens' && m.__nosso, opc); }
  item(itemId, moeda, opc) { return this.pedir({ t: 'market.item', itemId, moeda }, (m) => m.t === 'market' && m.aba === 'item' && m.__nosso && Number(m.itemId) === itemId, opc); }
  meus(opc) { return this.pedir({ t: 'market.meus' }, (m) => m.t === 'market' && m.aba === 'meus' && m.__nosso, opc); }
  pvpInfo(opc) { return this.pedir({ t: 'pvp.info' }, (m) => m.t === 'pvp' && !m.ficha && Array.isArray(m.time), opc); }
  pvpFicha(id, opc = { prioridade: 2 }) { return this.pedir({ t: 'pvp.partida.ficha', id }, (m) => m.t === 'pvp' && !!m.ficha, opc); }

  sairDaFila() { return this.pedir({ t: 'pvp.fila.sair' }, (m) => m.t === 'pvp' && !m.ficha && (m.fila?.na === false || !!m.partida), { prioridade: 0, prazoMs: 6000 }); }
  async entrarNaFila() {
    const m = await this.pedir({ t: 'pvp.fila.entrar' }, (x) => x.t === 'pvp' && !x.ficha && (x.fila?.na === true || !!x.filaRecusa || !!x.partida), { prioridade: 0, prazoMs: 6000 });
    return { ok: !m.filaRecusa, motivo: m.filaRecusa?.msg ?? '' };
  }
  // Quanto estes Pokémon rendem em cada hunt, pela conta do módulo /hunt desta conta
  hunts(pokemons) { const seq = this.novaSeq(); return this.perguntar({ t: 'central.hunt', seq, pokemons }, (m) => m.t === 'central.hunt' && m.seq === seq); }
  // O perfil público de um jogador e o que o tracker do site mostra dele
  perfil(nick) { return this.pedir({ t: 'ranking.perfil', nick }, (m) => m.t === 'perfil' && m.__nosso, { prazoMs: 9000 }).then((m) => { this.formatoPerfil = { campos: m.campos, time: m.camposDoTime }; return { nick: m.nick, nivel: m.nivel, time: m.time }; }); }
  tracker(nick) { const seq = this.novaSeq(); return this.perguntar({ t: 'central.tracker', seq, nick }, (m) => m.t === 'central.hunt' && m.seq === seq, 20e3); }
  bonecos(lista) { const seq = this.novaSeq(); return this.perguntar({ t: 'central.hunt', seq, bonecos: lista }, (m) => m.t === 'central.hunt' && m.seq === seq, 30e3); }
  // Pergunta à página, sem passar pelo jogo: não entra na fila de pedidos
  perguntar(msg, bate, prazoMs = 60e3) {
    return new Promise((ok, falha) => {
      if (!this.conectada) { falha(new ErroPedido('sem-conexao')); return; }
      const fim = (fn, v) => { clearTimeout(t); this.off('pagina', ver); fn(v); };
      const ver = (m) => { if (bate(m)) fim(m.erro ? falha : ok, m.erro ? new ErroPedido(m.erro === 'sem-hunt' ? 'sem-hunt' : 'pagina', m.erro) : m.r); };
      const t = setTimeout(() => fim(falha, new ErroPedido('sem-resposta', 'a página não respondeu')), prazoMs);
      this.on('pagina', ver);
      this.enviarCru(msg);
    });
  }
  religarAutoFila() { this.enviarCru({ t: 'central.autofila' }); }

  // Compra: a resposta com sorteio traz o id; a direta não traz, então confere o valor e a moeda (há um pedido por vez na conta).
  // `disputa` = quantos jogadores pediram a mesma oferta, quando o jogo conta; `depois` = quantos ms após a abertura o pedido entrou.
  async comprar(oferta, qtd = 1) {
    const total = oferta.preco * qtd;
    let disputa = null;
    let depois = null;
    const ouvir = (evs) => {
      for (const e of evs ?? []) {
        if (e?.k !== 'mktSorteio' || Number(e.id) !== oferta.id) continue;
        const n = Number(e.total) || (Array.isArray(e.quem) ? e.quem.length : 0);
        if (n > (disputa ?? 0)) disputa = n;
        if (e.fase === 'entrou' && depois === null && Number(oferta.compravelEm) > 0) depois = Math.round(this.agoraServidor() - Number(oferta.compravelEm));
      }
    };
    this.on('eventos', ouvir);
    try { return { ...(await this.pedirCompra(oferta, qtd, total)), disputa, depois }; } finally { this.off('eventos', ouvir); }
  }
  async pedirCompra(oferta, qtd, total) {
    const m = await this.pedir({ t: 'market.comprar', id: oferta.id, qtd, preco: oferta.preco, moeda: oferta.moeda, sorteioUi: 1 },
      (x) => x.t === 'batalha' && x.ev.some((e) => this.eFimDaCompra(e, oferta, total)), { prioridade: 0, prazoMs: 15000 });
    const e = m.ev.find((x) => this.eFimDaCompra(x, oferta, total));
    const ok = e.k === 'marketComprado' || e.ok === true;
    const n = Number(e.qtd) || (Number(e.total) > 0 ? Math.round(Number(e.total) / oferta.preco) : qtd);
    return { ok, qtd: ok ? Math.min(qtd, Math.max(1, n)) : 0 };
  }
  eFimDaCompra(e, oferta, total) {
    if (e.k === 'mktSorteio') return Number(e.id) === oferta.id && e.fase === 'fim';
    if (e.k !== 'marketComprado') return false;
    if (e.id !== undefined && e.id !== null) return Number(e.id) === oferta.id;
    return e.moeda === oferta.moeda && Number(e.total) > 0 && Number(e.total) <= total && Number(e.total) % oferta.preco === 0;
  }
}

module.exports = { Conta, ErroPedido };
