// Mercado: acha o que está abaixo do preço, compra, revende e ajusta os anúncios.
// Regras de segurança (valem sempre, mesmo com tudo ligado):
//   - comprar e vender sozinho só com a chave ligada por você, e dentro dos limites por compra, por dia e da reserva;
//   - uma oferta só é tentada uma vez, por uma conta só (as outras não entram no sorteio dela);
//   - o piso de venda nunca fica abaixo do que foi pago mais as taxas;
//   - se o jogo recusar ou pedir verificação, a conta para e você é avisado.
const { EventEmitter } = require('events');
const fs = require('fs');
const N = require('./nucleo-mercado');
const { avaliarIvs, arranjo } = require('./nucleo-ficha');
const { lerFicha } = require('./nucleo-texto');
const { nomeDe, especieDe, STATS } = require('./motor-pvp');
const A = require('./nucleo-analise');
const P = require('./nucleo-preco');

const PADRAO = {
  analise: true, compraAuto: false, vendaAuto: false, contas: { 1: true, 2: true, 3: true, 4: true },
  pokemon: true, itens: true, pedras: false, venderGemas: true, margemMin: 25, confiancaMin: 'alta',
  lim: { gold: { porCompra: 50e6, porDia: 200e6, reserva: 50e6 }, orb: { porCompra: 20, porDia: 60, reserva: 50 } },
  diasAnuncio: 2, baixarHoras: 6, baixarPct: 5, margemSaida: 5, lucroMin: { gold: 0, orb: 0 },
};
// radarConta: de quanto em quanto tempo cada conta olha a primeira página (o botão de atualizar do próprio jogo espera 5 s)
const TEMPOS = { anunciar: 15e3, esperaJogo: 5 * 60e3, radar: 1000, radarConta: 8000, antes: 7000, orb: 90e3, gold: 90e3, itens: 60e3, geral: 120e3, geralItens: 300e3, vendas: 75e3, historico: 240e3, especieVale: 6 * 3600e3, folgaEspecie: 4500 };
const VERIFICACAO = /tfa|verif|human|turnstile|captcha|kyc/i;
const hoje = () => new Date().toLocaleDateString('sv-SE');
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

// A ficha mais o lugar dos IVs, para o precificador
const comIvs = (f) => ({ ...N.deFicha(f), i: arranjo(f) ?? 0 });
const objeto = (v) => Object.fromEntries(STATS.map((k, i) => [k, Number(v[i])]));

class Mercado extends EventEmitter {
  // contas: () => [Conta]; rotulo(id) -> nome; protegidos(id) -> Set com os Pokémon do time de PvP
  constructor({ contas, vendas, historico = null, config, arquivo, rotulo = (id) => `Conta ${id}`, protegidos = () => new Set(), reservar = async () => true, tempos = {}, atrasoCompra = () => 60 + Math.random() * 240 }) {
    super();
    Object.assign(this, { contas, vendas, historico, config, arquivo, rotulo, protegidos, reservar, atrasoCompra });
    this.tempos = { ...TEMPOS, ...tempos };
    this.achados = new Map(); // id da oferta -> achado
    this.vistas = new Map(); // `${id}:${preco}` -> quando
    this.tentadas = new Set();
    this.aguardando = new Map(); // espécie -> ofertas à espera das vendas dela
    this.anuncios = new Map(); // conta -> { em, linhas }
    this.pausas = new Map(); // conta -> motivo
    this.falhas = new Map();
    this.usouEm = new Map(); // conta -> última oferta que ela foi buscar: as contas se revezam
    this.ultimo = {};
    this.pisoItens = new Map();
    this.registro = [];
    this.rodando = false;
    this.situacao = 'esperando uma conta conectar';
    this.dados = { posicoes: [], gastos: { dia: hoje(), gold: 0, orb: 0 }, registro: [], pisos: {} };
    try { this.dados = { ...this.dados, ...JSON.parse(fs.readFileSync(arquivo, 'utf8')) }; } catch { /* primeira vez */ }
    this.registro = this.dados.registro ?? [];
    this.dados.avisos ??= this.registro.filter((r) => r.tipo !== 'info'); // quem vem da 1.4 continua vendo as compras e vendas que já estavam anotadas
    this.historicoEm = {}; // conta -> quando o histórico dela foi lido
    for (const x of this.dados.posicoes) this.historico?.completar(x.conta, { moeda: x.moeda, bruto: x.custo, pid: x.pid, nome: x.nome, nivel: x.ficha?.l, tipo: x.tipo, qtd: x.qtd }, x.em);
  }

  get cfg() { return this.config(); }
  salvar() {
    this.dados.registro = this.registro.slice(-200);
    try { fs.writeFileSync(`${this.arquivo}.tmp`, JSON.stringify(this.dados)); fs.renameSync(`${this.arquivo}.tmp`, this.arquivo); } catch (err) { console.error('não foi possível salvar a carteira:', err.message); }
  }
  anotar(texto, tipo = 'info') {
    this.registro.push({ em: Date.now(), tipo, texto });
    if (this.registro.length > 200) this.registro.shift();
    if (tipo !== 'info') { // compras, vendas e problemas têm lista própria: as ofertas perdidas não empurram eles para fora
      (this.dados.avisos ??= []).push({ em: Date.now(), tipo, texto });
      this.dados.avisos.splice(0, Math.max(0, this.dados.avisos.length - 100));
      this.emit('aviso', { tipo, texto });
    }
    this.emit('mudou');
  }

  iniciar() {
    if (this.rodando) return;
    this.rodando = true;
    this.laco(() => this.olhar(), 1000);
    this.laco(() => this.radar(), this.tempos.radar);
    this.laco(() => this.lerEspecies(), 1000);
    this.laco(() => this.conferirAchados(), this.tempos.conferir ?? 9000);
    this.laco(() => this.cuidarDasVendas(), 3000);
    if (this.historico) this.laco(() => this.lerHistoricos(), 3000);
    this.salvador = setInterval(() => { this.vendas.salvar(); this.historico?.salvar(); this.salvar(); }, this.tempos?.salvar ?? 60e3);
  }
  parar() { this.rodando = false; clearInterval(this.salvador); this.vendas.salvar(); this.historico?.salvar(); this.salvar(); }
  async laco(fn, folga) {
    while (this.rodando) {
      try { await fn(); } catch (err) { if (!['sem-conexao', 'sem-resposta', 'fechada', 'ritmo', 'jogo'].includes(err.codigo)) console.error('mercado:', err); }
      await espera(folga);
    }
  }

  ligadas() { return this.contas().filter((c) => c.conectada && c.estado); }
  // Conta em que o Sniper (ou você, na tela do mercado) está consultando agora: a Central deixa ela em paz enquanto houver outra
  ocupada(c) { return Date.now() - (c.outroEm ?? 0) < 45e3; }
  olheiro() { const l = this.ligadas(); return l.find((c) => !this.ocupada(c)) ?? l[0] ?? null; } // uma conta só consulta o mercado, para não pedir quatro vezes a mesma coisa
  compradoras() { return this.ligadas().filter((c) => this.cfg.contas[c.id] && !this.pausas.has(c.id)); }

  // ---- Olhar o mercado ----
  venceu(k) { return Date.now() - (this.ultimo[k] ?? 0) >= this.tempos[k]; }
  async olhar() {
    const c = this.olheiro();
    if (!this.cfg.analise || !c) { this.situacao = !this.cfg.analise ? 'análise desligada' : 'esperando uma conta conectar'; return; }
    this.situacao = `olhando o mercado pela ${this.rotulo(c.id)}`;
    if (this.cfg.pokemon) {
      for (const moeda of ['orb', 'gold']) {
        if (!this.venceu(moeda)) continue;
        const primeira = !this.ultimo[moeda];
        this.ultimo[moeda] = Date.now();
        for (let p = 0; p < (primeira ? 5 : 3); p++) {
          const m = await c.listar(moeda, p);
          const linhas = m.linhas ?? [];
          const novas = linhas.filter((l) => this.nova(l));
          for (const l of novas) this.avaliar(l, c);
          if (!primeira && novas.length < linhas.length) break; // chegou no que já tinha visto
        }
      }
    }
    if (this.cfg.itens && this.venceu('itens')) { this.ultimo.itens = Date.now(); await this.olharItens(c); this.cacheAnalise = null; }
    if (this.venceu('geral')) {
      const primeira = !this.ultimo.geral;
      this.ultimo.geral = Date.now();
      for (let p = 0; p < (primeira ? 25 : 6); p++) { // até alcançar o que já tinha: assim nenhuma venda do jogo passa em branco
        const m = await c.historicoGlobal('pokemon', '', p);
        if (this.vendas.somar(m.linhas) < (m.linhas?.length ?? 0) || !m.linhas?.length || m.temMais === false) break;
      }
      this.cacheAnalise = null;
    }
    if ((this.cfg.itens || this.cfg.venderGemas) && this.venceu('geralItens')) { // sem os itens não há câmbio
      const primeira = !this.ultimo.geralItens;
      this.ultimo.geralItens = Date.now();
      for (let p = 0; p < (primeira ? 12 : 3); p++) {
        const m = await c.historicoGlobal('item', '', p);
        if (!this.vendas.somar(m.linhas) || m.temMais === false) break;
      }
      this.cacheAnalise = null;
    }
    this.limpar();
    this.emit('mudou');
  }

