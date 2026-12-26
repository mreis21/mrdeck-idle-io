// Ponte da Central com o jogo. Acompanha a conexão que o PRÓPRIO jogo abre (nada de segunda conexão) e:
//  - conta ao app o que chega do mercado, do PvP e da conta (saldo, time, itens); nunca token, cookie nem chat;
//  - manda ao jogo só os pedidos da lista PERMITIDOS, os mesmos que as telas do jogo mandam;
//  - a resposta de um pedido do app não chega à tela do jogo (senão a tela que você está vendo mudaria).
function paginaCentral(opts) {
  'use strict';
  if (window.top !== window || window.__biCentral) return;
  const MAX_POR_MINUTO = opts.maxPorMinuto ?? 50;
  const ESPERA_MS = opts.esperaMs ?? 12000;
  const ESTADO_MS = opts.estadoMs ?? 1500;
  // o que o programa pode pedir -> de que resposta ele está à espera
  const PERMITIDOS = {
    'market.itens': 'itens', 'market.item': 'item', 'market.listar': 'vitrine', 'market.meus': 'meus',
    'market.historico': 'seq', 'market.historicoGlobal': 'seq', 'market.medias': 'medias',
    'market.comprar': null, 'market.criar': null, 'market.editar': null, 'market.estender': null, 'market.cancelar': null,
    'pvp.info': 'pvp', 'pvp.partida.ficha': 'pvpficha',
    'ranking.perfil': 'perfil', // o perfil público de um jogador, o mesmo que o jogo pede quando se clica num nick
    // estes mudam o que você vê no jogo: a resposta também vai para a tela dele
    'pvp.time.salvar': null, 'pvp.fila.entrar': null, 'pvp.fila.sair': null,
  };
  const T_MERCADO = new Set(Object.values(PERMITIDOS));

  let ws = null;
  let mescla = null; // o mesclador do próprio jogo
  let estado = null;
  let pendente = [];
  let avisoEstado = null;
  let desvio = null; // relógio deste computador menos o do servidor
  let sujo = false;
  const fila = []; // respostas esperadas, na ordem dos pedidos: { chave, nosso, em, seq }
  const envios = [];
  let ultimoMercado = 0; // último pedido ao mercado nesta conta, de quem for
  let outroAvisado = 0;
  const ENTRE_PEDIDOS_MS = opts.entrePedidosMs ?? 700;

  // Um de cada vez: o Sniper e a Central dividem a conexão, e o jogo não diz de quem é cada resposta. Quem chega depois espera
  // a resposta do outro (no máximo 6 s). Compras não esperam.
  function vez(m, nosso, fn) {
    const chave = chaveDoPedido(m);
    if (!chave || !String(m.t).startsWith('market.')) { fn(); return; }
    const desde = Date.now();
    const tentar = () => {
      const agora = Date.now();
      limparFila(agora);
      const ocupado = fila.some((f) => f.chave === chave && f.nosso !== nosso && agora - f.em < 5000);
      if ((ocupado || agora - ultimoMercado < ENTRE_PEDIDOS_MS) && agora - desde < 6000) setTimeout(tentar, 80);
      else fn();
    };
    tentar();
  }

  const conta = (o) => { try { window.chrome.webview.postMessage(JSON.stringify({ module: 'central', data: o })); } catch { /* sem canal com o app */ } };
  let regras = null;

  const chaveDoPedido = (m) => (Object.hasOwn(PERMITIDOS, m.t) ? PERMITIDOS[m.t] : null);
  function chaveDaResposta(m) {
    if (m.t === 'market' && ['itens', 'item', 'vitrine', 'meus'].includes(m.aba)) return m.aba; // a resposta pode trazer outros campos junto (médias)
    if (m.t === 'market') return m.seq !== undefined && m.seq !== null && !['itens', 'item', 'vitrine', 'meus'].includes(m.aba) ? 'seq' : m.medias ? 'medias' : m.aba ?? 'seq';
    if (m.t === 'pvp') return m.ficha ? 'pvpficha' : Array.isArray(m.time) && !m.partida ? 'pvp' : 'pvpaviso'; // partida achada, fila que andou: nunca é resposta nossa
    return null;
  }

  const Nativo = window.WebSocket;
  if (typeof Nativo !== 'function') return;
  window.WebSocket = new Proxy(Nativo, {
    construct(alvo, args, novo) {
      const s = Reflect.construct(alvo, args, novo);
      try { if (new URL(String(args[0]), location.href).host === location.host) ligar(s); } catch { /* endereço inválido: não é a conexão do jogo */ }
      return s;
    },
  });

  function ligar(s) {
    ws = s;
    fila.length = 0;
    estado = null;
    pendente = [];
    mescla = null;
    // os pedidos que o próprio jogo faz entram na mesma fila, para a resposta deles nunca ser tirada da tela
    const enviar = s.send;
    s.send = function (dados) {
      if (typeof dados === 'string' && /^\{"t":"market\./.test(dados)) {
        ultimoMercado = Date.now();
        if (ultimoMercado - outroAvisado > 5000) { outroAvisado = ultimoMercado; conta({ t: 'central.outro' }); }
      }
      if (typeof dados === 'string' && /^\{"t":"(market|pvp|ranking\.perfil)/.test(dados)) {
        try { const m = JSON.parse(dados); const c = chaveDoPedido(m); if (c) fila.push({ chave: c, nosso: false, em: Date.now(), seq: m.seq, nick: m.nick }); } catch { /* segue */ }
      }
      return enviar.call(this, dados);
    };
    s.__enviarCru = (t) => enviar.call(s, t);
    s.addEventListener('message', (e) => { if (s === ws) chegou(e); });
    s.addEventListener('close', () => { if (s === ws) conta({ t: 'central.conexao', aberta: false }); });
    import(new URL('/shared/estado-delta.mjs', location.href).href).then((m) => {
      if (s !== ws) return;
      mescla = typeof m.criarMescladorDeEstado === 'function' ? m.criarMescladorDeEstado() : simples();
      for (const x of pendente.splice(0)) aplicar(x);
    }).catch(() => { if (s !== ws) return; mescla = simples(); for (const x of pendente.splice(0)) aplicar(x); });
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
    // o relógio do servidor é medido aqui, na chegada: o aviso ao motor sai até 1,5 s depois e atrasaria as compras
    if (Number(e.servidorAgora) > 0) desvio = Date.now() - Number(e.servidorAgora);
    try { estado = mescla(e) ?? estado; } catch { return; }
    sujo = true;
    if (!avisoEstado) avisoEstado = setTimeout(contarEstado, 60);
  }

  const FICHA = ['id', 'speciesId', 'nome', 'level', 'xp', 'quality', 'potencia', 'shiny', 'slot', 'poder', 'nota', 'ivs', 'refino', 'refinoTotal', 'tmElemental', 'tmFisico', 'tmAoe', 'zmoveInicial', 'heldItemId', 'starter'];
  // Desmoralizado (veio do Leilão dos Banidos): bate 10% menos para sempre
  const marcado = (p) => Object.entries(p ?? {}).some(([k, v]) => /desmoral|demoral/i.test(k) && v);
  function contarEstado() {
    avisoEstado = null;
    if (!sujo || !estado) return;
    sujo = false;
    const x = estado;
    conta({ t: 'central.estado', estado: {
      id: x.id, nick: x.nick, level: x.level, xp: x.xp, gold: x.gold, orbs: x.orbs, servidorAgora: x.servidorAgora, desvio, huntSlug: x.huntSlug, activeId: x.activeId,
      pvpAutoFila: x.automation?.pvpAutoFila === true, items: x.items, pokemons: (x.pokemons ?? []).map((p) => Object.fromEntries(FICHA.filter((k) => p[k] !== undefined).map((k) => [k, p[k]]).concat(marcado(p) ? [['desmoralizado', true]] : []))),
    } });
    avisoEstado = setTimeout(contarEstado, ESTADO_MS);
  }

  // Resposta que não vem em 5 s com outro pedido igual na espera não vem mais: some da fila, para não tomar a resposta do outro
  function limparFila(agora) {
    for (let i = fila.length - 1; i >= 0; i--) {
      const f = fila[i];
      if (agora - f.em > ESPERA_MS || (agora - f.em > 5000 && fila.some((g) => g !== f && g.chave === f.chave && g.nosso !== f.nosso))) fila.splice(i, 1);
    }
  }

  function chegou(ev) {
    const d = ev.data;
    if (typeof d !== 'string') return;
    const m0 = /^\{"t":"([^"]*)"/.exec(d);
    const t = m0 ? m0[1] : null;
    if (t === 'batalha') {
      if (!/"k":"(mktSorteio|market[A-Z])/.test(d)) return;
      let m; try { m = JSON.parse(d); } catch { return; }
      const evs = (m.ev ?? []).filter((x) => /^(mktSorteio|market[A-Z])/.test(String(x?.k)));
      if (evs.length) conta({ t: 'batalha', ev: evs });
      return;
    }
    if (t && !['welcome', 'estado', 'market', 'pvp', 'perfil', 'erro'].includes(t)) return;
    let m; try { m = JSON.parse(d); } catch { return; }
    const agora = Date.now();
    limparFila(agora);
    if (m.t === 'welcome') {
      conta({ t: 'central.conexao', aberta: true });
      regras = m.mercado ?? null;
      conta({ t: 'central.regras', mercado: regras });
      nomesDosItens();
      aplicar(m.estado);
    } else if (m.t === 'estado') aplicar(m.estado);
    else if (m.t === 'erro') conta({ t: 'erro', chave: String(m.chave ?? m.msg ?? ''), msg: String(m.msg ?? m.texto ?? '').slice(0, 200) });
    else if (m.t === 'perfil') perfilChegou(m, ev);
    else if (m.t === 'market' || m.t === 'pvp') {
      const c = chaveDaResposta(m);
      const i = c === 'seq' ? fila.findIndex((f) => f.chave === 'seq' && f.seq === m.seq) : fila.findIndex((f) => f.chave === c);
      const f = i >= 0 ? fila.splice(i, 1)[0] : null;
      if (f?.nosso) ev.stopImmediatePropagation();
      if (T_MERCADO.has(c)) conta({ ...m, __nosso: !!f?.nosso });
      else if (c === 'pvpaviso') conta({ ...m, ...(m.partida ? { partida: partidaCurta(m.partida) } : {}) });
    }
  }

  // O perfil que nós pedimos não abre a janela de perfil na tela do jogo. O que você abre continua abrindo.
  const baixo = (s) => String(s ?? '').trim().toLowerCase();
  function perfilChegou(m, ev) {
    const p = m.perfil ?? null;
    const i = p?.nick ? fila.findIndex((f) => f.chave === 'perfil' && baixo(f.nick) === baixo(p.nick)) : fila.findIndex((f) => f.chave === 'perfil');
    const f = i >= 0 ? fila.splice(i, 1)[0] : null;
    if (!f?.nosso) return;
    ev.stopImmediatePropagation();
    const time = Array.isArray(p?.pvpTime) ? p.pvpTime.slice(0, 5) : [];
    // o tabuleiro dos outros é secreto no jogo: as casas só vêm das partidas que você mesmo jogou
    conta({ t: 'perfil', __nosso: true, nick: p?.nick ?? null, nivel: Number(p?.level) || null, time: time.map((x) => (marcado(x) ? { ...x, desmoralizado: true } : x)), campos: Object.keys(p ?? {}).slice(0, 60), camposDoTime: Object.keys(time[0] ?? {}).slice(0, 60) });
  }

  // O tracker público do site: as últimas partidas do jogador e o time da mais nova. Só leitura, sem passar pela conexão do jogo.
  async function lerTracker(m) {
    const responde = (r) => conta({ t: 'central.hunt', seq: m.seq, ...r });
    try {
      const ler = async (rota, p) => { const r = await fetch(`/tracker/api/${rota}?${new URLSearchParams(p)}`); if (!r.ok) throw new Error(`tracker: HTTP ${r.status}`); return r.json(); };
      const l = await ler('partidas', { nick: m.nick });
      const partidas = (Array.isArray(l.partidas) ? l.partidas : []).filter((x) => x?.em).slice(0, 20);
      let partida = null;
      if (partidas.length) { const d = await ler('partida', { nick: m.nick, em: partidas[0].em }).catch(() => null); if (d) partida = { eu: d.eu, tabelaGolpes: d.tabelaGolpes, golpes: (d.golpes ?? []).slice(0, 400).map((g) => g.slice(0, 5)) }; }
      const pontos = (x) => { if (Number(x.antes) > 0) return Number(x.antes) + (Number(x.delta) || 0); for (const o of [x, x.eu ?? {}]) for (const [k, v] of Object.entries(o)) if (/pontos|rating|elo/i.test(k) && Number(v) > 0) return Number(v); return null; };
      responde({ r: { nick: l.nick ?? m.nick, partidas: partidas.map((x) => ({ em: x.em, venci: x.venci === true, pontos: pontos(x) })), partida } });
    } catch (err) { responde({ erro: String(err?.message ?? err).slice(0, 200) }); }
  }

  // Da partida, só o que a análise usa: quem ganhou e em que casa cada Pokémon começou (a gravação inteira é enorme)
  function partidaCurta(p) {
    const atores = Array.isArray(p.replay?.atores) ? p.replay.atores : [];
    return { id: p.id, venci: !!p.venci, delta: p.delta, meuLado: p.meuLado, oponente: { nick: p.oponente?.nick, pontos: p.oponente?.pontos },
      atores: atores.filter((a) => a && !a.tr && (a.g === 0 || a.g === 1)).slice(0, 20).map((a) => ({ g: a.g, s: a.s, n: a.n, e: a.e, nv: a.nv, cs: a.cs })) };
  }

  // Sair da fila para mudar a posição desliga a fila automática do jogo. Isto só liga de volta, com o pacote que o próprio jogo monta.
  function religarAutoFila() {
    import(new URL('/shared/auto-set.mjs', location.href).href).then((m) => {
      const a = estado?.automation;
      if (!a || a.pvpAutoFila || typeof m.pacoteAutoSet !== 'function' || !ws || ws.readyState !== 1) return;
      const pacote = m.pacoteAutoSet(a, { pvpAutoFila: true });
      if (pacote?.t !== 'auto.set') return;
      envios.push(Date.now());
      ws.__enviarCru(JSON.stringify(pacote));
    }).catch(() => conta({ t: 'central.recusado', motivo: 'não achei a fila automática', pedido: 'central.autofila' }));
  }

  // As contas de hunt são do módulo /hunt, que mora nesta mesma página. Nada é enviado ao jogo.
  function simularHunts(m) {
    const fn = m.bonecos ? window.__idleHunt?.bonecos : window.__idleHunt?.simular;
    const responde = (r) => conta({ t: 'central.hunt', seq: m.seq, ...r });
    if (typeof fn !== 'function') return responde({ erro: 'sem-hunt' });
    Promise.resolve().then(() => fn(m.bonecos ?? m.pokemons ?? [])).then((r) => responde({ r }), (err) => responde({ erro: String(err?.message ?? err).slice(0, 200) }));
    return undefined;
  }

  // o welcome traz só parte dos itens (casas, boxes…); os outros nomes estão no arquivo que o próprio jogo usa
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

  function entra(texto) {
    let m; try { m = JSON.parse(texto); } catch { return undefined; }
    if (m?.t === 'central.autofila') return religarAutoFila();
    if (m?.t === 'central.hunt') return simularHunts(m);
    if (m?.t === 'central.tracker') return void lerTracker(m);
    if (!m || !Object.hasOwn(PERMITIDOS, m.t)) return conta({ t: 'central.recusado', motivo: 'fora da lista', pedido: m?.t });
    if (!ws || ws.readyState !== 1) return conta({ t: 'central.recusado', motivo: 'sem conexão', pedido: m.t });
    const agora = Date.now();
    while (envios.length && agora - envios[0] > 60000) envios.shift();
    if (envios.length >= MAX_POR_MINUTO) return conta({ t: 'central.recusado', motivo: 'ritmo', pedido: m.t });
    envios.push(agora);
    const c = PERMITIDOS[m.t];
    vez(m, true, () => {
      if (!ws || ws.readyState !== 1) { conta({ t: 'central.recusado', motivo: 'sem conexão', pedido: m.t }); return; }
      if (c) fila.push({ chave: c, nosso: true, em: Date.now(), seq: m.seq, nick: m.nick });
      if (c && String(m.t).startsWith('market.')) ultimoMercado = Date.now();
      try { ws.__enviarCru(JSON.stringify(m)); } catch { conta({ t: 'central.recusado', motivo: 'sem conexão', pedido: m.t }); }
    });
    return undefined;
  }
  // o motor abriu depois do jogo: conta de novo o que ele perdeu
  function repetir() {
    if (!ws || ws.readyState !== 1 || !regras) return;
    conta({ t: 'central.conexao', aberta: true });
    conta({ t: 'central.regras', mercado: regras });
    sujo = true;
    if (!avisoEstado) avisoEstado = setTimeout(contarEstado, 60);
    else { clearTimeout(avisoEstado); avisoEstado = setTimeout(contarEstado, 60); }
  }
  Object.defineProperty(window, '__biCentral', { value: Object.freeze({ entra, repetir, vez: (m, fn) => vez(m, false, fn) }) });
}
paginaCentral(/pokeidle\.io$/.test(location.hostname) ? { maxPorMinuto: 50 } : { maxPorMinuto: 5000, entrePedidosMs: 20 });
