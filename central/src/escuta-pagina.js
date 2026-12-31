// O que o MRdeck lê da página do jogo. Ele ESCUTA a conexão que o próprio jogo abre, e o que chega vai para o motor: seus Pokémons, sua
// Equipe, o seu time de PvP e as páginas do RMT que você abrir. Nunca token, cookie nem chat.
// E ele CONSULTA, quando você pede na tela, quatro listas que o jogo mostra a qualquer jogador (registro de P5, registro de Shiny, Pokemon
// Forte do Ranking e a vitrine do RMT) e o tracker público do PvP. É o que os Termos permitem (seção 5, 28/12/2026): só consultar.
// Nenhuma função daqui joga: trocar a Equipe, evoluir, capturar, comprar, anunciar, PvP e Torre não têm caminho.
function paginaEscuta(opts) {
  'use strict';
  if (window.top !== window || window.__mrEscuta) return;
  const ESTADO_MS = opts.estadoMs ?? 1500;
  const conta = (o) => { try { window.chrome.webview.postMessage(JSON.stringify({ module: 'central', data: o })); } catch { /* sem canal com o app */ } };

  let ws = null;
  let mescla = null; // o mesclador do próprio jogo
  let estado = null;
  let pendente = [];
  let avisoEstado = null;
  let sujo = false;
  let regras = null;

  const Nativo = window.WebSocket;
  if (typeof Nativo !== 'function') return;
  window.WebSocket = new Proxy(Nativo, {
    construct(alvo, args, novo) {
      const s = Reflect.construct(alvo, args, novo);
      try { if (new URL(String(args[0]), location.href).host === location.host) escutar(s); } catch { /* endereço inválido: não é a conexão do jogo */ }
      return s;
    },
  });

  function escutar(s) {
    ws = s; estado = null; pendente = []; mescla = null;
    s.addEventListener('message', (e) => { if (s !== ws) return; if (daConsulta(e.data)) { e.stopImmediatePropagation(); return; } chegou(e.data); }); // a resposta da consulta é nossa: não mexe na tela do jogo
    s.addEventListener('close', () => { if (s === ws) { desistir('a conta saiu do jogo'); conta({ t: 'central.conexao', aberta: false }); } });
    const usar = (m) => { if (s !== ws) return; mescla = m; for (const x of pendente.splice(0)) aplicar(x); };
    import(new URL('/shared/estado-delta.mjs', location.href).href).then((m) => usar(typeof m.criarMescladorDeEstado === 'function' ? m.criarMescladorDeEstado() : simples()), () => usar(simples()));
  }

  // Reserva para o caso de o arquivo do jogo mudar de lugar: junta campo a campo (a lista de pokémons só vale quando vem inteira)
  function simples() {
    let tudo = {};
    return (e) => {
      const { pokemons, ...resto } = e;
      tudo = { ...tudo, ...resto };
      if (Array.isArray(pokemons)) {
        const m = new Map((tudo.pokemons ?? []).map((p) => [p.id, p]));
        for (const p of pokemons) m.set(p.id, { ...m.get(p.id), ...p });
        for (const id of e.pokemonsFora ?? []) m.delete(id);
        tudo.pokemons = [...m.values()];
      }
      return tudo;
    };
  }
  function aplicar(e) {
    if (!e || typeof e !== 'object') return;
    if (!mescla) { pendente.push(e); return; }
    try { estado = mescla(e) ?? estado; } catch { return; }
    sujo = true;
    if (!avisoEstado) avisoEstado = setTimeout(contarEstado, 60);
  }

  const FICHA = ['id', 'speciesId', 'nome', 'level', 'quality', 'potencia', 'shiny', 'slot', 'poder', 'nota', 'ivs', 'refino', 'refinoTotal', 'tmElemental', 'tmFisico', 'tmAoe', 'zmoveInicial', 'heldItemId', 'starter', 'pasta'];
  // Desmoralizado (veio do Leilão dos Banidos): bate 10% menos para sempre
  const marcado = (p) => Object.entries(p ?? {}).some(([k, v]) => /desmoral|demoral/i.test(k) && v);
  const enxuta = (p, colecao) => { const o = {}; for (const k of FICHA) if (p[k] !== undefined && p[k] !== null) o[k] = p[k]; if (marcado(p)) o.desmoralizado = true; if (colecao?.has(Number(p.id))) o.colecao = true; return o; };
  // Caçando numa hunt comum: fora de boss, Torre, Arena Mística, Safari e de dentro da casa
  const cacando = (x) => !!x.huntSlug && !x.torre && !x.boss?.arena && !x.mistico && !x.safari?.dentro && !(x.casa?.dentro ?? null) && !x.noCentro;
  function contarEstado() {
    avisoEstado = null;
    if (!sujo || !estado) return;
    sujo = false;
    const x = estado;
    const colecao = new Set((x.automation?.pokemonTravado ?? []).map(Number));
    const casas = (x.casa?.lista ?? []).slice(0, 60).map((k) => ({ id: k.id, rar: k.rar, postos: (k.postos ?? []).map((p) => p ?? null), emUso: k.emUso !== false, anunciada: !!k.anunciada }));
    conta({ t: 'central.estado', estado: { casas, id: x.id, nick: x.nick, level: x.level, gold: x.gold, orbs: x.orbs, huntSlug: x.huntSlug, activeId: x.activeId, items: x.items, cacando: cacando(x), vip: x.loja ? !!x.loja.vip : null,
      pokemons: (x.pokemons ?? []).map((p) => enxuta(p, colecao)) } });
    avisoEstado = setTimeout(contarEstado, ESTADO_MS);
  }

  function chegou(d) {
    if (typeof d !== 'string') return;
    const t = /^\{"t":"([^"]*)"/.exec(d)?.[1] ?? null;
    if (t === 'batalha') {
      if (!/"k":"(marketComprado|evolucao")/.test(d)) return;
      let m; try { m = JSON.parse(d); } catch { return; }
      const ev = (m.ev ?? []).filter((x) => x?.k === 'marketComprado' || x?.k === 'evolucao');
      if (ev.length) conta({ t: 'batalha', ev });
      return;
    }
    if (t && !['welcome', 'estado', 'market', 'pvp', 'colecao'].includes(t)) return;
    let m; try { m = JSON.parse(d); } catch { return; }
    if (m.t === 'welcome') {
      conta({ t: 'central.conexao', aberta: true });
      regras = m.mercado ?? null;
      conta({ t: 'central.regras', mercado: regras });
      nomesDosItens();
      aplicar(m.estado);
    } else if (m.t === 'estado') aplicar(m.estado);
    else if (m.t === 'pvp') { if (Array.isArray(m.time)) conta({ t: 'pvp', time: m.time, casas: m.casas }); } // só o seu time
    else if (m.t === 'market') conta(m);
    else if (m.t === 'colecao' && Number(m.id) && 'naColecao' in m && estado) guardou(Number(m.id), !!m.naColecao);
  }
  // o jogo confirma a ida para a Coleção numa mensagem à parte, sem mandar a lista de novo
  function guardou(id, dentro) {
    if (!estado.automation) return;
    const l = (estado.automation.pokemonTravado ??= []); const i = l.findIndex((x) => Number(x) === id); // na mesma lista, como o jogo faz
    if (dentro && i < 0) l.push(id); else if (!dentro && i >= 0) l.splice(i, 1);
    sujo = true;
    if (!avisoEstado) avisoEstado = setTimeout(contarEstado, 60);
  }
  // o welcome traz só parte dos itens; os outros nomes estão no arquivo que o próprio jogo usa
  function nomesDosItens() {
    fetch('/assets/items.json').then((r) => (r.ok ? r.json() : null)).then((j) => {
      const lista = Array.isArray(j) ? j : Array.isArray(j?.items) ? j.items : [];
      if (!lista.length || !regras) return;
      const m = new Map();
      for (const x of [...lista, ...(Array.isArray(regras.catalogo) ? regras.catalogo : [])]) { const nome = x?.nome ?? x?.name; if (x?.id && typeof nome === 'string') m.set(Number(x.id), { id: Number(x.id), nome }); }
      regras = { ...regras, catalogo: [...m.values()] };
      conta({ t: 'central.regras', mercado: regras });
    }).catch(() => { /* fica com os nomes do welcome */ });
  }

  // ---- Perguntas que a própria página responde, sem passar pela conexão do jogo ----
  // (desenhos dos Pokémons e contas de hunt, do módulo /hunt, nesta mesma página)
  // ---- Consultas: as listas que o jogo mostra a qualquer jogador ----
  // Uma por vez, e só com a janela daquela lista fechada nesta conta, para nunca trocar o que você está olhando.
  const TIPOS = ['NORMAL', 'FIRE', 'WATER', 'GRASS', 'ELECTRIC', 'ICE', 'FIGHTING', 'POISON', 'GROUND', 'FLYING', 'PSYCHIC', 'BUG', 'ROCK', 'GHOST', 'DRAGON', 'DARK', 'STEEL', 'FAIRY'];
  const FAIXAS = ['nivel', 'potencia', 'qualidade', 'nota', 'bst', 'preco'].flatMap((k) => [`${k}Min`, `${k}Max`]);
  const PRAZO_CONSULTA = opts.consultaMs ?? 10000;
  const umDe = (v, l, padrao) => (l.includes(v) ? v : padrao);
  const filtros = (v) => ({ busca: String(v.busca ?? '').slice(0, 32), tipos: (Array.isArray(v.tipos) ? v.tipos : []).filter((x) => TIPOS.includes(x)).slice(0, 2),
    ordem: umDe(v.ordem, ['recentes', 'baratos', 'caros'], 'recentes'), criterios: (Array.isArray(v.criterios) ? v.criterios : []).filter((x) => ['nota', 'nivel', 'iv', 'qualidade', 'potencia'].includes(x)).slice(0, 2), pagina: Math.min(200, Math.max(0, Math.floor(Number(v.pagina) || 0))) });
  const registro = (t) => (v) => { const f = filtros(v); return { t, busca: f.busca, tipos: f.tipos, soAVenda: !!v.soAVenda, ordem: f.ordem, criterios: f.criterios, pagina: f.pagina }; };
  const CONSULTAS = {
    p5: { janela: 'p5s', volta: 'p5.lista', monta: registro('p5.listar') },
    shiny: { janela: 'shinys', volta: 'shiny.lista', monta: registro('shiny.listar') },
    forte: { janela: 'ranking', volta: 'ranking', monta: () => ({ t: 'ranking.pedir', aba: 'poder' }), serve: (m) => m.aba === 'poder' },
    rmt: { janela: 'community', volta: 'market', serve: (m) => m.aba === 'vitrine', monta: (v) => { const f = filtros(v); return { t: 'market.listar', tipo: 'pokemon', moeda: umDe(v.moeda, ['gold', 'orb'], ''), busca: f.busca, ordem: f.ordem, criterios: f.criterios, elementos: f.tipos, tiposUnidos: false, categoria: '',
      soShiny: !!v.soShiny, soP5: !!v.soP5, soMega: false, soLendario: false, soTmElemental: false, soTmAoe: false, semOutland: false, ...Object.fromEntries(FAIXAS.map((k) => [k, ''])), ...(Number(v.precoMin) > 0 ? { precoMin: String(Math.floor(Number(v.precoMin))) } : {}), ...(Number(v.precoMax) > 0 ? { precoMax: String(Math.floor(Number(v.precoMax))) } : {}), pagina: f.pagina, especieId: 0 }; } },
    // Tabela de preços: as vendas dos últimos 30 dias, por espécie ou pelo número de um Pokémon
    vendas: { janela: 'community', volta: 'market', serve: (m, q) => m.aba === 'historicoGlobal' && Number(m.seq) === q.seq, monta: (v) => { const f = filtros(v); const pid = Math.floor(Number(v.pid) || 0); const moeda = umDe(v.moeda, ['gold', 'orb'], ''); const busca = pid > 0 ? `#${pid}` : f.busca; const ordem = umDe(v.ordem, ['caros', 'baratos', 'nota', 'iv', 'qualidade', 'potencia', 'nivel'], '');
      return { t: 'market.historicoGlobal', pagina: f.pagina, seq: 1e8 + Math.floor(Math.random() * 1e8), tipo: 'pokemon', ...(moeda ? { moeda } : {}), ...(busca ? { busca } : {}), ...(v.soShiny ? { soShiny: 1 } : {}), ...(v.soP5 ? { soP5: 1 } : {}), ...(ordem ? { ordem } : {}) }; },
      linha: (l) => (l?.ficha ? { id: l.id, em: l.em, bruto: l.bruto, moeda: l.moeda, pokemonId: l.pokemonId ?? null, ficha: { ...enxuta(l.ficha), id: l.pokemonId ?? l.ficha.id, slot: undefined, pasta: undefined, ...(l.ficha.leilao ? { leilao: true } : {}) } } : null) },
  };
  let pedido = null; // a consulta que espera resposta
  const janelaAberta = (nome) => { const x = document.querySelector('#modal .modal-caixa'); return !!x && x.dataset.modal === nome && x.offsetParent !== null; };
  function desistir(motivo) { const p = pedido; if (!p) return; pedido = null; clearTimeout(p.relogio); p.falha(new Error(motivo)); }
  function consultar({ lista, ...v }) {
    const c = Object.hasOwn(CONSULTAS, lista ?? '') ? CONSULTAS[lista] : null;
    if (!c) throw new Error('consulta desconhecida');
    if (!ws || ws.readyState !== 1 || !estado) throw new Error('a conta não está conectada');
    if (pedido) throw new Error('ocupada');
    if (janelaAberta(c.janela)) throw new Error('janela-aberta');
    const q = c.monta(v);
    return new Promise((ok, falha) => {
      pedido = { c, q, ok, falha, relogio: setTimeout(() => desistir('sem-resposta'), PRAZO_CONSULTA) };
      ws.send(JSON.stringify(q));
    });
  }
  // Só o que aparece na lista do jogo: a ficha, o dono e o anúncio
  const daLista = (x) => { const f = x.ficha ? { ...x.ficha, id: x.pokemonId ?? x.ficha.id } : x; const an = x.ficha ? { id: x.id, preco: x.preco, moeda: x.moeda } : x.anuncio;
    return { ...enxuta(f), slot: undefined, pasta: undefined, valor: x.valor, dono: x.dono ?? x.vendedor ?? x.nick ?? null, meu: !!x.meu, anuncio: an?.id ? { id: an.id, preco: an.preco, moeda: an.moeda } : null }; };
  function daConsulta(d) {
    if (!pedido || typeof d !== 'string' || !d.startsWith(`{"t":"${pedido.c.volta}"`)) return false;
    let m; try { m = JSON.parse(d); } catch { return false; }
    const { c, q, ok } = pedido;
    if ((c.serve && !c.serve(m, q)) || ('pagina' in q && 'pagina' in m && Number(m.pagina) !== q.pagina && Number(m.pagina) !== 0)) return false;
    clearTimeout(pedido.relogio); pedido = null;
    ok({ linhas: (Array.isArray(m.linhas) ? m.linhas : []).slice(0, 200).map(c.linha ?? daLista).filter(Boolean), temMais: !!m.temMais, total: Number(m.total) || 0, pagina: Number(m.pagina) || 0, porPagina: Number(m.porPagina) || 40 });
    return true;
  }
  // O tracker público do PvP (pokeidle.io/tracker), lido como qualquer visitante
  const ROTAS = { meta: ['faixa', 'ordem', 'pagina'], pokemon: ['id', 'faixa'], ladder: ['pagina'], jogador: ['nick'], time: ['nick'] };
  async function tracker({ rota, ...v }) {
    if (!Object.hasOwn(ROTAS, rota ?? '')) throw new Error('consulta desconhecida');
    const p = new URLSearchParams(); for (const k of ROTAS[rota]) if (v[k] !== undefined && v[k] !== null && v[k] !== '') p.set(k, String(v[k]).slice(0, 40));
    const r = await fetch(`/tracker/api/${rota === 'time' ? 'jogador' : rota}?${p}`, { credentials: 'omit' }); // time: a mesma página do jogador, só com o que o simulador do site usa
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(r.status === 429 ? 'muitas-consultas' : `o tracker respondeu ${r.status}`);
    const j = await r.json();
    if (rota === 'time') {
      const lado = (x, meu) => ({ pks: (x?.pks ?? []).slice(0, 5).map((k) => (meu ? { id: k.id, nivel: k.nivel, shiny: k.shiny, dano: k.dano, recebido: k.recebido, curaRecebida: k.curaRecebida, abates: k.abates, caiu: k.caiu } : { id: k.id, nivel: k.nivel, shiny: k.shiny })), golpes: meu ? (x?.golpes ?? []).filter((g) => /^(Z-Move|TM) /.test(g?.nome ?? '')).map((g) => ({ nome: g.nome })) : [] });
      return j?.jogador ? { jogador: { nick: j.jogador.nick, nivel: j.jogador.nivel }, rank: j.rank ? { posicao: j.rank.posicao, pontos: j.rank.pontos, vitorias: j.rank.vitorias, partidas: j.rank.partidas ?? (Number(j.rank.vitorias) || 0) + (Number(j.rank.derrotas) || 0), rotulo: j.rank.rotulo } : null, counters: (j.counters ?? []).slice(0, 8), vitimas: (j.vitimas ?? []).slice(0, 8),
        partidas: (j.partidas ?? []).slice(0, 20).map((x) => ({ em: x.em, venci: x.venci, oponente: { pontos: x.oponente?.pontos }, eu: lado(x.eu, true), ele: lado(x.ele, false) })) } : null;
    }
    if (rota === 'jogador' && Array.isArray(j?.partidas)) j.partidas = j.partidas.slice(0, 20).map(({ em, venci, eu, ele }, i) => ({ em, venci, eu: i ? null : { pks: eu?.pks }, ele: { pks: (ele?.pks ?? []).map((p) => ({ id: p.id, nivel: p.nivel, shiny: p.shiny })) } }));
    return j;
  }
  function perguntar(texto) {
    let m; try { m = JSON.parse(texto); } catch { return; }
    const responde = (r) => conta({ t: 'central.resposta', seq: m.seq, ...r });
    const fn = { bonecos: window.__idleHunt?.bonecos, figuras: window.__idleHunt?.figuras, hunts: window.__idleHunt?.simular, consultar, tracker }[m.q];
    if (typeof fn !== 'function') { responde({ erro: 'sem-hunt' }); return; }
    Promise.resolve().then(() => fn(m.v)).then((r) => responde({ r }), (err) => responde({ erro: String(err?.message ?? err).slice(0, 200) }));
  }
  // o motor abriu depois do jogo: conta de novo o que ele perdeu
  function repetir() {
    if (!ws || ws.readyState !== 1 || !regras) return;
    conta({ t: 'central.conexao', aberta: true });
    conta({ t: 'central.regras', mercado: regras });
    sujo = true;
    clearTimeout(avisoEstado); avisoEstado = setTimeout(contarEstado, 60);
  }
  Object.defineProperty(window, '__mrEscuta', { value: Object.freeze({ perguntar, repetir }) });
}
paginaEscuta({});