  // Olhada rápida: as contas se revezam na primeira página das ofertas novas, cada uma no seu passo. Com 4 contas dá uma olhada a cada 2 segundos.
  async radar() {
    const agora = Date.now();
    if (!this.cfg.analise || !this.cfg.pokemon || !this.ultimo.gold || !this.ultimo.orb) return; // a primeira leitura grande é do olhar()
    this.radarEm ??= new Map();
    const visto = (c) => this.radarEm.get(c.id) ?? 0;
    const livres = this.ligadas().filter((x) => !this.ocupada(x));
    const [c] = (livres.length ? livres : this.ligadas()).filter((x) => agora - visto(x) >= this.tempos.radarConta && x.esperando < 2 && !(Math.abs((x.compraEm ?? 0) - agora) < 5000)).sort((a, b) => visto(a) - visto(b));
    if (!c) return;
    this.radarEm.set(c.id, agora);
    this.radarMoeda = this.radarMoeda === 'gold' ? 'orb' : 'gold';
    const moeda = this.radarMoeda;
    const linhas = (await c.listar(moeda, 0)).linhas ?? [];
    const novas = linhas.filter((l) => this.nova(l));
    for (const l of novas) this.avaliar(l, c);
    if (linhas.length && novas.length === linhas.length) this.ultimo[moeda] = 1; // chegou mais de uma página nova: lê as outras já
    this.olhadas = [...(this.olhadas ?? []).filter((t) => agora - t < 60e3), agora];
    if (novas.length) this.emit('mudou');
  }

  nova(l) {
    const k = `${l.id}:${l.preco}`;
    if (this.vistas.has(k)) return false;
    this.vistas.set(k, Date.now());
    return l.estado === 'aberto' && !this.meusNicks().has(String(l.vendedor).toLowerCase());
  }
  meusNicks() { return new Set(this.contas().map((c) => String(c.estado?.nick ?? '').toLowerCase()).filter(Boolean)); }
  maiorBolso(moeda) { // quanto a conta mais cheia pode gastar numa compra, para nem pesquisar o que ninguém pode pagar
    const lim = this.cfg.lim[moeda];
    return Math.max(0, ...this.ligadas().map((c) => (moeda === 'gold' ? c.estado.gold : c.estado.orbs) - lim.reserva));
  }

  avaliar(l, c) {
    const e = Number(l.ficha?.speciesId);
    if (!e) return;
    const vendas = this.vendas.daEspecie(e);
    const recente = this.vendas.idade(e) < this.tempos.especieVale;
    if (!recente) {
      if (l.preco <= Math.max(this.maiorBolso(l.moeda), this.cfg.lim[l.moeda].porCompra)) {
        const a = this.aguardando.get(e) ?? [];
        a.push(l);
        this.aguardando.set(e, a);
      }
      if (vendas.length < 40) return;
    }
    this.julgar(l, c);
  }

  cambio() {
    if (!this.cacheCambio?.v || Date.now() - this.cacheCambio.em > (this.tempos.cambio ?? 60e3)) this.cacheCambio = { em: Date.now(), v: N.cambio(this.vendas.itens) };
    return this.cacheCambio.v;
  }
  // A análise da oferta, já escolhida a melhor moeda para revender. `estGemas` só é calculado para oferta em coins.
  analisarOferta(oferta, est, estGemas, c, qtd = 1) {
    const a = N.analisar({ oferta, est, regras: c.regras, cfg: this.cfg, qtd });
    if (oferta.moeda !== 'gold' || !this.cfg.venderGemas) return a;
    return N.melhorSaida(a, N.analisarGemas({ oferta, est: estGemas(), cambio: this.cambio(), regras: c.regras, cfg: this.cfg, qtd }));
  }
  // O preço para decidir uma compra: as vendas parecidas e o modelo do mercado inteiro (que olha o lugar dos IVs) dão cada um o seu,
  // e vale o MENOR. Nas vendas reais isso exagera menos o valor do que qualquer um dos dois sozinho.
  precoDeCompra(ficha, moeda, agora) {
    const n = N.estimar(N.deFicha(ficha), this.vendas.daEspecie(ficha.speciesId), moeda, agora);
    if (!this.modelos()[moeda]) return n;
    const p = this.preco(comIvs(ficha), moeda, agora);
    if (n.justo === null || p.justo === null) return n.justo === null ? p : n;
    const ordem = ['nenhuma', 'baixa', 'media', 'alta'];
    const confianca = ordem[Math.max(ordem.indexOf(n.confianca), ordem.indexOf(p.confianca))];
    const menor = p.justo < n.justo ? p : n;
    return { ...n, justo: menor.justo, baixo: Math.min(menor.justo, n.baixo ?? menor.justo, p.logo ?? p.baixo ?? menor.justo), confianca };
  }
  julgar(l, c) {
    const antes = this.achados.get(l.id);
    if (antes && antes.preco === l.preco && antes.estado !== 'achado') return antes; // já está na fila ou decidido: não troca o registro
    const est = this.precoDeCompra(l.ficha, l.moeda, c.agoraServidor());
    let g;
    const estG = () => (g ??= this.precoDeCompra(l.ficha, 'orb', c.agoraServidor()));
    const a = this.analisarOferta(l, est, estG, c);
    if (a.lucro === null || (!a.ok && !(a.desconto >= 15 && est.confianca !== 'baixa'))) { this.achados.delete(l.id); return null; }
    const achado = {
      id: l.id, tipo: 'pokemon', nome: l.ficha.nome ?? nomeDe(l.ficha.speciesId), ficha: l.ficha, preco: l.preco, moeda: l.moeda, qtd: 1, vendedor: l.vendedor,
      compravelEm: l.compravelEm, vistoEm: Date.now(), est: { ...est, exemplos: undefined }, estGemas: a.vender === 'orb' ? { ...estG(), exemplos: undefined } : null, analise: a, ivs: avaliarIvs(l.ficha), pokemonId: l.pokemonId ?? l.ficha.id, estado: 'achado',
    };
    this.achados.set(l.id, achado);
    if (a.ok) this.tentarSozinho(achado);
    return achado;
  }

  // Busca as vendas das espécies que apareceram à venda, uma de cada vez e sem pressa
  async lerEspecies() {
    const c = this.ligadas()[1] ?? this.olheiro(); // outra conta, para o histórico não atrasar as ofertas novas
    if (!c || !this.cfg.analise || !this.aguardando.size) return;
    const [e, ofertas] = [...this.aguardando].sort((a, b) => b[1].length - a[1].length)[0];
    this.aguardando.delete(e);
    try { await this.garantirEspecie(c, e); } catch (err) {
      this.aguardando.set(e, [...ofertas, ...(this.aguardando.get(e) ?? [])].slice(-60)); // tenta de novo na próxima volta
      throw err;
    }
    for (const l of ofertas) if (!l.expiraEm || l.expiraEm > c.agoraServidor()) this.julgar(l, c);
    this.emit('mudou');
  }
  async garantirEspecie(c, e, prioridade = 2, comIv = false) {
    // o precificador quer os IVs das vendas: se as guardadas são de antes, lê de novo (uma vez)
    const faltaIv = comIv && !(this.releu ??= new Set()).has(e) && !this.vendas.daEspecie(e).some((v) => v.iv);
    if (this.vendas.idade(e) < this.tempos.especieVale && !faltaIv) return;
    if (faltaIv) { this.releu.add(e); this.cacheModelos = null; }
    const nome = nomeDe(e);
    for (let p = 0; p < 4; p++) {
      const m = await c.historicoGlobal('pokemon', nome, p, { prioridade });
      const novas = this.vendas.somar(m.linhas);
      if (!(m.linhas?.length) || m.temMais === false || (p > 0 && !novas)) break;
      if (prioridade === 2) await espera(this.tempos.folgaEspecie);
    }
    this.vendas.marcarLido(e);
  }

