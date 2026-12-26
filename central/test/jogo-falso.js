// Um jogo de mentira, com o mesmo formato de mensagens do pokeidle.io, para testar sem tocar no jogo de verdade.
const http = require('http');
const D = require('./partidas-reais.json');
const { liquido } = require('../src/nucleo-mercado');
const K = ['hp', 'atk', 'def', 'spAtk', 'spDef', 'speed'];
const NOMES = { 26: 'Raichu', 3: 'Venusaur', 124: 'Jynx', 411: 'Bastiodon', 423: 'Gastrodon', 248: 'Tyranitar' };
const ivs = (a) => Object.fromEntries(K.map((k, i) => [k, a[i]]));
let seqId = 1000;
const ficha = (o = {}) => ({ id: o.id ?? ++seqId, speciesId: 26, nome: NOMES[o.speciesId ?? 26] ?? `#${o.speciesId}`, level: 100, quality: 1.75, potencia: 1, shiny: false, nota: 3.6, ivs: ivs([28, 10, 25, 30, 26, 12]), refino: ivs([0, 0, 0, 0, 0, 0]), refinoTotal: 0, tmElemental: null, tmAoe: false, ...o });
const daEntrada = (e, id) => ficha({ id, speciesId: e.especie, level: e.nivel, quality: e.qualidade, potencia: e.potencia, shiny: e.shiny, ivs: ivs(e.ivs), refino: ivs(e.refino), tmElemental: e.zmove, tmAoe: e.aoe, zmoveInicial: e.zInicial, nota: 4 });

// Jogadores que nunca foram enfrentados. O de "semTime" só aparece no tracker.
const JOGADORES = { novato: { nick: 'NovaTo', time: D.opp[5].time, vezes: 2 }, escondido: { nick: 'Escondido', time: D.opp[6].time, semTime: true } };
const TRACKER = {
  partidas: (nick) => ({ nick, temporada: 3, mais: false, partidas: /^(novato|escondido)$/i.test(nick) ? Array.from({ length: 10 }, (_, i) => ({ em: 1798305639589 - i * 6e5, venci: i % 5 !== 0, pontosAntes: 5120 - i * 8, oponente: { nick: 'x' } })) : [] }),
  partida: (nick) => ({ nick, eu: { nick, pks: [{ id: 9, nome: 'Blastoise', nivel: 572, shiny: false, hp: 22464 }, { id: 91, nome: 'Cloyster', nivel: 354, shiny: true, hp: 20034 }, { id: 248, nome: 'Tyranitar', nivel: 639, shiny: true, hp: 38988 }, { id: 6, nome: 'Charizard', nivel: 507, shiny: false, hp: 24786 }] }, ele: { pks: [] }, tabelaGolpes: [{ nome: 'Z-Move Hydro Vortex', tipo: 'water' }], golpes: [[1, 0, 2, 0, 0, 900]] }),
};

