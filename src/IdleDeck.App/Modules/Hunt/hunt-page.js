// Script do /hunt dentro de cada conta do pokeidle.io (mundo da página, antes do jogo carregar).
//
// Só LÊ: acrescenta um ouvinte de mensagem ao WebSocket do jogo, nada é enviado nem alterado.
// Remonta o estado com o `estado-delta` do próprio jogo, importa ao vivo as fórmulas e o catálogo
// do jogo, roda o motor (IdleHuntEngine) e manda o resumo para o app:
//   chrome.webview.postMessage(JSON.stringify({ module: 'hunt', data }))
// Também mede, na batalha da própria conta, quantos selvagens cada golpe AoE acerta e quanto tempo vai de um
// abate ao golpe seguinte (a caminhada, onde a bicicleta age); o motor usa o medido no lugar do palpite.
// O app pode fixar os alvos por golpe do TM AoE com window.__idleHunt.definirAoe(n) (0 = voltar ao medido).
(function () {
  'use strict';
  if (window.top !== window || window.__idleHunt) return;

  const ORIGEM = location.origin;
  const SEM_CACHE = { cache: 'no-cache' };
  const MIN_MS_ENTRE_CALCULOS = 2000;
  const RECALCULAR_A_CADA_MS = 60000;
  const TOP = 25;

  const enviar = (data) => {
    try { window.chrome.webview.postMessage(JSON.stringify({ module: 'hunt', data })); } catch { /* fora do app */ }
  };
  const status = (texto) => enviar({ tipo: 'status', texto });
  /** Marco para o hunt.log do app (o painel ignora). Só quantidades e nomes de campos, nunca dados da conta. */
  const diag = (texto) => enviar({ tipo: 'diag', texto });
  const marcos = new Set();
  const marco = (chave, texto) => { if (marcos.size < 60 && !marcos.has(chave)) { marcos.add(chave); diag(texto); } };

  let welcome = null;
  let eu = null;
  let mesclar = null;
  const fila = [];
  let aoeAlvos = null;
  try { aoeAlvos = Number(localStorage.getItem('idleHunt.aoeAlvos')) || null; } catch { /* sem storage */ }

  // ---- WebSocket: só escuta -----------------------------------------------------------------
  function aoReceber(ev) {
    if (typeof ev.data !== 'string') return;
    const cab = ev.data.slice(0, 40);
    const tipoMsg = /"t":"([^"]{1,40})"/.exec(cab)?.[1];
    if (tipoMsg) marco('t:' + tipoMsg, `mensagem do jogo: t=${tipoMsg}`);
    const ehWelcome = cab.includes('"t":"welcome"');
    const ehBatalha = tipoMsg === 'batalha';
    if (!ehWelcome && !ehBatalha && !cab.includes('"t":"estado"')) return;
    let m;
    try { m = JSON.parse(ev.data); } catch { return; }
    if (ehBatalha) { try { aoBatalhar(m.ev); } catch (err) { marco('med:erro', `falha na medição: ${err.message}`); } return; }
    if (ehWelcome) {
      welcome = m;
      diag(`welcome: hunts=${Array.isArray(m.hunts) ? m.hunts.length : typeof m.hunts}, estado=${m.estado ? Object.keys(m.estado).length + ' chaves' : 'ausente'}, `
        + `pokemons=${Array.isArray(m.estado?.pokemons) ? m.estado.pokemons.length : 'n/d'}, diaSazonal=${m.estado?.diaSazonal?.tipo ?? 'n/d'}`);
      if (m.estado) entregarEstado({ ...m.estado, cheio: true });
    } else if (m.estado) {
      entregarEstado(m.estado);
    }
  }

  function entregarEstado(parcial) {
    if (!mesclar) { fila.push(parcial); return; }
    const novo = mesclar(parcial);
    if (novo) {
      eu = novo;
      marco('eu', `estado remontado: pokemons=${(eu.pokemons ?? []).length}, activeId=${eu.activeId ?? 'n/d'}, nível=${eu.level ?? 'n/d'}`);
      agendar();
    }
  }

  const Original = window.WebSocket;
  function WebSocketObservado(...args) {
    const ws = new Original(...args);
    try {
      if (new URL(String(args[0]), location.href).host === location.host) ws.addEventListener('message', aoReceber);
    } catch { /* não é o socket do jogo */ }
    return ws;
  }
  WebSocketObservado.prototype = Original.prototype;
  for (const k of ['CONNECTING', 'OPEN', 'CLOSING', 'CLOSED']) WebSocketObservado[k] = Original[k];
  window.WebSocket = WebSocketObservado;

  import(`${ORIGEM}/shared/estado-delta.mjs`)
    .then((m) => {
      mesclar = m.criarMescladorDeEstado();
      for (const p of fila.splice(0)) entregarEstado(p);
    })
    .catch((err) => status(`Não consegui ler o estado do jogo (estado-delta): ${err.message}`));

  // ---- medição na batalha da própria conta -----------------------------------------------------
  // Por hunt: { g: golpes do herói, a: selvagens atingidos } (só com TM AoE) e os últimos intervalos do abate até o
  // golpe seguinte. A caminhada depende do pokémon e da bicicleta: trocou um deles, ela recomeça.
  const MED_CHAVE = 'idleHunt.medidas.v1';
  const MIN_GOLPES_AOE = 20;
  const MIN_PASSOS = 15;
  const MAX_PASSOS = 60;
  const MAX_GOLPES = 400; // passou disso, metade do peso: a medida acompanha a hunt de agora
  const MAX_PASSO_MS = 15000; // mais que isso é pausa (troca, reconexão), não caminhada
  let med = { chave: null, aoe: {}, passo: {} };
  try {
    const m = JSON.parse(localStorage.getItem(MED_CHAVE));
    if (m && typeof m.aoe === 'object' && typeof m.passo === 'object') med = m;
  } catch { /* sem storage ou estragado: começa vazio */ }
  let medVersao = 0;
  let salvarTimer = null;
  const salvarMedidas = () => {
    if (salvarTimer) return;
    salvarTimer = setTimeout(() => {
      salvarTimer = null;
      try { localStorage.setItem(MED_CHAVE, JSON.stringify(med)); } catch { /* sem storage */ }
    }, 5000);
  };
  const temAoe = (pk) => { const v = pk?.tmAoe ?? pk?.tm_aoe; return v === true || v === 'true' || v === 1; };
  const naHuntDoMapa = () => !!eu?.huntSlug && !eu.torre && !eu.safari?.dentro && !eu.noCentro;
  let ultimaMorteEm = 0;
  let houveOnda = false;

  function aoBatalhar(evs) {
    if (!Array.isArray(evs)) return;
    const pk = pokemonEmCampo();
    if (!pk || !naHuntDoMapa()) { ultimaMorteEm = 0; return; }
    const slug = eu.huntSlug;
    const chave = `${pk.id}|${eu.bicicleta?.equipadaRar ?? eu.bicicleta?.equipada ?? 'a pé'}`;
    if (med.chave !== chave) { med.chave = chave; med.passo = {}; ultimaMorteEm = 0; }
    const agora = Date.now();
    const golpes = new Map(); // golpe → selvagens atingidos nesta mensagem (o AoE manda um ataque por alvo)
    let mudou = false;
    for (const e of evs) {
      if (!e || typeof e !== 'object') continue;
      if (e.k === 'spawn') houveOnda = true;
      else if (e.k === 'morte') {
        if (e.quem === 'selvagem') { ultimaMorteEm = agora; houveOnda = false; } else ultimaMorteEm = 0;
      } else if (e.k === 'ataque' && e.por === 'jogador') {
        marco('med:ataque', `evento de ataque: campos=${Object.keys(e).sort().join(',')}`);
        if (ultimaMorteEm) {
          const ms = agora - ultimaMorteEm;
          if (!houveOnda && ms <= MAX_PASSO_MS) {
            const l = (med.passo[slug] ??= []);
            l.push(ms);
            if (l.length > MAX_PASSOS) l.splice(0, l.length - MAX_PASSOS);
            mudou = true;
          }
          ultimaMorteEm = 0;
          houveOnda = false;
        }
        const nome = String(e.golpe ?? '');
        if (!golpes.has(nome)) golpes.set(nome, new Set());
        // O jogo manda um campo `aoe` no ataque: registra o formato (só tipo e nomes de campo) até sabermos o que é.
        const v = e.aoe;
        const forma = Array.isArray(v)
          ? `lista de ${v.length}${v.length ? ` (itens: ${typeof v[0] === 'object' && v[0] ? Object.keys(v[0]).sort().join(',') : typeof v[0]})` : ''}`
          : v && typeof v === 'object' ? `objeto (${Object.keys(v).sort().join(',')})` : `${typeof v}=${typeof v === 'string' ? v.length + ' letras' : String(v)}`;
        marco(`med:aoeforma:${forma.replace(/\d+/g, 'n')}`, `campo aoe do ataque: ${forma}`);
        // Lista no `aoe` = os outros atingidos pelo mesmo golpe (slot ou objeto com slot).
        const extras = Array.isArray(v) ? v.map((x) => (x && typeof x === 'object' ? x.slot ?? x.alvo ?? JSON.stringify(x) : x)) : [];
        const alvos = [...(Array.isArray(e.alvos) ? e.alvos : [e.slot]), ...extras];
        for (const s of alvos) golpes.get(nome).add(s);
      }
    }
    if (golpes.size && temAoe(pk)) {
      const a = (med.aoe[slug] ??= { g: 0, a: 0 });
      for (const s of golpes.values()) { a.g++; a.a += Math.max(1, s.size); }
      if (a.g > MAX_GOLPES) { a.g /= 2; a.a /= 2; }
      if (a.g >= MIN_GOLPES_AOE) marco(`med:aoe:${slug}`, `AoE medido numa hunt: ${Math.round(a.g)} golpes, ${(a.a / a.g).toFixed(2)} alvos por golpe`);
      mudou = true;
    }
    if (mudou) { medVersao++; salvarMedidas(); }
  }

  const mediana = (l) => { const s = [...l].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

  /** Só o que tem amostra suficiente vira número para o motor. */
  function medidasParaMotor() {
    const aoePorHunt = {};
    let g = 0, a = 0;
    for (const [slug, m] of Object.entries(med.aoe)) {
      g += m.g; a += m.a;
      if (m.g >= MIN_GOLPES_AOE) aoePorHunt[slug] = m.a / m.g;
    }
    const entreAbatesPorHunt = {};
    const todos = [];
    for (const [slug, l] of Object.entries(med.passo)) {
      todos.push(...l);
      if (l.length >= MIN_PASSOS) {
        entreAbatesPorHunt[slug] = mediana(l);
        marco(`med:passo:${slug}`, `caminhada medida numa hunt: ${l.length} amostras, mediana ${Math.round(entreAbatesPorHunt[slug])} ms`);
      }
    }
    return {
      aoePorHunt, aoeGeral: g >= MIN_GOLPES_AOE ? a / g : null, aoeGolpes: Math.round(g),
      entreAbatesPorHunt, entreAbatesGeral: todos.length >= MIN_PASSOS ? mediana(todos) : null, passos: todos.length,
    };
  }

  // ---- o jogo: fórmulas e catálogo, sempre da versão no ar -----------------------------------
  /** Módulos que o /hunt usa se existirem: um jogo sem eles continua calculando (sem esse detalhe). */
  const OPCIONAIS = new Set(['diaSazonal', 'ginasios', 'outlandTiers', 'sacrificio', 'desmoralizado', 'prey', 'ramificadas', 'tetoCaptura']);
  const MODULOS = {
    analyser: 'hunt-analyser.mjs',
    recompensa: 'shared/recompensa-hunt.mjs',
    cooldown: 'shared/cooldown-golpes.mjs',
    tm: 'shared/tm-elemental.mjs',
    bicicletas: 'shared/bicicletas.mjs',
    outland: 'shared/outland.mjs',
    planilhas: 'shared/golpes-planilhas.mjs',
    baseOutland: 'shared/herdar-base-outland.mjs',
    evolucoes: 'shared/evolucoes-cruzadas.mjs',
    ajustes: 'shared/ajustes-especie-espelho.mjs',
    alias: 'shared/alias-item.mjs',
    vendaNpc: 'shared/venda-npc-item.mjs',
    especiais: 'shared/golpes-especiais.mjs',
    megas: 'shared/megas.mjs',
    diaSazonal: 'shared/dia-sazonal.mjs',
    ginasios: 'shared/ginasios.mjs',
    outlandTiers: 'shared/outland-tiers.mjs',
    sacrificio: 'shared/sacrificio.mjs',
    desmoralizado: 'shared/desmoralizado.mjs',
    prey: 'shared/prey.mjs',
    ramificadas: 'shared/evolucoes-ramificadas.mjs',
    tetoCaptura: 'shared/teto-captura.mjs',
  };
  const json = (caminho) => fetch(`${ORIGEM}/${caminho}`, SEM_CACHE).then((r) => (r.ok ? r.json() : null)).catch(() => null);

  async function importarModulos() {
    const pares = await Promise.all(Object.entries(MODULOS).map(async ([k, caminho]) => {
      try { return [k, await import(`${ORIGEM}/${caminho}`)]; }
      catch (err) {
        if (OPCIONAIS.has(k)) { diag(`módulo opcional ausente: ${caminho} (${err.message})`); return [k, null]; }
        throw new Error(`não consegui carregar ${caminho} (${err.message})`);
      }
    }));
    return Object.fromEntries(pares);
  }

  /** O catálogo de espécies na mesma ordem do `carregarCatalogoEspecies` do jogo (só o que mexe em combate). */
  function montarCatalogo(mod, fontes) {
    const lista = [];
    for (const f of fontes.creatures) if (f?.creatures?.length) lista.push(...f.creatures);
    lista.splice(0, lista.length, ...lista.filter((c) => !mod.outland.isEspelhoFantasmaPokeId(c.pokeId)));
    mod.outland.aplicarRemapOutlandLista(lista);
    for (const o of fontes.overrides?.overrides ?? []) {
      const c = lista.find((x) => x.pokeId === o.pokeId);
      if (!c) continue;
      for (const k of ['baseHp', 'baseAtk', 'baseDef', 'baseSpAtk', 'baseSpDef', 'baseSpeed']) if (typeof o[k] === 'number') c[k] = o[k];
      if (Array.isArray(o.attacks)) c.attacks = o.attacks.map((a) => ({ ...a }));
    }
    mod.ajustes.aplicarAjustesTipos?.((id) => lista.filter((c) => c.pokeId === id));
    mod.planilhas.aplicarGolpesDasPlanilhas((id) => lista.filter((c) => c.pokeId === id));
    mod.baseOutland.herdarBaseOutland(lista);
    mod.evolucoes.aplicarCadeiasTruncadas(lista);
    mod.evolucoes.normalizarEvolveLevel600(lista);
    mod.ajustes.aplicarAjustesHuntLevel?.((id) => lista.find((c) => c.pokeId === id));
    const especies = new Map();
    for (const c of lista) {
      if (mod.outland.isEspelhoFantasmaPokeId(c.pokeId)) continue;
      mod.especiais.injetarGolpesEspeciais(c);
      especies.set(c.pokeId, c);
    }
    for (const mega of mod.megas.criarEspeciesMega?.(lista) ?? []) especies.set(mega.pokeId, mega);
    return especies;
  }

  let jogoPromessa = null;
  const carregarJogo = () => (jogoPromessa ??= (async () => {
    const [mod, cr, novos, outland, formas, overrides, itens] = await Promise.all([
      importarModulos(),
      json('assets/creatures.json'),
      json('assets/creatures-novos.json'),
      json('assets/creatures-outland-novos.json'),
      json('assets/creatures-formas.json'),
      json('assets/creatures-audit-overrides.json'),
      json('assets/items.json'),
    ]);
    if (!cr?.creatures?.length) throw new Error('não consegui baixar o catálogo de espécies (creatures.json)');
    const especies = montarCatalogo(mod, { creatures: [cr, novos, outland, formas], overrides });
    const mapaItens = new Map();
    for (const i of itens?.items ?? itens ?? []) {
      if (i && i.id != null) mapaItens.set(Number(i.id), i);
    }
    return { mod, especies, itens: mapaItens };
  })().catch((err) => { jogoPromessa = null; throw err; }));

  // ---- cálculo ---------------------------------------------------------------------------------
  let ultimoCalculo = 0;
  let ultimaAssinatura = '';
  let timer = null;

  function pokemonEmCampo() {
    const id = eu?.activeId;
    return id == null ? null : (eu.pokemons ?? []).find((p) => p.id === id) ?? null;
  }

  /** O tipo do dia sazonal que o servidor mandou (valendo só nas hunts do mapa), ou null. */
  function tipoDoDia(modulo) {
    const tipo = eu?.diaSazonal?.tipo;
    if (typeof tipo !== 'string' || !tipo) return null;
    return !modulo?.TIPOS_SAZONAIS || modulo.TIPOS_SAZONAIS.includes(tipo) ? tipo : null;
  }

  /**
   * O prey ativo da conta hoje (as cartelas completas e liberadas), pelas regras do próprio jogo: o dia do prey é o
   * mesmo do dia sazonal, e a cartela de ontem não vale mais. Cada um: { cartela, pk, bonus, est, valor }.
   */
  function preyAtivo(modPrey, modDia) {
    if (typeof modPrey?.efeitosDoPrey !== 'function' || typeof modDia?.chaveDoDiaSazonal !== 'function') return [];
    try { return modPrey.efeitosDoPrey(eu?.automation, modDia.chaveDoDiaSazonal(Date.now())) ?? []; }
    catch (err) { diag(`prey: ${err.message}`); return []; }
  }

  /** O que muda o resultado: se nada disso mudou, não recalcula (exceto a cada minuto). */
  function assinatura(pk) {
    const a = eu?.automation ?? {};
    return JSON.stringify([
      pk?.id, pk?.level, pk?.stats, pk?.tmElemental, pk?.tmAoe, eu?.level, eu?.bonusXp, eu?.bicicleta?.equipadaRar,
      a.autoPotion, a.potionIds, a.hpLimiar, a.autoRevive, a.reviveIds, a.autoBallSemParar, a.autoBallAteCapturar, a.ballIds,
      eu?.huntSlug, aoeAlvos, eu?.diaSazonal?.tipo, eu?.outlandTier, eu?.ginasiosPodio ?? eu?.ginasios,
      eu?.loja?.boosts?.loot, pk?.desmoralizado, Math.floor(medVersao / 30),
      a.prey, a.preyCartela2,
    ]);
  }

  function agendar(forcar = false) {
    if (!welcome || !eu) return;
    const pk = pokemonEmCampo();
    const sig = assinatura(pk);
    const agora = Date.now();
    if (!forcar && sig === ultimaAssinatura && agora - ultimoCalculo < RECALCULAR_A_CADA_MS) return;
    clearTimeout(timer);
    timer = setTimeout(calcular, Math.max(0, MIN_MS_ENTRE_CALCULOS - (agora - ultimoCalculo)));
  }

  const r0 = (x) => (Number.isFinite(x) ? Math.round(x) : 0);
  const r2 = (x) => (Number.isFinite(x) ? Math.round(x * 100) / 100 : 0);
  const resumo = (l) => ({
    slug: l.slug, nome: l.nome, nivel: l.nivel, regiao: l.regiao, liberada: l.liberada, atual: !!l.atual, inviavel: !!l.inviavel,
    killsH: r0(l.killsH), lutaS: r2(l.lutaMediaS), xpPokemonH: r0(l.xpPokemonH), xpTreinadorH: r0(l.xpTreinadorH),
    ouroH: r0(l.ouroH), liquidoH: r0(l.liquidoH),
    custoPocoesH: r0(l.custoH?.pocoes), custoRevivesH: r0(l.custoH?.revives), custoBolasH: r0(l.custoH?.bolas),
    pocoesH: r2(l.pocoesH), mortesH: r2(l.mortesH), risco: l.risco,
    maiorGolpePct: r2(l.maiorGolpePct), danoPorAbatePct: r2(l.danoPorAbatePct), golpe: l.golpePrincipal ?? null,
    outland: !!l.outland, tokensH: r2(l.tokensH), fragmentosH: r2(l.fragmentosH),
    prey: (l.prey ?? []).map((x) => ({ cartela: x.cartela, pokeId: x.pokeId, nome: x.nome, bonus: x.bonus, est: x.est, valor: x.valor })),
    semPrey: l.semPrey ? { inviavel: !!l.semPrey.inviavel, xpPokemonH: r0(l.semPrey.xpPokemonH), liquidoH: r0(l.semPrey.liquidoH), killsH: r0(l.semPrey.killsH) } : null,
  });
  /** As melhores liberadas + as 5 bloqueadas mais baratas de destravar (para mostrar o que vem). */
  const corte = (lista) => {
    const top = lista.filter((l) => l.liberada).slice(0, TOP);
    // A hunt do prey entra sempre, mesmo fora do top, para dar para comparar com as melhores.
    const doPrey = lista.filter((l) => l.liberada && l.prey?.length && !top.includes(l));
    return [
      ...top, ...doPrey,
      ...lista.filter((l) => !l.liberada && !l.inviavel).sort((a, b) => a.nivel - b.nivel).slice(0, 5),
    ].map(resumo);
  };

  /** As liberadas da Outland (todas têm o mesmo nível, então o corte é só por tamanho) + as que o nível ainda não abre. */
  const corteOutland = (lista) => [
    ...lista.filter((l) => l.liberada).slice(0, TOP * 2),
    ...lista.filter((l) => !l.liberada && !l.inviavel).slice(0, 3),
  ].map(resumo);

  /** Tudo que o motor precisa saber da conta e do jogo agora (as fórmulas, o catálogo, os bônus e as medidas). */
  async function contexto() {
    const jogo = await carregarJogo();
    const { analyser, recompensa, cooldown, tm, bicicletas, diaSazonal } = jogo.mod;
    const precoBola = new Map((welcome.catalogoBolas ?? []).map((b) => [Number(b.id), Number(b.preco ?? b.price ?? b.npcPrice) || 0]));
    const itens = new Map(jogo.itens);
    for (const c of welcome.itensCompraveis ?? []) {
      const base = itens.get(Number(c.itemId));
      if (base && Number(c.preco) > 0) itens.set(Number(c.itemId), { ...base, npcPrice: Number(c.preco) });
    }
    const medidas = medidasParaMotor();
    const prey = preyAtivo(jogo.mod.prey, diaSazonal);
    marco(`prey:${prey.length}`, `prey ativo: ${prey.length} cartela(s)`);
    const ctx = {
      jogo: {
        cooldownGolpeComSpeed: cooldown.cooldownGolpeComSpeed,
        golpeTmElemental: tm.golpeTmElemental,
        efetividade: analyser.efetividade,
        xpPorDerrota: recompensa.xpPorDerrota,
        ouroPorDerrotaHunt: recompensa.ouroPorDerrotaHunt,
        bonusLootPct: analyser.bonusLootPct,
        multXpPokemon: analyser.multXpPokemon,
        multXpTreinador: analyser.multXpTreinador,
        fatorPassoNaHunt: bicicletas.fatorPassoNaHunt ?? bicicletas.fatorPassoDaRaridade,
        MS_ONDA: analyser.MS_ONDA, MAX_MOBS: analyser.MAX_MOBS,
        MS_DESLOC_MS: analyser.MS_DESLOC_MS, CD_MOVIMENTO_MEDIO_MS: analyser.CD_MOVIMENTO_MEDIO_MS,
        multDanoSazonal: diaSazonal?.multDanoSazonal,
        multBuffGinasio: jogo.mod.ginasios?.multBuffGinasio,
        DANO_DESMORALIZADO: jogo.mod.desmoralizado?.DANO_DESMORALIZADO,
      },
      especies: jogo.especies,
      hunts: welcome.hunts ?? [],
      consts: {
        tabelaTipos: welcome.tabelaTipos, ampliacaoHunt: welcome.ampliacaoHunt,
        multHpSelvagem: welcome.multHpSelvagem, multDanoSelvagem: welcome.multDanoSelvagem,
        tiposBoost: welcome.tiposBoost, bicicletas: welcome.bicicletas,
        chanceBossToken: welcome.chanceBossToken,
        outlandTiers: welcome.outlandTiers ?? jogo.mod.outlandTiers?.OUTLAND_TIERS,
        chanceFragmentos: [welcome.casas?.fragmento?.chanceDrop, welcome.shinyStone?.chanceDrop, welcome.bicicletas?.fragmento?.chanceDrop],
        chanceOsso: jogo.mod.sacrificio?.CHANCE_OSSO_SACRIFICIO,
      },
      eu,
      itens,
      precoBola,
      agora: Date.now(),
      aoeAlvos: aoeAlvos ?? undefined,
      medidas,
      diaSazonal: tipoDoDia(diaSazonal),
      prey,
    };
    return { ctx, medidas, jogo };
  }

  /**
   * Quanto outros Pokémon renderiam nesta conta (comparador da MRdeck). Só faz conta: nada vai para o jogo.
   * Cada um: { speciesId, nome, level, ivs, stats, maxHp, tmElemental, tmAoe }.
   */
  async function simular(pokemons) {
    if (!welcome || !eu) throw new Error('o jogo ainda não carregou nesta conta');
    const { ctx } = await contexto();
    const curta = (l) => (l ? { slug: l.slug, nome: l.nome, nivel: l.nivel, xpH: r0(l.xpPokemonH), ouroH: r0(l.liquidoH), killsH: r0(l.killsH), risco: l.risco ?? null } : null);
    const boas = (l) => l.filter((x) => x.liberada && !x.inviavel);
    const campo = pokemonEmCampo();
    let atual = null;
    if (campo) { try { const r = window.IdleHuntEngine.analisar(campo, ctx); atual = { id: campo.id, nome: campo.nome ?? null, ...curta(r.linhas.find((l) => l.atual)) }; } catch { /* espécie nova */ } }
    return {
      atual,
      lista: (pokemons ?? []).slice(0, 6).map((pk) => {
        try {
          const r = window.IdleHuntEngine.analisar(pk, ctx);
          return { xp: boas(r.porXp).slice(0, 3).map(curta), ouro: boas(r.porOuro).slice(0, 3).map(curta), outland: curta(boas(r.porOutland)[0]), naAtual: curta(r.linhas.find((l) => l.atual && !l.inviavel)) };
        } catch (err) { return { erro: err.message }; }
      }),
    };
  }

  async function calcular() {
    ultimoCalculo = Date.now();
    const pk = pokemonEmCampo();
    marco('calculo', `primeiro cálculo: pokémon em campo=${pk ? pk.nome ?? pk.speciesId : 'nenhum'}`);
    ultimaAssinatura = assinatura(pk);
    if (!pk) { status('Coloque um pokémon em campo'); return; }
    try {
      const { ctx, medidas, jogo } = await contexto();
      const r = window.IdleHuntEngine.analisar(pk, ctx);
      enviar({
        tipo: 'relatorio',
        versaoJogo: document.querySelector('link[href*="estilo.css?v="]')?.getAttribute('href')?.split('v=')[1] ?? null,
        geradoEm: Date.now(),
        treinador: { nick: eu.nick ?? null, level: eu.level ?? 0 },
        pokemon: {
          nome: pk.nome ?? null, level: pk.level ?? 0, tipos: r.heroi.tipos, hpMax: r.heroi.hpMax,
          zMove: pk.tmElemental ?? null, aoe: r.aoe, aoeAlvos: r2(r.aoeAlvos), aoeFonte: r.aoeFonte, aoeGolpes: medidas.aoeGolpes,
          desmoralizado: r.desmoralizado,
        },
        caminhada: { medidaMs: r.entreAbatesMedidoMs != null ? r0(r.entreAbatesMedidoMs) : null, amostras: medidas.passos },
        bonusXp: { pokemon: r2(r.bonus.pokemon), treinador: r2(r.bonus.treinador) },
        bike: r.bike ? { raridade: r.bike.raridade, fator: r2(r.bike.fator) } : null,
        pocao: r.pocao, limiar: r2(r.limiar),
        huntAtual: eu.huntSlug ?? null,
        diaSazonal: r.diaSazonal, heroiDoDia: r.heroiDoDia,
        porXp: corte(r.porXp),
        porOuro: corte(r.porOuro),
        buffGinasioPct: r.buffGinasioPct,
        outland: {
          tier: r.outland.tier, rotulo: r.outland.rotulo, mult: r2(r.outland.mult), nivel: r.outland.nivel, multLoot: r2(r.outland.multLoot),
          chanceBoss: r.outland.chanceBoss, chanceFragmentos: r.outland.chanceFragmentos,
          raros: r.outland.raros.map((x) => ({ chave: x.chave, nome: x.nome, chance: x.chance })),
          peloNivel: r.outland.peloNivel, proximo: r.outland.proximo,
        },
        porOutland: corteOutland(r.porOutland),
        prey: r.prey,
      });
    } catch (err) {
      diag(`falha no cálculo: ${err.stack ?? err.message}`.slice(0, 600));
      status(`Erro no cálculo: ${err.message}`);
    }
  }

  setInterval(() => agendar(), RECALCULAR_A_CADA_MS);
  status('Esperando o jogo conectar…');

  // ---- bonecos ---------------------------------------------------------------------------------
  // O retrato de cada espécie, do próprio site do jogo (o mesmo que o tracker dele mostra), recortado no contorno. Só lê.
  const LADO_DO_BONECO = 80;
  async function recortar({ img, x, y, w, h }) {
    const atlas = new Image();
    atlas.src = img;
    await atlas.decode();
    const janela = document.createElement('canvas');
    janela.width = w; janela.height = h;
    const g = janela.getContext('2d', { willReadFrequently: true });
    g.drawImage(atlas, x, y, w, h, 0, 0, w, h);
    const { data } = g.getImageData(0, 0, w, h);
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let py = 0; py < h; py++) for (let px = 0; px < w; px++) {
      if (data[(py * w + px) * 4 + 3] <= 16) continue; // sobra de sombra
      if (px < x0) x0 = px; if (px > x1) x1 = px; if (py < y0) y0 = py; if (py > y1) y1 = py;
    }
    if (x1 < 0) return null;
    const lw = x1 - x0 + 1, lh = y1 - y0 + 1;
    const k = LADO_DO_BONECO / Math.max(lw, lh);
    const saida = document.createElement('canvas');
    saida.width = saida.height = LADO_DO_BONECO;
    const ctx = saida.getContext('2d');
    ctx.imageSmoothingEnabled = k < 1;
    ctx.drawImage(janela, x0, y0, lw, lh, (LADO_DO_BONECO - lw * k) / 2, (LADO_DO_BONECO - lh * k) / 2, lw * k, lh * k);
    return saida.toDataURL();
  }
  // Onde está cada desenho e como ele é: o contorno, o eixo do corpo e o topo da cabeça. Para a coroa e a medalha ficarem no lugar.
  async function medir({ img, x, y, w, h }) {
    const atlas = new Image(); atlas.src = img; await atlas.decode();
    const tela = document.createElement('canvas'); tela.width = w; tela.height = h; const g = tela.getContext('2d', { willReadFrequently: true }); g.drawImage(atlas, x, y, w, h, 0, 0, w, h);
    const { data } = g.getImageData(0, 0, w, h); const tem = (px, py) => px >= 0 && px < w && data[(py * w + px) * 4 + 3] > 110;
    let x0 = w, y0 = h, x1 = -1, y1 = -1, cheios = 0;
    for (let py = 0; py < h; py++) for (let px = 0; px < w; px++) if (tem(px, py)) { cheios++; x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py); }
    if (cheios < 20) return null;
    const lw = x1 - x0 + 1; let melhor = [-1, x0 + x1]; // o eixo em que um lado mais espelha o outro
    for (let c2 = 2 * x0 + Math.floor(lw * 0.6); c2 <= 2 * x1 - Math.floor(lw * 0.6); c2++) {
      let s = 0, n = 0;
      for (let k = 1; k <= lw / 2; k++) { const l = Math.floor((c2 - 1) / 2) - k + 1, r = Math.floor(c2 / 2) + k; for (let py = y0; py <= y1; py++) { const a = tem(l, py), b = tem(r, py); if (a && b) s++; if (a || b) n++; } }
      const q = n ? (s / n) * Math.min(1, n / (0.8 * cheios)) : 0; if (q > melhor[0]) melhor = [q, c2];
    }
    const cx = melhor[1] / 2, faixa = Math.max(2, lw * 0.09); const topos = [];
    for (let px = Math.round(cx - faixa); px <= Math.round(cx + faixa); px++) for (let py = y0; py <= y1; py++) if (tem(px, py)) { topos.push(py); break; }
    topos.sort((a, b) => a - b);
    return { img, x, y, w, h, box: [x0, y0, lw, y1 - y0 + 1], cx, top: topos[topos.length >> 1] ?? y0 };
  }
  // `lista` = [{ id, shiny }] → [{ chave, lt }] com o número do desenho de cada um
  const desenhos = (jogo, lista) => (lista ?? []).slice(0, 40).map(({ id, shiny }) => {
    const e = jogo.especies.get(Number(id)); const doShiny = e && shiny ? welcome?.shinyLooks?.[e.pokeId] ?? welcome?.shinyLooksOutland?.[e.pokeId] : null;
    return { chave: `${Number(id)}${shiny ? 's' : ''}`, lt: Number(doShiny ?? e?.looktype) || 0 };
  });
  async function figuras(lista) {
    const pedidos = desenhos(await carregarJogo(), lista); const lts = [...new Set(pedidos.map((p) => p.lt).filter(Boolean))]; if (!lts.length) return {};
    const r = await fetch(`/tracker/api/sprites?lt=${lts.join(',')}`); if (!r.ok) throw new Error(`figuras: HTTP ${r.status}`);
    const { retratos = {} } = await r.json(); const m = new Map(await Promise.all(lts.map(async (lt) => [lt, retratos[lt]?.img ? await medir(retratos[lt]).catch(() => null) : null])));
    return Object.fromEntries(pedidos.map((p) => [p.chave, m.get(p.lt) ?? null]));
  }
  /** `lista` = [{ id, shiny }] → { 'id' ou 'ids' (shiny): imagem ou null }. */
  async function bonecos(lista) {
    const jogo = await carregarJogo();
    const pedidos = desenhos(jogo, lista);
    const out = Object.fromEntries(pedidos.map((p) => [p.chave, null]));
    const lts = [...new Set(pedidos.map((p) => p.lt).filter(Boolean))];
    if (!lts.length) return out;
    const r = await fetch(`/tracker/api/sprites?lt=${lts.join(',')}`);
    if (!r.ok) throw new Error(`bonecos: HTTP ${r.status}`);
    const { retratos = {} } = await r.json();
    const prontos = new Map(await Promise.all(lts.map(async (lt) => [lt, retratos[lt]?.img ? await recortar(retratos[lt]).catch(() => null) : null])));
    for (const p of pedidos) out[p.chave] = prontos.get(p.lt) ?? null;
    marco('bonecos', `bonecos: ${lts.length} pedidos, ${[...prontos.values()].filter(Boolean).length} prontos`);
    return out;
  }

  // ---- evoluções -------------------------------------------------------------------------------
  // Em que cada espécie vira, em que nível e com que pedra, pelas regras do próprio jogo. Numa cópia: as contas das hunts não mudam.
  function montarEvolucoes({ mod, especies }) {
    const lista = [...especies.values()].map((c) => ({ ...c }));
    const mapa = new Map(lista.map((c) => [c.pokeId, c]));
    const de = (id) => mapa.get(id);
    const passo = (nome, fn) => { try { fn(); } catch (err) { diag(`evoluções, ${nome}: ${err.message}`); } };
    passo('entre gerações', () => mod.evolucoes.aplicarEvolucoesEntreGeracoes?.(lista));
    passo('ramificadas', () => mod.ramificadas?.alinharNivelPadraoRamificado?.(lista));
    passo('níveis', () => mod.evolucoes.corrigirNiveisDeEvolucao?.(lista));
    passo('teto', () => mod.tetoCaptura?.aplicarTetoDeCaptura?.(lista, de));
    return { mapa, de };
  }
  async function evolucoes(ids) {
    const jogo = await carregarJogo();
    const { mapa, de } = (jogo.evolucoes ??= montarEvolucoes(jogo));
    const R = jogo.mod.ramificadas;
    const pedras = welcome?.pedrasEvolucao ?? {};
    const out = {};
    for (const id of (ids ?? []).slice(0, 400)) {
      const e = mapa.get(Number(id));
      if (!e) { out[id] = []; continue; }
      const destinos = R?.destinosDeEvolucao ? R.destinosDeEvolucao(e, de) : mapa.has(e.evolvesToId) ? [{ pokeId: e.evolvesToId, nivel: e.evolveLevel, especie: mapa.get(e.evolvesToId), temArte: true }] : [];
      out[id] = destinos.map((d) => {
        const tipo = R?.tipoDaPedraDeEvolucao?.(e, d.especie) ?? e.type1;
        const p = pedras[tipo] ?? pedras.NORMAL ?? null;
        return { id: d.pokeId, nome: d.especie?.name ?? null, nivel: Number(d.nivel) || 0, itemId: p?.itemId ?? null, pedra: p?.nome ?? null, temArte: d.temArte !== false };
      });
    }
    return out;
  }

  window.__idleHunt = {
    bonecos,
    figuras,
    evolucoes,
    /** Fixa os alvos por golpe do TM AoE (guardado na conta); 0 volta ao medido. */
    definirAoe(n) {
      const v = Number(n);
      aoeAlvos = v >= 1 ? Math.min(16, v) : null;
      try {
        if (aoeAlvos) localStorage.setItem('idleHunt.aoeAlvos', String(aoeAlvos));
        else localStorage.removeItem('idleHunt.aoeAlvos');
      } catch { /* sem storage */ }
      agendar(true);
      return aoeAlvos ?? 0;
    },
    recalcular: () => agendar(true),
    simular,
  };
})();