  // ---- Itens ----
  // Guarda o menor preço de cada item uma vez por meia hora (14 dias), para mostrar o caminho do preço
  lembrarPisos(c, resumo) {
    const h = (this.dados.pisos ??= {});
    const agora = Date.now();
    for (const [id, r] of Object.entries(resumo)) {
      const a = (h[id] ??= []);
      const u = a[a.length - 1];
      if (u && agora - u[0] < 1800e3) { u[1] = r.minGold ?? 0; u[2] = r.minOrb ?? 0; continue; }
      a.push([agora, r.minGold ?? 0, r.minOrb ?? 0]);
      while (a.length && agora - a[0][0] > 14 * N.DIA_MS) a.shift();
    }
  }
  async olharItens(c) {
    const m = await c.itens();
    this.lembrarPisos(c, m.resumo ?? {});
    for (const [id, r] of Object.entries(m.resumo ?? {})) {
      const itemId = Number(id);
      const nome = c.catalogo.get(itemId);
      if (!nome) continue;
      this.pisoItens.set(itemId, r);
      if (N.ehPedra(nome) && !this.cfg.pedras) { // o jogo não deixa revender: fica só no Monitor
        for (const [k, a] of this.achados) if (a.itemId === itemId && !['comprando', 'na fila'].includes(a.estado)) this.achados.delete(k);
        continue;
      }
      for (const moeda of ['gold', 'orb']) {
        const piso = moeda === 'gold' ? r.minGold : r.minOrb;
        // o mais barato à venda agora custa mais do que o achado: alguém já levou
        for (const [k, a] of this.achados) if (a.itemId === itemId && a.moeda === moeda && ['achado', 'fora dos limites'].includes(a.estado) && !(piso > 0 && piso <= a.preco)) this.achados.delete(k);
        if (!(piso > 0)) continue;
        const est = N.estimarItem(nome, this.vendas.itens, moeda, c.agoraServidor());
        let estG = moeda === 'gold' ? N.estimarItem(nome, this.vendas.itens, 'orb', c.agoraServidor()) : null;
        const previa = this.analisarOferta({ tipo: 'item', preco: piso, moeda }, est, () => estG, c);
        if (!previa.ok) continue;
        const of = await c.item(itemId, moeda);
        const abertas = (of.linhas ?? []).filter((l) => l.moeda === moeda && l.estado === 'aberto' && l.preco > 0);
        const noAr = new Set(abertas.map((l) => l.id));
        for (const [k, a] of this.achados) if (a.itemId === itemId && a.moeda === moeda && ['achado', 'fora dos limites'].includes(a.estado) && !noAr.has(k)) this.achados.delete(k);
        const porDia = (m) => this.vendas.itens.filter((v) => v.nome === nome && v.m === m && c.agoraServidor() - v.em < N.DIA_MS).reduce((s, v) => s + v.q, 0);
        const dia = porDia(moeda);
        if (previa.vender === 'orb') { // o preço de saída em gemas também respeita quem já está vendendo em gemas
          const outras = ((await c.item(itemId, 'orb')).linhas ?? []).filter((l) => l.moeda === 'orb' && l.estado === 'aberto' && l.preco > 0);
          estG = N.saidaItem(estG, outras, porDia('orb'));
        }
        for (const l of abertas) {
          if (l.moeda !== moeda || l.estado !== 'aberto' || this.meusNicks().has(String(l.vendedor).toLowerCase())) continue;
          // no máximo um quarto do que vende por dia, para não encalhar
          const qtd = Math.min(l.qtd, Math.max(1, Math.floor((previa.vender === 'orb' ? porDia('orb') : dia) / 4)));
          const saida = N.saidaItem(est, abertas.filter((x) => x.id !== l.id), dia);
          const a = this.analisarOferta({ ...l, tipo: 'item' }, saida, () => estG, c, qtd);
          if (!a.ok) { if (this.achados.get(l.id)?.estado === 'achado') this.achados.delete(l.id); continue; }
          if (this.achados.has(l.id) && this.achados.get(l.id).estado !== 'achado') continue;
          const achado = { id: l.id, tipo: 'item', nome, itemId, preco: l.preco, moeda, qtd, vendedor: l.vendedor, compravelEm: l.compravelEm, vistoEm: Date.now(), est: { ...saida, exemplos: undefined }, estGemas: a.vender === 'orb' ? { ...estG, exemplos: undefined } : null, analise: a, ivs: null, estado: 'achado' };
          this.achados.set(l.id, achado);
          this.tentarSozinho(achado);
        }
      }
    }
  }

  // Ainda está à venda pelo mesmo preço? true, false, ou null quando não dá para saber
  async aindaAVenda(c, a, prioridade = 1) {
    if (a.tipo === 'item') {
      const linhas = (await c.item(a.itemId, a.moeda, { prioridade })).linhas ?? [];
      return linhas.some((l) => l.id === a.id && l.estado === 'aberto' && l.preco === a.preco);
    }
    const linhas = (await c.listar(a.moeda, 0, { ordem: 'baratos', especieId: Number(a.ficha.speciesId) }, { prioridade })).linhas ?? [];
    if (linhas.some((l) => l.id === a.id && l.estado === 'aberto' && l.preco === a.preco)) return true;
    // a página vem do mais barato para o mais caro: se ela passa do preço dele e ele não está, já saiu
    return linhas.length < 24 || linhas[linhas.length - 1].preco > a.preco ? false : null;
  }
  // Tira da lista os Pokémon que outra pessoa já comprou, um de cada vez, começando pelo conferido há mais tempo
  async conferirAchados() {
    const c = this.ligadas()[1] ?? this.olheiro();
    if (!c) return;
    const visto = (a) => a.conferidoEm ?? a.vistoEm;
    const a = [...this.achados.values()].filter((x) => x.tipo === 'pokemon' && ['achado', 'fora dos limites'].includes(x.estado) && Date.now() - visto(x) > (this.tempos.reconferir ?? 60e3)).sort((x, y) => Number(y.analise.ok) - Number(x.analise.ok) || visto(x) - visto(y))[0];
    if (!a) return;
    const r = await this.aindaAVenda(c, a, 2);
    a.conferidoEm = Date.now();
    if (r === false && ['achado', 'fora dos limites'].includes(a.estado)) { this.achados.delete(a.id); this.emit('mudou'); }
  }

  // ---- Comprar ----
  gastoHoje(moeda) {
    if (this.dados.gastos.dia !== hoje()) this.dados.gastos = { dia: hoje(), gold: 0, orb: 0 };
    return this.dados.gastos[moeda];
  }
  saldo(c, moeda) { return Number(moeda === 'gold' ? c.estado?.gold : c.estado?.orbs) || 0; }
  vagas(c) {
    const max = Number(c.regras.maxAnunciosPokemon) || 10;
    const anunciados = (this.anuncios.get(c.id)?.linhas ?? []).filter((l) => l.tipo === 'pokemon').length;
    const naMao = this.dados.posicoes.filter((p) => p.conta === c.id && p.tipo === 'pokemon' && p.estado === 'comprado' && !p.guardar).length;
    return max - anunciados - naMao;
  }
  // Quantas outras ofertas esta conta vai pedir na mesma hora. O sorteio do jogo leva 3 segundos e prende a conta: a segunda oferta perderia a janela.
  choques(c, a) {
    const quando = (x) => x.abreEm ?? Date.now();
    return [...this.achados.values(), ...(this.avulsas?.values() ?? [])].filter((x) => x !== a && x.contaCompra === c.id && ['na fila', 'comprando'].includes(x.estado) && Math.abs(quando(x) - quando(a)) < 6000).length;
  }
  // A conta que vai buscar esta oferta: a que está livre nessa hora, pode levar mais unidades e está há mais tempo sem comprar
  escolher(a) {
    let motivo = 'nenhuma conta liberada para comprar está conectada';
    const podem = [];
    for (const c of this.compradoras().sort((x, y) => this.saldo(y, a.moeda) - this.saldo(x, a.moeda))) {
      if (a.tipo === 'pokemon' && this.vagas(c) <= 0) { motivo = 'as contas já estão com o máximo de anúncios de Pokémon'; continue; }
      const r = N.cabe({ preco: a.preco, qtd: a.qtd, lim: this.cfg.lim[a.moeda], gasto: this.gastoHoje(a.moeda), saldo: this.saldo(c, a.moeda), diarias: a.moeda === 'gold' ? a.analise.diarias : 0 });
      if (r.qtd > 0) podem.push({ c, qtd: r.qtd, choques: this.choques(c, a), em: this.usouEm.get(c.id) ?? 0 });
      else if (!podem.length) motivo = r.motivo;
    }
    podem.sort((x, y) => x.choques - y.choques || y.qtd - x.qtd || x.em - y.em); // empate: a de mais saldo
    return podem[0] ? { c: podem[0].c, qtd: podem[0].qtd } : { motivo };
  }