class Mundo {
  constructor({ precoBarato = 12e6, recusarAnuncio = null, seguraMs = 0, nomesSoNoArquivo = false, gemas = 0, nomeItem = 'Boss Token' } = {}) {
    Object.assign(this, { recusarAnuncio, seguraMs, nomesSoNoArquivo, nomeItem });
    const agora = Date.now();
    this.vendasGerais = [];
    for (let i = 0; i < 60; i++) this.vendasGerais.push({ id: 5000 + i, tipo: 'pokemon', moeda: 'gold', bruto: 27e6 + (i % 7) * 1e6, vendedor: 'a', comprador: 'b', em: agora - i * 1200e3, pokemonId: 9e6 + i, descricao: 'Raichu', ficha: ficha({ nota: 3.5 + (i % 5) * 0.05 }) });
    for (let i = 0; gemas && i < 60; i++) this.vendasGerais.push({ ...this.vendasGerais[i], id: 6000 + i, moeda: 'orb', bruto: gemas + (i % 3), pokemonId: 95e5 + i });
    this.vendasItens = [];
    for (let i = 0; i < 40; i++) this.vendasItens.push({ id: 7000 + i, tipo: 'item', moeda: i % 2 ? 'gold' : 'orb', bruto: (i % 2 ? 48e6 : 6) * (1 + (i % 3)), em: agora - i * 600e3, descricao: `${1 + (i % 3)}× ${nomeItem}` });
    const of = (o) => ({ id: ++seqId, vendedor: 'Fulano', vendedorId: 1, tipo: 'pokemon', itemId: null, qtd: 1, moeda: 'gold', estado: 'aberto', criadoEm: agora, compravelEm: agora + this.seguraMs, editavelEm: agora + 18e5, expiraEm: agora + 48 * 3600e3, dias: 2, favoritos: 0, ...o, pokemonId: o.ficha?.id ?? null });
    this.barato = of({ preco: precoBarato, ficha: ficha() });
    this.normal = of({ preco: 30e6, ficha: ficha() });
    this.raro = of({ preco: 5e6, ficha: ficha({ shiny: true }) }); // sem vendas parecidas: não pode comprar sozinho
    this.ofertas = [this.normal, this.barato, this.raro];
    this.itemBarato = of({ tipo: 'item', itemId: 70000, preco: 30e6, ficha: null, qtd: 2 });
    this.contas = [];
    this.pedidos = [];
  }
  entrar(mandar) {
    const n = this.contas.length + 1;
    const me = D.me.map((e, i) => daEntrada(e, n * 100 + i));
    const tyr = daEntrada(D.tyranitar, n * 100 + 9);
    const c = { fila: { na: false }, livreEm: 0, auto: false, novas: [], n, nick: `jogador${n}`, gold: n === 1 ? 900e6 : 300e6, orbs: 500, pokemons: me, items: { 70000: 0 }, vendas: [], mandar,
      casas: Object.fromEntries([...me.map((p, i) => [p.id, D.me[i].casa]), [tyr.id, 23]]), time: [...me.map((p) => p.id), tyr.id],
      meus: [{ id: ++seqId, vendedor: `jogador${n}`, tipo: 'pokemon', itemId: null, pokemonId: tyr.id, qtd: 1, ficha: tyr, preco: 175, moeda: 'orb', estado: 'aberto', criadoEm: Date.now(), compravelEm: 0, editavelEm: 0, expiraEm: Date.now() + 48 * 3600e3, dias: 2, favoritos: 0 }] };
    this.contas.push(c);
    mandar({ t: 'welcome', estado: { cheio: true, id: n, nick: c.nick, level: 1000, xp: 1, gold: c.gold, orbs: c.orbs, servidorAgora: Date.now(), items: c.items, pokemons: c.pokemons },
      mercado: { catalogo: this.nomesSoNoArquivo ? [{ id: 90000, nome: 'Casa Azul', categoria: 'casa' }] : [{ id: 70000, nome: this.nomeItem, categoria: 'ticket' }], taxaDiaria: 100000, reanuncioMin: 0.0005, esperaEditarItemMin: 30, maxAnunciosPokemon: 10, taxaGoldPct: 15, faixasOrb: [{ ate: 500, pct: 13 }, { ate: 5000, pct: 10 }, { ate: null, pct: 7.5 }], diasMax: 30, precoMinOrb: 2, precoMinGold: 2 } });
    return c;
  }
  saldo(c, extra = {}) { c.mandar({ t: 'estado', estado: { gold: c.gold, orbs: c.orbs, servidorAgora: Date.now(), items: c.items, ...extra } }); }
  pedido(c, m) {
    this.pedidos.push({ conta: c.n, ...m, _em: Date.now() });
    const seq = m.seq;
    const r = (o) => c.mandar(o);
    const ev = (...e) => r({ t: 'batalha', ev: e });
    switch (m.t) {
      case 'market.listar': return r({ t: 'market', aba: 'vitrine', total: 3, pagina: m.pagina, porPagina: 24, linhas: m.pagina ? [] : this.ofertas.filter((o) => o.estado === 'aberto' && (!m.moeda || o.moeda === m.moeda) && (!m.especieId || o.ficha.speciesId === m.especieId)) });
      case 'market.historicoGlobal': { const l = (m.tipo === 'item' ? this.vendasItens : this.vendasGerais).slice(m.pagina * 30, m.pagina * 30 + 30); return r({ t: 'market', aba: 'historicoGlobal', seq, linhas: l, temMais: l.length === 30 }); }
      case 'market.historico': return r({ t: 'market', aba: 'historico', seq, linhas: c.vendas, temMais: false });
      case 'market.itens': return r({ t: 'market', aba: 'itens', medias: { 70000: 1 }, resumo: { 70000: { anuncios: 1, unidades: 2, minGold: this.itemBarato.estado === 'aberto' ? this.itemBarato.preco : 48e6, minOrb: 6 } } });
      case 'market.item': return r({ t: 'market', aba: 'item', itemId: m.itemId, moeda: m.moeda, linhas: m.moeda === 'gold' && this.itemBarato.estado === 'aberto' ? [this.itemBarato] : [] });
      case 'market.meus': return r({ t: 'market', aba: 'meus', linhas: c.meus });
      case 'market.comprar': {
        const o = [...this.ofertas, this.itemBarato].find((x) => x.id === m.id);
        if (!o || o.estado !== 'aberto' || o.preco !== m.preco || Date.now() < o.compravelEm) return this.calado ? undefined : r({ t: 'erro', chave: 'market.indisponivel', msg: 'oferta indisponível' });
        this.atrasos = [...(this.atrasos ?? []), Date.now() - o.compravelEm];
        if (this.janelaMs && Date.now() - o.compravelEm > this.janelaMs) { ev({ k: 'mktSorteio', fase: 'entrou', id: o.id }); return setTimeout(() => ev({ k: 'mktSorteio', fase: 'lista', id: o.id, total: 7 }, { k: 'mktSorteio', fase: 'fim', id: o.id, ok: false }), 20); }
        o.estado = 'vendido';
        if (o.moeda === 'gold') c.gold -= o.preco * m.qtd; else c.orbs -= o.preco * m.qtd;
        ev({ k: 'mktSorteio', fase: 'entrou', id: o.id });
        return setTimeout(() => {
          ev({ k: 'mktSorteio', fase: 'fim', id: o.id, ok: true, qtd: m.qtd }, { k: 'marketComprado', id: o.id, total: o.preco * m.qtd, moeda: o.moeda });
          if (o.tipo === 'item') { c.items = { ...c.items, [o.itemId]: (c.items[o.itemId] ?? 0) + m.qtd }; this.saldo(c); } else { c.pokemons = [...c.pokemons, o.ficha]; this.saldo(c, { pokemons: [o.ficha] }); }
        }, 30);
      }
      case 'market.criar': {
        if (this.recusarAnuncio) return r({ t: 'erro', chave: this.recusarAnuncio, msg: this.recusarAnuncio });
        const p = c.pokemons.find((x) => x.id === m.pokemonId);
        if (m.tipo === 'pokemon' && !p) return r({ t: 'erro', chave: 'market.naoTem', msg: 'não tem' });
        if (p) c.pokemons = c.pokemons.filter((x) => x !== p); else c.items = { ...c.items, [m.itemId]: c.items[m.itemId] - m.qtd };
        const l = { id: ++seqId, vendedor: c.nick, tipo: m.tipo, itemId: m.itemId, pokemonId: p?.id ?? null, ficha: p ?? null, qtd: m.qtd, preco: m.preco, moeda: m.moeda, estado: 'aberto', criadoEm: Date.now(), compravelEm: Date.now(), editavelEm: 0, expiraEm: p ? Date.now() + m.dias * 864e5 : null, dias: m.dias };
        c.meus = [...c.meus, l];
        ev({ k: 'marketCriado' });
        return this.saldo(c, p ? { pokemonsFora: [p.id] } : {});
      }
      case 'market.editar': { const l = c.meus.find((x) => x.id === m.id); if (l) { l.preco = m.preco; l.editavelEm = Date.now() + 18e5; } return r({ t: 'market', aba: 'meus', linhas: c.meus }); }
      case 'market.cancelar': { const l = c.meus.find((x) => x.id === m.id); if (!l) return r({ t: 'erro', chave: 'market.sumiu' }); c.meus = c.meus.filter((x) => x !== l); ev({ k: 'marketCancelado' }); if (l.ficha) { c.pokemons = [...c.pokemons, l.ficha]; this.saldo(c, { pokemons: [l.ficha] }); } return undefined; }
      case 'pvp.info': return r({ t: 'pvp', rank: { tierId: 'diamante', divisaoNum: 'III', pontos: 4308 }, posicao: 2979, time: c.time, casas: c.casas, historico: [...c.novas.map(({ ele, ...x }) => x), ...D.opp.slice(0, 12).map((o, i) => ({ id: 300 + i, oponente: o.nick, oponentePontos: 4300 + i, venci: !!o.win, delta: 10, criadoEm: new Date(Date.now() - (i + 1) * 6e5).toISOString() }))].slice(0, 12), fila: { ...c.fila, cooldownMs: Math.max(0, c.livreEm - Date.now()) }, regras: { nivelMin: 150 } });
      case 'pvp.partida.ficha': { const o = c.novas.find((x) => x.id === m.id)?.ele ?? D.opp[m.id - 300]; return r({ t: 'pvp', ficha: { id: m.id, equipeAtual: o.time.map((e, i) => daEntrada(e, 1e6 + m.id * 10 + i)), eu: { pks: Array.from({ length: o.n }, () => ({})) } } }); }
      case 'ranking.perfil': {
        const nick = String(m.nick); const o = JOGADORES[nick.toLowerCase()] ?? D.opp.find((x) => x.nick.toLowerCase() === nick.toLowerCase());
        if (!o) return r({ t: 'erro', chave: 'ranking.semPerfil', msg: 'Jogador não encontrado' });
        return r({ t: 'perfil', perfil: { nick: o.nick, level: 3100, pokemon: 200, pvpTime: o.semTime ? [] : o.time.map((e, i) => { const f = daEntrada(e, 7e6 + i); return { ...f, level: f.level * (o.vezes ?? 1) }; }) } });
      }
      case 'pvp.time.salvar': if (!c.fila.na) { c.casas = { ...m.casas }; if (m.pokemonIds.every((id) => c.time.includes(id) || c.pokemons.some((p) => p.id === id))) c.time = [...m.pokemonIds]; } return r({ t: 'pvp', time: c.time, casas: c.casas, fila: c.fila }); // na fila o jogo não muda o time
      case 'pvp.fila.sair':
        if (this.filaPresa) return r({ t: 'pvp', fila: c.fila });
        c.fila = { na: false };
        r({ t: 'pvp', fila: c.fila, ...(c.auto ? { filaAutoDesligada: true } : {}) });
        if (c.auto) { c.auto = false; this.saldo(c, { automation: { pvpAutoFila: false, autoBall: true }, pvpAutoFila: false }); }
        return undefined;
      case 'pvp.fila.entrar':
        if (c.livreEm > Date.now()) return r({ t: 'pvp', filaRecusa: { restaMs: c.livreEm - Date.now(), msg: 'Aguarde entre partidas' } });
        c.fila = { na: true, desde: Date.now() };
        return r({ t: 'pvp', fila: c.fila });
      case 'central.autofila': case 'auto.set': c.auto = true; return this.saldo(c, { automation: { pvpAutoFila: true, autoBall: true }, pvpAutoFila: true });
      default: return undefined;
    }
  }
  ligarFila(c, auto = false) { c.fila = { na: true, desde: Date.now() }; c.auto = auto; this.saldo(c, { automation: { pvpAutoFila: auto, autoBall: true }, pvpAutoFila: auto }); c.mandar({ t: 'pvp', fila: c.fila }); }
  // Uma partida acontece: o jogo manda a gravação com a casa de cada um
  partida(c, i, { venci = true, casas = null, esperaMs = 0, na = false } = {}) {
    const o = D.opp[i]; const id = 9000 + ++seqId;
    const ele = casas ?? o.time.map((_, k) => [2, 9, 10, 17, 23][k]);
    c.novas.unshift({ id, oponente: o.nick, oponentePontos: 4400, venci, delta: venci ? 9 : -6, criadoEm: new Date().toISOString(), ele: o });
    c.fila = { na }; c.livreEm = Date.now() + esperaMs;
    const nome = (e) => ficha({ speciesId: e.especie }).nome;
    c.mandar({ t: 'pvp', fila: { ...c.fila, cooldownMs: esperaMs }, partida: { id, venci, delta: 9, meuLado: 2, oponente: { nick: o.nick, pontos: 4400 }, replay: { tabuleiro: true, golpes: 'x'.repeat(5000),
      atores: [{ g: 0, tr: true, n: o.nick }, { g: 1, tr: true, n: c.nick }, ...o.time.map((e, k) => ({ g: 0, s: k, n: nome(e), dono: o.nick, nv: e.nivel, cs: ele[k] })), ...c.pokemons.slice(0, 4).map((p, k) => ({ g: 1, s: k, n: p.nome, dono: c.nick, nv: p.level, cs: c.casas[p.id] }))] } } });
    return id;
  }
  vender(c, id) { // alguém comprou o seu anúncio
    const l = c.meus.find((x) => x.id === id);
    c.meus = c.meus.filter((x) => x !== l);
    const valor = liquido(l.preco * l.qtd, l.moeda);
    if (l.moeda === 'orb') c.orbs += valor; else c.gold += valor;
    c.vendas.unshift({ id: ++seqId, tipo: l.tipo, moeda: l.moeda, bruto: l.preco * l.qtd, valor, em: Date.now(), pokemonId: l.pokemonId, descricao: '' });
    c.mandar({ t: 'batalha', ev: [{ k: 'marketVendido' }] });
    this.saldo(c);
  }
}