  tentarSozinho(a) {
    if (!this.cfg.compraAuto || this.tentadas.has(a.id)) return;
    if (a.tipo === 'item' && N.ehPedra(a.nome) && !this.cfg.pedras) return;
    if (a.analise.lucro < (this.cfg.lucroMin?.[a.moeda] ?? 0)) { a.estado = 'fora dos limites'; a.obs = 'lucro menor que o mínimo que você pediu'; return; }
    const e = this.escolher(a);
    if (!e.c) { a.estado = 'fora dos limites'; a.obs = e.motivo; return; }
    this.tentadas.add(a.id);
    a.estado = 'na fila';
    const presa = Math.max(0, Number(a.compravelEm || 0) - e.c.agoraServidor());
    const falta = presa + this.atrasoCompra();
    a.contaCompra = e.c.id;
    a.abreEm = Date.now() + falta;
    this.usouEm.set(e.c.id, a.abreEm);
    this.reservar(a.id, falta).then((ok) => { if (!ok && a.estado === 'na fila') { a.estado = 'com o Sniper'; a.obs = 'o Sniper já está atrás dessa oferta'; this.emit('mudou'); } });
    a.esperou = presa > 0;
    // A oferta nova só abre 2 minutos depois, e o jogo sorteia entre quem pede nos primeiros segundos. Por isso a conferência
    // é feita ANTES de abrir; na hora, o pedido sai direto.
    const antes = this.tempos.antes;
    if (presa > antes * 1.7) setTimeout(() => this.conferirAntes(a, e.c), presa - antes).unref?.();
    setTimeout(() => {
      if (a.estado === 'saiu' || a.estado === 'com o Sniper') return;
      if (!this.rodando || !this.cfg.compraAuto) { a.estado = 'achado'; this.tentadas.delete(a.id); return; }
      this.comprar(a).catch((err) => console.error('compra:', err));
    }, falta).unref?.();
  }

  async conferirAntes(a, c) {
    if (!this.rodando || a.estado !== 'na fila') return;
    c.compraEm = Date.now() + this.tempos.antes; // deixa a conta livre na hora de pedir
    const r = await this.aindaAVenda(c, a, 0).catch(() => null);
    a.conferidoEm = Date.now();
    if (r === false && a.estado === 'na fila') { a.estado = 'saiu'; this.achados.delete(a.id); this.emit('mudou'); }
  }

  // Compra pedida por você (botão) ou pelo programa. `manual` pula a chave geral, mas não pula os limites.
  async comprar(a) {
    this.tentadas.add(a.id);
    // oferta nova fica 2 minutos presa pelo jogo: espera liberar em vez de pedir antes da hora
    const presa = Number(a.compravelEm || 0) - (this.olheiro()?.agoraServidor() ?? Date.now());
    if (presa > 0) { a.estado = 'na fila'; this.emit('mudou'); await espera(Math.min(presa, 180e3) + this.atrasoCompra()); }
    else if (Date.now() - (a.conferidoEm ?? a.vistoEm) > 20e3) {
      const c0 = this.compradoras()[0];
      const r = c0 ? await this.aindaAVenda(c0, a, 0).catch(() => null) : null;
      if (r === false) { this.achados.delete(a.id); this.avulsas?.delete(a.id); this.emit('mudou'); return { ok: false, motivo: 'outra pessoa já comprou essa oferta' }; }
    }
    if (!await this.reservar(a.id, 0)) { a.estado = 'com o Sniper'; a.obs = 'o Sniper já está atrás dessa oferta'; this.emit('mudou'); return { ok: false, motivo: 'o Sniper já está atrás dessa oferta' }; }
    const e = this.escolher(a); // confere de novo com o saldo e os gastos de agora
    if (!e.c) { a.estado = 'fora dos limites'; a.obs = e.motivo; this.emit('mudou'); return { ok: false, motivo: e.motivo }; }
    const { c, qtd } = e;
    const total = a.preco * qtd;
    this.dados.gastos[a.moeda] = this.gastoHoje(a.moeda) + total; // reserva antes de pedir
    a.estado = 'comprando';
    a.contaCompra = c.id;
    a.abreEm = Date.now();
    this.usouEm.set(c.id, Date.now());
    if (a.tipo === 'item') a.bolsaAntes = Number(c.estado?.items?.[a.itemId]) || 0;
    this.emit('mudou');
    const devolver = (t) => { this.dados.gastos[a.moeda] = Math.max(0, this.gastoHoje(a.moeda) - t); };
    try {
      const r = await c.comprar(a, qtd);
      this.falhas.set(c.id, 0);
      if (!r.ok) {
        devolver(total);
        a.estado = 'perdeu';
        this.lembrarDisputa(false, a.esperou ? r : { ...r, depois: null });
        this.anotar(`${a.nome}: outro jogador levou.${r.disputa > 1 ? ` ${r.disputa} pediram a mesma oferta.` : ''}`);
        this.salvar();
        return { ok: false, motivo: 'outro jogador levou' };
      }
      devolver(total - r.qtd * a.preco);
      this.lembrarDisputa(true, a.esperou ? r : { ...r, depois: null });
      this.registrarCompra(c, a, r.qtd);
      return { ok: true };
    } catch (err) {
      a.estado = 'sem confirmação';
      // o jogo não avisa quando a oferta já tinha saído: olha a vitrine antes de culpar a conta
      if (err.codigo === 'sem-resposta') {
        const r = await this.aindaAVenda(c, a, 0).catch(() => null);
        if (r === true) { devolver(total); a.estado = 'achado'; this.salvar(); return { ok: false, motivo: 'o jogo não respondeu e a oferta continua à venda. Tente de novo' }; }
        if (r === false) {
          this.anotar(`${a.nome}: a oferta saiu do mercado antes de o jogo confirmar.`);
          this.conferirDepois(c, a, qtd, () => devolver(total));
          this.salvar();
          return { ok: false, motivo: 'a oferta saiu do mercado antes de o jogo confirmar. Se tiver dúvida, olhe sua bolsa' };
        }
      }
      const n = (this.falhas.get(c.id) ?? 0) + 1;
      this.falhas.set(c.id, n);
      const verif = VERIFICACAO.test(err.message);
      if (verif || n >= 3) this.pausar(c.id, verif ? 'o jogo pediu uma verificação. Abra essa conta e responda.' : 'três compras seguidas sem resposta do jogo. Volta sozinha em 10 minutos.', verif ? 0 : this.tempos.descanso ?? 600e3);
      else this.anotar(`${a.nome}: o jogo não confirmou a compra (${err.message}).`, 'atencao');
      // pode ter dado certo e só a resposta ter se perdido: confere pela bolsa da conta
      this.conferirDepois(c, a, qtd, () => devolver(total));
      this.salvar();
      return { ok: false, motivo: verif ? 'o jogo pediu uma verificação nessa conta' : `o jogo não confirmou (${err.message})` };
    }
  }

  // Placar das disputas pelas ofertas, para saber se a compra está chegando a tempo
  lembrarDisputa(ok, r) {
    const l = (this.dados.disputas ??= []);
    l.push([Date.now(), ok ? 1 : 0, r.disputa ?? 0, r.depois ?? null]);
    if (l.length > 3000) l.splice(0, l.length - 3000);
  }
  disputas() {
    const desde = Date.now() - N.DIA_MS;
    const l = (this.dados.disputas ?? []).filter((x) => x[0] >= desde);
    const com = l.filter((x) => x[2] > 0);
    const ms = l.map((x) => x[3]).filter((x) => x !== null).sort((a, b) => a - b);
    return { pedidos: l.length, ganhas: l.filter((x) => x[1]).length, jogadores: com.length ? com.reduce((s, x) => s + x[2], 0) / com.length : null, depois: ms.length ? ms[ms.length >> 1] : null };
  }

  registrarCompra(c, a, qtd) {
    a.estado = 'comprado';
    this.dados.posicoes.push({
      uid: `${a.id}-${Date.now()}`, conta: c.id, tipo: a.tipo, pid: a.pokemonId ?? null, itemId: a.itemId ?? null, nome: a.nome, ficha: a.ficha ? N.deFicha(a.ficha) : null,
      qtd, custo: a.preco * qtd, moeda: a.moeda, plano: a.analise?.vender ?? a.moeda, em: Date.now(), diarias: 0, tentativas: 0, estado: 'comprado',
      tentarEm: Date.now() + (a.tipo === 'pokemon' ? this.tempos.anunciar : 120e3), // se o jogo ainda não deixar, a resposta dele diz e tentamos de novo
      ...(a.uso === 'time' ? { guardar: true } : {}),
    });
    if (a.uso !== 'time') setTimeout(() => { const x = this.anuncios.get(c.id); if (x) x.em = 0; }, this.tempos.anunciar + 500).unref?.(); // anuncia já, sem esperar a próxima volta
    this.historico?.completar(c.id, { moeda: a.moeda, bruto: a.preco * qtd, pid: a.pokemonId ?? null, nome: a.nome, nivel: a.ficha?.level, tipo: a.tipo, qtd });
    this.anotar(`Comprou ${qtd > 1 ? `${qtd}x ` : ''}${a.nome} na conta ${this.rotulo(c.id)} por ${fmt(a.preco * qtd, a.moeda)}. ${a.uso === 'time' ? 'Ele é para o seu time: não vai para a venda.' : a.analise?.vender === 'orb' && a.estGemas ? `Vai revender em gemas: preço justo de ${fmt(a.estGemas.justo * qtd, 'orb')}.` : a.est?.justo ? `Preço justo: ${fmt(a.est.justo * qtd, a.moeda)}.` : ''}`, 'compra');
    this.salvar();
  }

  conferirDepois(c, a, qtd, devolver) {
    let vezes = 0;
    const naBolsa = () => Number(c.estado?.items?.[a.itemId]) || 0;
    const chegou = () => (a.tipo === 'pokemon' ? c.estado?.pokemons?.some((p) => p.id === a.pokemonId) : naBolsa() - (a.bolsaAntes ?? 0) >= qtd);
    const t = setInterval(() => {
      if (chegou()) { clearInterval(t); this.registrarCompra(c, a, qtd); } else if (++vezes >= 12) { clearInterval(t); devolver(); this.salvar(); }
    }, 10e3);
    t.unref?.();
  }

  pausar(id, motivo, porMs = 0) {
    this.pausas.set(id, motivo);
    if (porMs) setTimeout(() => { if (this.pausas.get(id) === motivo) this.retomar(id); }, porMs).unref?.();
    this.anotar(`Conta ${this.rotulo(id)} parada: ${motivo}`, 'erro');
  }
  retomar(id) {
    this.pausas.delete(id);
    this.falhas.set(id, 0);
    for (const p of this.dados.posicoes) if (p.conta === id && p.estado === 'comprado') p.tentativas = 0; // volta a tentar anunciar do zero
    this.emit('mudou'); }

  // Você decide: guardar para usar, ou mandar para a venda
  guardar(uid, on) {
    const p = this.dados.posicoes.find((x) => x.uid === uid && x.estado === 'comprado');
    if (!p) return { ok: false, motivo: 'essa compra já foi anunciada ou vendida' };
    p.guardar = !!on;
    if (!on) { Object.assign(p, { tentarEm: 0, tentativas: 0, obs: undefined }); const x = this.anuncios.get(p.conta); if (x) x.em = 0; }
    this.salvar(); this.emit('mudou');
    return { ok: true };
  }

  // ---- Vender ----
  async cuidarDasVendas() {
    for (const c of this.ligadas()) {
      const minhas = this.dados.posicoes.filter((p) => p.conta === c.id && ['comprado', 'anunciado'].includes(p.estado) && !p.guardar);
      const ultima = this.anuncios.get(c.id)?.em ?? 0;
      if (Date.now() - ultima < (minhas.length ? this.tempos.vendas : this.tempos.vendas * 4)) continue;
      await this.lerAnuncios(c);
      for (const p of minhas) await this.cuidarDe(c, p);
    }
  }
  async lerAnuncios(c) {
    const m = await c.meus();
    this.anuncios.set(c.id, { em: Date.now(), linhas: m.linhas ?? [] });
    this.emit('mudou');
    return m.linhas ?? [];
  }
  estimativa(p, moeda, c) {
    return p.tipo === 'pokemon' ? N.estimar(p.ficha, this.vendas.daEspecie(p.ficha.e), moeda, c.agoraServidor()) : N.estimarItem(p.nome, this.vendas.itens, moeda, c.agoraServidor());
  }

  async cuidarDe(c, p) {
    const linhas = this.anuncios.get(c.id)?.linhas ?? [];
    const meu = linhas.find((l) => (p.anuncioId ? l.id === p.anuncioId : p.tipo === 'pokemon' ? l.pokemonId === p.pid : false));
    if (meu) {
      if (p.estado !== 'anunciado') { // você anunciou pelo próprio jogo: a Central acompanha daqui
        Object.assign(p, { estado: 'anunciado', anuncioId: meu.id, moedaVenda: meu.moeda, anunciadoEm: Date.now(), precoEm: Date.now(), obs: undefined });
        this.anotar(`${p.nome} já estava anunciado na conta ${this.rotulo(c.id)} por ${fmt(meu.preco * p.qtd, meu.moeda)}. Acompanho a venda daqui.`, 'venda');
      }
      p.preco = meu.preco;
      if (this.cfg.vendaAuto && !this.pausas.has(c.id)) await this.ajustar(c, p, meu);
      return;
    }
    if (p.estado === 'anunciado') { await this.conferirSaida(c, p); return; }
    if (p.tipo === 'item' && N.ehPedra(p.nome) && !this.cfg.pedras) { // comprada antes desta regra: solta, sem parar a conta
      Object.assign(p, { estado: 'fora do controle', obs: 'pedra não dá para revender: use no jogo' });
      this.anotar(`${p.qtd > 1 ? `${p.qtd}x ` : ''}${p.nome} fica com você na conta ${this.rotulo(c.id)}: pedra não dá para revender. Parei de tentar anunciar.`);
      this.salvar();
      return;
    }
    if (!this.cfg.vendaAuto || this.pausas.has(c.id) || Date.now() < (p.tentarEm ?? 0)) return;
    if (p.tipo === 'pokemon') {
      if (this.protegidos(c.id).has(p.pid)) return; // você colocou no time de PvP: não vende
      if (!c.estado.pokemons?.some((x) => x.id === p.pid)) return;
      if (linhas.filter((l) => l.tipo === 'pokemon').length >= (Number(c.regras.maxAnunciosPokemon) || 10)) return;
      await this.garantirEspecie(c, p.ficha.e, 1);
    } else {
      if (Number(c.estado.items?.[p.itemId] ?? 0) < p.qtd) return;
      if (linhas.some((l) => l.tipo !== 'pokemon' && Number(l.itemId) === Number(p.itemId))) { p.obs = 'espera: o jogo só deixa um anúncio por item, e já há um deste'; return; }
    }
    if (linhas.length >= (Number(c.regras.maxAnuncios) || 20)) { p.obs = 'espera: a conta já está com 20 anúncios abertos'; return; }
    const dias = Math.max(1, Number(this.cfg.diasAnuncio) || 2);
    const diaria = p.tipo === 'pokemon' ? Number(c.regras.taxaDiaria) || 0 : 0;
    if (p.tipo === 'item' && !this.pisoItens.get(p.itemId)) return; // ainda não leu quanto os outros estão pedindo: espera, para não anunciar caro demais
    const saida = this.melhorVenda(c, p, diaria * dias);
    const { preco, piso, moeda } = saida;
    const r = await this.anunciar(c, { tipo: p.tipo, pokemonId: p.pid, itemId: p.itemId, qtd: p.qtd, preco, moeda, dias });
    if (r.ok) {
      Object.assign(p, { estado: 'anunciado', anuncioId: r.id, preco, piso, moedaVenda: moeda, cambio: saida.cambio, anunciadoEm: Date.now(), precoEm: Date.now(), diarias: p.diarias + diaria * dias, tentativas: 0 });
      this.anotar(`Anunciou ${p.nome} na conta ${this.rotulo(c.id)} por ${fmt(preco * p.qtd, moeda)}.`, 'venda');
    } else if (!r.verificacao && Date.now() - p.em < ((Number(c.regras.reanuncioMin) || 30) + 5) * 60e3) {
      // recém-comprado: o jogo pode segurar por alguns minutos. Não é falha: espera o que ele disser (ou 5 minutos) e tenta de novo
      const min = /(\d+)\s*min/i.exec(r.motivo ?? '');
      p.tentarEm = Date.now() + (min ? Number(min[1]) * 60e3 + 20e3 : this.tempos.esperaJogo);
      p.obs = `o jogo ainda não deixou anunciar${r.motivo && r.motivo !== 'o anúncio não apareceu na lista' ? ` (${r.motivo})` : ''}`;
    } else {
      p.tentativas++;
      p.tentarEm = Date.now() + 10 * 60e3 * p.tentativas;
      p.obs = r.motivo;
      if (r.verificacao) this.pausar(c.id, 'o jogo pediu uma verificação para anunciar. Abra essa conta e responda.');
      else if (p.tentativas === 3) { // só este fica para depois; a conta continua comprando e vendendo o resto
        p.tentarEm = Date.now() + 6 * 3600e3;
        this.anotar(`Não consegui anunciar ${p.nome} na conta ${this.rotulo(c.id)} (${r.motivo}). Tento de novo em 6 horas. Se preferir, anuncie pelo próprio jogo, por ${fmt(preco, moeda)}${p.qtd > 1 ? ' cada' : ''}.`, 'atencao');
      }
    }
    this.salvar();
  }