// A página do jogo de mentira: abre a conexão e mostra só o que chega até ela
const PAGINA = `<!doctype html><meta charset=utf-8><title>jogo de mentira</title><body style="font:16px sans-serif;background:#263;color:#fff"><h1>Jogo de mentira</h1><p id=n></p><button class=caido onclick="window.capturas=(window.capturas||0)+1">caído</button><script type=module>
import { criarMescladorDeEstado } from '/shared/estado-delta.mjs';
window.vistos = [];
const s = new WebSocket('ws://' + location.host + '/ws?pokeidle');
const junta = criarMescladorDeEstado();
s.onmessage = (e) => { const m = JSON.parse(e.data); window.vistos.push(m.t + (m.aba ? ':' + m.aba : '')); if (m.t === 'perfil') window.perfilAberto = m.perfil.nick; if (m.t === 'pvp' && m.fila) window.filaNaTela = m.fila.na; if (m.estado) { const x = junta(m.estado); document.getElementById('n').textContent = x.nick + ' tem ' + x.gold + ' coins'; } };
window.jogo = s;
</script>`;
const DELTA = `export function criarMescladorDeEstado(){let campos={};let pokemons=new Map();return (e)=>{const {pokemons:p,pokemonsFora,...r}=e;if(e.cheio){campos={};pokemons=new Map();}Object.assign(campos,r);for(const x of p??[])pokemons.set(x.id,{...pokemons.get(x.id),...x});for(const id of pokemonsFora??[])pokemons.delete(id);return {...campos,pokemons:[...pokemons.values()]};};}`;
function servir(mundo, porta = 0) {
  const { WebSocketServer } = require('ws');
  const srv = http.createServer((q, r) => {
    const t = /^\/tracker\/api\/(partidas|partida)\?(.*)/.exec(q.url);
    if (t) { const nick = new URLSearchParams(t[2]).get('nick'); r.setHeader('content-type', 'application/json'); r.end(JSON.stringify(TRACKER[t[1]](nick))); return; }
    if (q.url === '/assets/items.json') { r.setHeader('content-type', 'application/json'); r.end(JSON.stringify({ items: [{ id: 70000, name: 'Boss Token', category: 'ticket' }] })); } else if (q.url === '/shared/auto-set.mjs') { r.setHeader('content-type', 'text/javascript'); r.end("export function pacoteAutoSet(a, patch = {}) { const o = {}; for (const k of ['autoBall', 'hpLimiar', 'pvpAutoFila']) if (Object.hasOwn(a ?? {}, k)) o[k] = a[k]; return { t: 'auto.set', ...o, ...patch }; }"); } else if (q.url.startsWith('/shared/')) { r.setHeader('content-type', 'text/javascript'); r.end(DELTA); } else { r.setHeader('content-type', 'text/html'); r.end(PAGINA); }
  });
  const w = new WebSocketServer({ server: srv, path: '/ws' });
  w.on('connection', (s) => { const c = mundo.entrar((m) => { if (s.readyState === 1) s.send(JSON.stringify(m)); }); s.on('message', (d) => mundo.pedido(c, JSON.parse(String(d)))); });
  return new Promise((ok) => srv.listen(porta, '127.0.0.1', () => ok({ porta: srv.address().port, fechar: () => { w.close(); srv.close(); } })));
}
module.exports = { TRACKER, JOGADORES, Mundo, servir, ficha, daEntrada, ivs };