  // Preço e moeda do anúncio. Comprado em coins: gemas só com preço bem conhecido e 10% a mais no bolso; senão, coins como sempre.
  melhorVenda(c, p, diarias) {
    const r = p.tipo === 'item' ? this.pisoItens.get(p.itemId) : null;
    const em = (moeda, custo) => {
      const est = this.estimativa(p, moeda, c);
      const pr = N.precosDeVenda({ custo: custo / p.qtd, moeda, est, regras: N.regrasPara(p.tipo, c.regras), margemSaida: this.cfg.margemSaida, diarias: moeda === p.moeda ? diarias : 0 });
      let preco = pr.inicial;
      const menor = moeda === 'gold' ? r?.minGold : r?.minOrb;
      if (menor > 0) preco = Math.max(pr.piso, Math.min(preco, menor - 1));
      return { moeda, preco, piso: pr.piso, est, recebe: N.liquido(preco * p.qtd, moeda, N.regrasPara(p.tipo, c.regras)) };
    };
    const normal = em(p.moeda, p.custo);
    const cambio = this.cambio();
    if (p.moeda !== 'gold' || !this.cfg.venderGemas || !cambio) return normal;
    const gemas = { ...em('orb', (p.custo + diarias) / cambio), cambio };
    const certeza = N.NIVEL_CONFIANCA[gemas.est.confianca] >= N.NIVEL_CONFIANCA[this.cfg.confiancaMin ?? 'alta'];
    // acima do preço justo em gemas ninguém compra: aí não é melhor negócio, é só um número maior
    if (!certeza || gemas.preco > gemas.est.justo * 1.05 || (r?.minOrb > 0 && gemas.preco >= r.minOrb)) return normal;
    const emCoinsVende = normal.est.justo !== null && normal.preco <= normal.est.justo * 1.05;
    return !emCoinsVende || gemas.recebe * cambio > normal.recebe * 1.1 ? gemas : normal;
  }

  // Põe um anúncio e confere na lista se ele apareceu (é a lista que manda, não a resposta)
  async anunciar(c, { tipo, pokemonId = null, itemId = null, qtd = 1, preco, moeda, dias = 2 }) {
    const antes = new Set((this.anuncios.get(c.id)?.linhas ?? []).map((l) => l.id));
    let motivo = '';
    try {
      await c.pedir({ t: 'market.criar', tipo, itemId: tipo === 'item' ? itemId : null, pokemonId: tipo === 'pokemon' ? pokemonId : null, casaId: null, bicicletaId: null, qtd, preco, moeda, dias },
        (m) => m.t === 'batalha' && m.ev.some((e) => e.k === 'marketCriado' || e.k === 'marketLimitePokemon'), { prazoMs: 8000 });
    } catch (err) {
      motivo = err.message;
      if (VERIFICACAO.test(motivo)) return { ok: false, motivo, verificacao: true };
    }
    const linhas = await this.lerAnuncios(c).catch(() => []);
    const l = linhas.find((x) => (tipo === 'pokemon' ? x.pokemonId === pokemonId : !antes.has(x.id) && Number(x.itemId) === itemId && x.preco === preco));
    return l ? { ok: true, id: l.id } : { ok: false, motivo: motivo || 'o anúncio não apareceu na lista' };
  }

  async ajustar(c, p, meu) {
    const agora = c.agoraServidor();
    const mv = p.moedaVenda ?? p.moeda;
    const piso = p.piso ?? N.precosDeVenda({ custo: p.custo / p.qtd, moeda: p.moeda, est: null, regras: N.regrasPara(p.tipo, c.regras), margemSaida: this.cfg.margemSaida, diarias: p.diarias }).piso;
    const vence = Number(meu.expiraEm) - agora;
    if (p.tipo === 'pokemon' && vence > 0 && vence < 3600e3 && c.estado.gold - this.cfg.lim.gold.reserva > c.regras.taxaDiaria) {
      await c.pedir({ t: 'market.estender', id: meu.id, dias: 1 }, (m) => m.t === 'batalha' && m.ev.some((e) => e.k === 'marketEstendido'), { prazoMs: 8000 }).catch(() => {});
      p.diarias += Number(c.regras.taxaDiaria) || 0;
      this.salvar();
    }
    const livre = Math.max(Number(meu.editavelEm) || 0, Number(meu.compravelEm) || 0) <= agora;
    if (!livre || Date.now() - (p.precoEm ?? 0) < this.cfg.baixarHoras * 3600e3) return;
    const novo = N.proximoPreco(meu.preco, piso, this.cfg.baixarPct);
    p.precoEm = Date.now();
    if (novo === meu.preco) { this.salvar(); return; }
    const r = await this.mudarPreco(c, meu, novo);
    if (r.ok) { p.preco = novo; this.anotar(`${p.nome} não vendeu ainda: preço de ${fmt(meu.preco, mv)} para ${fmt(novo, mv)}.`, 'info'); }
    this.salvar();
  }

  async mudarPreco(c, l, preco) {
    let motivo = '';
    try { await c.pedir({ t: 'market.editar', id: l.id, preco, moeda: l.moeda }, (m) => m.t === 'market' && m.aba === 'meus', { prazoMs: 4000 }); } catch (err) { motivo = err.codigo === 'jogo' ? err.message : ''; }
    const linhas = await this.lerAnuncios(c).catch(() => []);
    return linhas.find((x) => x.id === l.id)?.preco === preco ? { ok: true } : { ok: false, motivo: motivo || 'o jogo ainda não deixa mudar esse preço (é preciso esperar 30 minutos entre mudanças)' };
  }
  async cancelar(c, id) {
    let motivo = '';
    try { await c.pedir({ t: 'market.cancelar', id }, (m) => m.t === 'batalha' && m.ev.some((e) => e.k === 'marketCancelado'), { prazoMs: 6000 }); } catch (err) { motivo = err.message; }
    const linhas = await this.lerAnuncios(c).catch(() => null);
    return linhas && !linhas.some((l) => l.id === id) ? { ok: true } : { ok: false, motivo: motivo || 'o anúncio continua na lista' };
  }

  // ---- Histórico das suas contas ----
  // A primeira página de cada conta de tempos em tempos; na primeira vez, volta até 30 páginas para trás, sem pressa
  async lerHistoricos() {
    const c = this.ligadas().filter((x) => Date.now() - (this.historicoEm[x.id] ?? 0) > this.tempos.historico).sort((a, b) => (this.historicoEm[a.id] ?? 0) - (this.historicoEm[b.id] ?? 0))[0];
    if (!c) return;
    this.historicoEm[c.id] = Date.now();
    const tudo = !this.historico.lidoTudo[c.id];
    for (let p = 0; p < 30; p++) {
      const m = await c.historico(p, { prioridade: 2 });
      const linhas = m.linhas ?? [];
      if (linhas.length && !this.amostra) this.amostra = linhas.slice(0, 4).map((l) => Object.fromEntries(Object.entries(l).map(([k, v]) => [k, k === 'ficha' ? '(ficha)' : /vendedor|comprador|nick|outro|parceiro/i.test(k) ? (String(v?.nick ?? v).toLowerCase() === String(c.estado.nick).toLowerCase() ? '(eu)' : '(outra pessoa)') : v])));
      const novas = this.historico.somar(c.id, c.estado?.nick, linhas, c.regras);
      if (novas) this.emit('mudou');
      const fim = !linhas.length || m.temMais === false;
      if (fim || (!tudo && novas < linhas.length)) { if (tudo && fim) this.historico.lidoTudo[c.id] = 1; break; }
      if (p === 29) this.historico.lidoTudo[c.id] = 1;
      await espera(this.tempos.folgaEspecie);
    }
  }
  // O que foi comprado em coins e vendido em gemas, com o câmbio do dia da venda
  cruzadas() { return this.dados.posicoes.filter((p) => p.estado === 'vendido' && p.moeda === 'gold' && p.moedaVenda === 'orb' && p.cambio); }
  diarias() { return new Map(this.dados.posicoes.filter((p) => p.pid && p.diarias).map((p) => [p.pid, p.diarias])); }

  // ---- Precificador ----
  modelos() {
    if (this.cacheModelos && Date.now() - this.cacheModelos.em < 15 * 60e3) return this.cacheModelos;
    const todas = [...this.vendas.porEspecie.values()].flat();
    const agora = this.olheiro()?.agoraServidor() ?? Date.now();
    for (const v of todas) if (v.iv && v.i === undefined) v.i = arranjo({ speciesId: v.e, level: v.l, quality: v.q, potencia: v.p, shiny: !!v.s, ivs: objeto(v.iv.split('.')) }) ?? 0;
    this.cacheModelos = { em: Date.now(), gold: P.ajustar(todas, 'gold', agora), orb: P.ajustar(todas, 'orb', agora) };
    return this.cacheModelos;
  }
  preco(alvo, moeda, agora) { const m = this.modelos()[moeda]; const v = this.vendas.daEspecie(alvo.e); return m ? P.precificar(m, alvo, v, agora) : N.estimar(alvo, v, moeda, agora); }
  // Quanto vale um Pokémon descrito por você (ele não precisa estar na conta nem à venda)
  // `texto` é a ficha copiada do jogo; quando vem, vale ela
  async precificar({ texto, ...p }) {
    const lida = texto ? lerFicha(texto) : null;
    if (lida) {
      if (!lida.especie || !especieDe(lida.especie)) throw new Error(`Não conheço ${lida.nome ?? 'esse Pokémon'} ainda.`);
      p = { ...lida, nivel: lida.nivel, potencia: lida.potencia ?? 1 };
    }
    const { especie, nivel, nota, potencia, refino, shiny, tmElemental, tmAoe, qualidade, ivs, refinos } = p;
    const e = Number(especie);
    if (!especieDe(e)) throw new Error('Não encontrei esse Pokémon.');
    const c = this.olheiro();
    if (c) await this.garantirEspecie(c, e, 1, true).catch(() => {});
    const agora = c?.agoraServidor() ?? Date.now();
    const vendas = this.vendas.daEspecie(e);
    const num = (v, min, max, padrao) => (v === '' || v === null || v === undefined || !Number.isFinite(Number(v)) ? padrao : Math.min(max, Math.max(min, Number(v))));
    const s = shiny ? 1 : 0;
    const notas = vendas.filter((v) => v.s === s).map((v) => v.n).sort((a, b) => a - b);
    const comum = notas.length >= 5 ? notas[notas.length >> 1] : s ? 5 : 3.6;
    const alvo = { e, l: Math.round(num(nivel, 1, 100000, 100)), n: num(nota, 0, 10, comum), p: Math.round(num(potencia, 1, 5, 1)), q: 1, s, z: tmElemental ? 1 : 0, a: tmAoe ? 1 : 0, r: Math.round(num(refino, 0, 100, 0)) };
    const completos = ivs && STATS.every((k) => Number(ivs[k]) >= 1 && Number(ivs[k]) <= 32);
    const inteira = completos ? { speciesId: e, level: alvo.l, quality: num(qualidade, 0.8, 1.8, 1.4), potencia: alvo.p, shiny: !!s, nota: alvo.n, ivs: objeto(STATS.map((k) => ivs[k])), refino: refinos } : null;
    if (inteira) alvo.i = arranjo(inteira);
    const regras = c?.regras;
    const r = { ficha: lida, especie: e, nome: nomeDe(e), alvo, vendas: vendas.length, cambio: this.cambio(), ofertas: [], modelo: !!this.modelos().gold };
    for (const m of ['gold', 'orb']) { const x = this.preco(alvo, m, agora); r[m] = { ...x, recebe: x.justo === null ? null : N.liquido(x.justo, m, regras) }; }
    if (s) r.gold = { ...r.gold, justo: null, recebe: null, n: 0, exemplos: [] }; // shiny só é vendido em gemas
    // a conta aberta é a da moeda em que o preço é mais firme
    const firme = { alta: 3, media: 2, baixa: 1 };
    const mm = s || (r.gold.justo === null) || (firme[r.orb.confianca] ?? 0) > (firme[r.gold.confianca] ?? 0) ? 'orb' : 'gold';
    const modelo = this.modelos()[mm];
    if (modelo && r[mm].justo) r.conta = { moeda: mm, passos: P.passos(modelo, alvo, r[mm].justo), vendasComIv: modelo.comIv };
    if (inteira) { const a = avaliarIvs(inteira); if (a) r.ivs = { ...a, ivs: inteira.ivs, lugar: Math.round((Math.exp(alvo.i ?? 0) - 1) * 1000) / 10 }; }
    if (c) {
      for (const m of s ? ['orb'] : ['gold', 'orb']) {
        try {
          const l = (await c.listar(m, 0, { ordem: 'baratos', especieId: e, nivelMin: String(Math.floor(alvo.l * 0.75)), notaMin: String(Math.max(0, Math.round((alvo.n - 0.2) * 10) / 10)), soShiny: !!s, soP5: alvo.p >= 5 })).linhas ?? [];
          for (const o of l.filter((x) => Number(x.ficha?.speciesId) === e && !!x.ficha.shiny === !!s && x.estado === 'aberto').slice(0, 5)) r.ofertas.push(this.paraTabela(o));
        } catch (err) { if (!err.codigo) throw err; r.semOfertas = true; }
      }
    }
    return r;
  }

  // O anúncio sumiu da lista: vendeu, ou voltou para a bolsa?
  async conferirSaida(c, p) {
    const m = await c.historico(0);
    this.historico?.somar(c.id, c.estado?.nick, m.linhas, c.regras);
    const l = (m.linhas ?? []).find((x) => {
      const em = typeof x.em === 'number' ? x.em : Date.parse(x.em);
      if (em < (p.anunciadoEm ?? p.em) - 600e3 + (c.desvio ? -c.desvio : 0)) return false;
      return p.tipo === 'pokemon' ? Number(x.pokemonId ?? x.ficha?.id) === p.pid : x.moeda === (p.moedaVenda ?? p.moeda) && Number(x.bruto) === p.preco * p.qtd;
    });
    if (l) {
      p.estado = 'vendido';
      p.vendidoEm = Date.now();
      const mv = l.moeda === 'orb' ? 'orb' : l.moeda === 'gold' ? 'gold' : p.moedaVenda ?? p.moeda; // vale a moeda em que vendeu de verdade
      p.moedaVenda = mv;
      p.recebido = Number(l.valor) || N.liquido(Number(l.bruto), mv, N.regrasPara(p.tipo, c.regras));
      const cruzada = mv === 'orb' && p.moeda === 'gold';
      if (cruzada) p.cambio = this.cambio() ?? p.cambio;
      p.lucro = cruzada ? (p.cambio ? p.recebido - (p.custo + p.diarias) / p.cambio : undefined) : p.recebido - p.custo - (p.moeda === 'gold' ? p.diarias : 0);
      if (this.historico) this.historico.cache = null;
      this.emit('vendeu', p);
      this.anotar(`Vendeu ${p.nome} na conta ${this.rotulo(c.id)}: recebeu ${fmt(p.recebido, mv)}${p.lucro === undefined ? '' : `, ${p.lucro >= 0 ? 'lucro' : 'prejuízo'} de ${fmt(Math.abs(p.lucro), mv)}`}${cruzada ? `. Tinha pago ${fmt(p.custo, 'gold')}` : ''}.`, 'venda');
    } else if (p.tipo === 'pokemon' ? c.estado.pokemons?.some((x) => x.id === p.pid) : Number(c.estado.items?.[p.itemId] ?? 0) >= p.qtd) {
      Object.assign(p, { estado: 'comprado', anuncioId: null, em: Date.now(), tentarEm: Date.now() + this.tempos.anunciar });
    } else if ((p.sumido = (p.sumido ?? 0) + 1) >= 5) { p.estado = 'fora do controle'; this.anotar(`${p.nome} saiu da conta ${this.rotulo(c.id)} sem aparecer nas vendas. Parei de acompanhar.`, 'atencao'); }
    this.salvar();
  }

  // ---- Assistente de compra (pesquisa pedida por você) ----
  async pesquisar({ especie, moeda = '', nivelMin = '', notaMin = '', soShiny = false, soP5 = false, paginas = 3 }) {
    const c = this.olheiro();
    if (!c) throw new Error('Nenhuma conta está conectada ao jogo.');
    if (!especieDe(especie)) throw new Error('Não encontrei esse Pokémon.');
    await this.garantirEspecie(c, Number(especie), 1);
    const out = [];
    for (const md of moeda ? [moeda] : ['gold', 'orb']) for (let p = 0; p < paginas; p++) {
      const m = await c.listar(md, p, { especieId: Number(especie), ordem: 'baratos', nivelMin: String(nivelMin || ''), notaMin: String(notaMin || ''), soShiny, soP5 });
      const linhas = (m.linhas ?? []).filter((l) => Number(l.ficha?.speciesId) === Number(especie));
      for (const l of linhas) out.push(this.paraTabela(l));
      if (linhas.length < 24) break;
    }
    this.pesquisa = out;
    return out;
  }
  acharOferta(id) { return this.achados.get(id) ?? this.avulsas?.get(id) ?? this.pesquisa?.find((x) => x.id === id) ?? null; }

  // Quanto vale cada Pokémon seu, nas duas moedas
  meusPokemons() {
    return this.ligadas().map((c) => ({
      conta: c.id,
      lista: (c.estado.pokemons ?? []).map((f) => {
        const vendas = this.vendas.daEspecie(f.speciesId);
        const e = (m) => { if (f.shiny && m === 'gold') return { justo: null, baixo: null, n: 0, confianca: 'nenhuma' }; const x = vendas.length ? this.preco(comIvs(f), m, c.agoraServidor()) : { justo: null, baixo: null, n: 0, confianca: 'nenhuma' }; return { justo: x.justo, baixo: x.logo ?? x.baixo, n: x.n, confianca: x.confianca }; };
        return { ficha: f, gold: e('gold'), orb: e('orb'), ivs: avaliarIvs(f), noTime: this.protegidos(c.id).has(f.id), pesquisado: this.vendas.idade(f.speciesId) < this.tempos.especieVale };
      }),
    }));
  }
  async avaliarMeus() {
    for (const c of this.ligadas()) for (const f of c.estado.pokemons ?? []) await this.garantirEspecie(c, f.speciesId, 1);
    this.emit('mudou');
  }

  // ---- Monitor ----
  nomesItens() { return this.olheiro()?.catalogo ?? this.ultimoCatalogo ?? new Map(); }
  monitor() {
    const c = this.olheiro();
    if (c?.catalogo.size) this.ultimoCatalogo = c.catalogo;
    const agora = c?.agoraServidor() ?? Date.now();
    if (this.cacheAnalise && Date.now() - this.cacheAnalise.em < 60e3) return this.cacheAnalise.r;
    const todas = [...this.vendas.porEspecie.values()].flat();
    const nome = (x) => ({ ...x, nome: nomeDe(x.e) });
    const dia = todas.filter((v) => agora - v.em < N.DIA_MS);
    const antiga = todas.reduce((m, v) => Math.min(m, v.em), agora);
    const r = {
      itens: A.itens({ pisos: this.pisoItens, nomes: this.nomesItens(), vendas: this.vendas.itens, historico: this.dados.pisos, agora }),
      especies: { gold: A.especies(this.vendas.porEspecie, agora, 'gold').slice(0, 60).map(nome), orb: A.especies(this.vendas.porEspecie, agora, 'orb').slice(0, 60).map(nome) },
      nivel: { gold: { pesos: A.pesos(todas, 'gold'), faixas: A.faixasGerais(this.vendas.porEspecie, 'gold') }, orb: { pesos: A.pesos(todas, 'orb'), faixas: A.faixasGerais(this.vendas.porEspecie, 'orb') } },
      vendasDia: { gold: dia.filter((v) => v.m === 'gold').length, orb: dia.filter((v) => v.m === 'orb').length }, horas: (agora - antiga) / 3600e3, total: todas.length, cambio: N.cambio(this.vendas.itens, agora),
    };
    this.cacheAnalise = { em: Date.now(), r };
    return r;
  }
  // Preço por nível de um Pokémon (busca as vendas dele se preciso)
  async nivelDe(especie) {
    const c = this.olheiro();
    if (!c) throw new Error('Nenhuma conta está conectada ao jogo.');
    if (!especieDe(especie)) throw new Error('Não encontrei esse Pokémon.');
    await this.garantirEspecie(c, Number(especie), 1);
    const v = this.vendas.daEspecie(especie);
    const de = (m) => ({ faixas: A.faixasDaEspecie(v, m), pesos: A.pesos(v, m, { especie: Number(especie), minimo: 25 }) });
    return { e: Number(especie), nome: nomeDe(especie), n: v.length, gold: de('gold'), orb: de('orb') };
  }

  // Várias consultas à vitrine ao mesmo tempo, repartidas entre as contas (cada uma no seu ritmo).
  // consultas: [{ moeda, maximo, pagina, filtros, vale(ficha), potencial }]
  async procurarOfertas(consultas, aoProgresso = () => {}) {
    const cs = this.ligadas();
    if (!cs.length) throw new Error('Nenhuma conta está conectada ao jogo.');
    const out = new Map();
    let feitas = 0; let falhas = 0;
    await Promise.all(consultas.map(async (q, i) => {
      try {
        const m = await cs[i % cs.length].listar(q.moeda, q.pagina ?? 0, q.filtros);
        for (const l of m.linhas ?? []) if (l.ficha && l.estado === 'aberto' && l.preco <= q.maximo && !this.meusNicks().has(String(l.vendedor).toLowerCase()) && q.vale(l.ficha)) { const k = `${q.potencial ? 'p' : 'a'}${l.id}`; if (!out.has(k)) out.set(k, { l, potencial: !!q.potencial }); }
      } catch (err) { if (!err.codigo) throw err; falhas++; }
      aoProgresso(++feitas / consultas.length);
    }));
    if (falhas === consultas.length) throw new Error('O jogo não respondeu às buscas. Tente de novo em um minuto.');
    return [...out.values()];
  }
  // Preço justo de uma ficha qualquer nas duas moedas, com o que já está guardado
  precosDe(ficha) {
    const agora = this.olheiro()?.agoraServidor() ?? Date.now();
    const de = (m) => { const x = this.preco(comIvs(ficha), m, agora); return { justo: x.justo, n: x.n, confianca: x.confianca }; };
    return { gold: ficha.shiny ? { justo: null, n: 0, confianca: 'nenhuma' } : de('gold'), orb: de('orb') };
  }
  // Transforma uma oferta crua no formato das tabelas e deixa ela comprável pelo botão
  paraTabela(l) {
    const c = this.olheiro();
    const est = this.preco(comIvs(l.ficha), l.moeda, c?.agoraServidor() ?? Date.now());
    const a = { id: l.id, tipo: 'pokemon', nome: l.ficha.nome ?? nomeDe(l.ficha.speciesId), ficha: l.ficha, pokemonId: l.pokemonId, preco: l.preco, moeda: l.moeda, qtd: 1, vendedor: l.vendedor, compravelEm: l.compravelEm,
      est: { ...est, exemplos: undefined }, analise: N.analisar({ oferta: l, est, regras: c?.regras, cfg: this.cfg }), ivs: avaliarIvs(l.ficha), estado: 'pesquisa', vistoEm: Date.now() };
    (this.avulsas ??= new Map()).set(l.id, a);
    return a;
  }

  limpar() {
    const agora = Date.now();
    for (const [k, em] of this.vistas) if (agora - em > 12 * 3600e3) this.vistas.delete(k);
    for (const [id, a] of this.avulsas ?? []) if (agora - a.vistoEm > 30 * 60e3) this.avulsas.delete(id);
    for (const [id, a] of this.achados) {
      if (['perdeu', 'sem confirmação', 'comprado'].includes(a.estado)) { a.fimEm ??= agora; if (agora - a.fimEm > 120e3) this.achados.delete(id); } // mostra o resultado por dois minutos
      else if (agora - a.vistoEm > 45 * 60e3) this.achados.delete(id);
    }
    if (this.estAnuncio?.size > 500) this.estAnuncio.clear();
  }

  resumo() {
    const vendidas = this.dados.posicoes.filter((p) => p.estado === 'vendido');
    const soma = (m, desde) => vendidas.filter((p) => (p.moedaVenda ?? p.moeda) === m && p.vendidoEm >= desde).reduce((s, p) => s + (p.lucro ?? 0), 0);
    const dia = Date.now() - N.DIA_MS;
    return {
      situacao: this.situacao, vendasGuardadas: this.vendas.total(), especies: this.vendas.porEspecie.size, naFila: this.aguardando.size, cambio: this.cambio(),
      achados: [...this.achados.values()].sort((a, b) => Number(b.analise.ok) - Number(a.analise.ok) || (b.analise.margem ?? 0) - (a.analise.margem ?? 0)).slice(0, 80),
      posicoes: [...this.dados.posicoes].reverse().slice(0, 100),
      anuncios: [...this.anuncios].map(([conta, a]) => ({ conta, em: a.em, linhas: a.linhas.map((l) => this.verAnuncio(conta, l)) })),
      gastos: { gold: this.gastoHoje('gold'), orb: this.gastoHoje('orb') },
      lucro: { hoje: { gold: soma('gold', dia), orb: soma('orb', dia) }, total: { gold: soma('gold', 0), orb: soma('orb', 0) }, vendidas: vendidas.length },
      avisos: [...(this.dados.avisos ?? this.registro.filter((r) => r.tipo !== 'info'))].reverse().slice(0, 40),
      disputas: this.disputas(), olhadas: (this.olhadas ?? []).filter((t) => Date.now() - t < 60e3).length,
      pausas: Object.fromEntries(this.pausas), registro: this.registro.slice(-60).reverse(),
    };
  }
  verAnuncio(conta, l) {
    const c = this.contas().find((x) => x.id === conta);
    const guardada = (this.estAnuncio ??= new Map()).get(l.id);
    const vale = guardada && guardada.moeda === l.moeda && Date.now() - guardada.em < 300e3;
    const est = !l.ficha || !c ? null : vale ? guardada.est : this.vendas.daEspecie(l.ficha.speciesId).length ? this.preco(comIvs(l.ficha), l.moeda, c.agoraServidor()) : null;
    if (!vale) this.estAnuncio.set(l.id, { em: Date.now(), moeda: l.moeda, est });
    const nome = l.ficha?.nome ?? c?.catalogo.get(Number(l.itemId)) ?? `#${l.id}`;
    return { id: l.id, tipo: l.tipo, nome, ficha: l.ficha ?? null, pokemonId: l.pokemonId, qtd: l.qtd, preco: l.preco, moeda: l.moeda, expiraEm: l.expiraEm, est: est ? { justo: est.justo, n: est.n, confianca: est.confianca } : null,
      doPrograma: this.dados.posicoes.some((p) => p.anuncioId === l.id), noTime: this.protegidos(conta).has(l.pokemonId) };
  }
}

function fmt(v, moeda) {
  if (moeda === 'orb') return `${Math.round(v).toLocaleString('pt-BR')} gemas`;
  if (v >= 1e9) return `${(v / 1e9).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} bi`;
  if (v >= 1e6) return `${(v / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mi`;
  return `${Math.round(v).toLocaleString('pt-BR')} coins`;
}

module.exports = { Mercado, PADRAO, fmt };
