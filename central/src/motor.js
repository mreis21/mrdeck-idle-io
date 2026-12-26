// Motor da Central, na página escondida do app. Recebe as contas, vigia o mercado, cuida do PvP e responde às telas.
const { Conta } = require('./ponte');
const { Vendas } = require('./vendas');
const N = require('./nucleo-mercado');
const { Historico } = require('./historico');
const { Mercado, PADRAO: MERCADO_PADRAO } = require('./mercado');
const { Pvp, Simulador, PADRAO: PVP_PADRAO } = require('./pvp');
let cartas = null;
const { abrir } = require('./guarda');
const { carregar, entrada, especieDe, nomeDe, STATS } = require('./motor-pvp');
const { projetar, finais } = require('./pvp-forca');
const { nomeDaPassiva, passivaDe } = require('./passivas');
const { Cartas } = require('./cartas');
const { Ritmo, CASAS, FOLGA_TREINADOR, horasAte, nivelEm, xpTotal } = require('./nucleo-xp');
const { lerFicha } = require('./nucleo-texto');
const { avaliarIvs, forca } = require('./nucleo-ficha');

const app = window.chrome.webview;
const mandar = (o) => app.postMessage(o);
const PADRAO = { avisosWindows: false, // os avisos aparecem no próprio programa; no Windows, só se você ligar
  aba: 'resumo', mercado: MERCADO_PADRAO, pvp: PVP_PADRAO };
const contasMap = new Map(); // id -> Conta
const nomes = new Map();
let cfg = null;
let vendas = null;
let historico = null;
let mercado = null;
// O programa guarda quem está atrás de cada oferta: o Sniper de cada conta ou a Central, nunca os dois
const posses = new Map(); let seqPosse = 0;
function pedirPosse(oferta, abreEm = 0) {
  return new Promise((r) => { const seq = ++seqPosse; const fim = (v) => { clearTimeout(t); posses.delete(seq); r(v); }; const t = setTimeout(() => fim(true), 2000); posses.set(seq, fim); mandar({ para: 'posse', seq, oferta: Number(oferta), abreEm: Math.max(0, Math.round(abreEm)) }); });
}
let pvp = null;
let teste = false;
const abertas = new Map(); // tela -> { pagina, visto }
const contas = () => [...contasMap.values()];
const ritmo = new Ritmo();
const rotulo = (id) => nomes.get(id) ?? `Conta ${id}`;
const C = () => cfg.get();

window.addEventListener('error', (e) => mandar({ para: 'erro', texto: `${e.message} ${e.filename}:${e.lineno}` }));
window.addEventListener('unhandledrejection', (e) => mandar({ para: 'erro', texto: String(e.reason?.stack ?? e.reason).slice(0, 600) }));

function iniciar(m) {
  window.__arquivos = m.arquivos ?? {};
  teste = !!window.__rapido;
  cfg = abrir('/dados/central.json', PADRAO);
  // quem vem da 1.3 tinha o mínimo antigo (4 pontos) sem ter escolhido: passa para o novo
  try { const v = JSON.parse(window.__arquivos['central.json'] ?? 'null')?.pvp; if (v && !v.cada && v.ganhoMin === 4) cfg.mudar((c) => { c.pvp.ganhoMin = PVP_PADRAO.ganhoMin; }); } catch { /* arquivo novo */ }
  vendas = new Vendas('/dados/vendas.txt');
  historico = new Historico('/dados/historico.json');
  pvp = new Pvp({ contas, config: () => C().pvp, arquivo: '/dados/pvp.json', rotulo, ...(teste ? { tempos: { folga: 300, conferirAuto: 3000 } } : {}) });
  mercado = new Mercado({ reservar: pedirPosse, contas, vendas, historico, config: () => C().mercado, arquivo: '/dados/carteira.json', rotulo, protegidos: (id) => new Set(pvp.info.get(id)?.time ?? []),
    ...(teste ? { tempos: { orb: 1500, gold: 1500, itens: 2000, geral: 4000, geralItens: 5000, vendas: 1200, folgaEspecie: 30, salvar: 3000, conferir: 1000, reconferir: 5000, historico: 3000 }, atrasoCompra: () => 20 } : {}) });
  pvp.horasDeCasa = (c, de, para) => { const r = ritmoDe(c); return { casa: r?.porHora ? horasAte(de, para, r.porHora) : null, hunt: r?.ativo ? horasAte(de, para, r.ativo) : null }; };
  pvp.precoPeca = (c, nome) => { const p = (m) => { const e = N.estimarItem(nome, mercado.vendas.itens, m, c.agoraServidor()); return e?.justo ? { justo: e.justo, n: e.n } : null; }; return { gold: p('gold'), orb: p('orb') }; };
  pvp.vendidas = () => [...vendas.porEspecie.keys()];
  cartas = new Cartas({ simulador: new Simulador(Math.max(1, Math.min(2, Math.floor((navigator.hardwareConcurrency || 2) / 2)))), arquivo: '/dados/notas.json' });
  mercado.on('mudou', atualizar);
  mercado.on('mudou', () => { for (const [id, a] of mercado.anuncios) pvp.anuncios.set(id, a.linhas); });
  mercado.on('aviso', (a) => avisar(a.texto, a.tipo));
  pvp.on('mudou', atualizar);
  pvp.on('aviso', (a) => { mercado.anotar(a.texto); avisar(a.texto, a.tipo); });
  mercado.iniciar();
  pvp.iniciar();
  setInterval(atualizar, 5000);
  // um resumo do que deu certo e do que falhou, para dar suporte sem adivinhar (sem dados de login nem de conversa)
  setInterval(() => mandar({ para: 'salvar', nome: 'diagnostico.json', texto: JSON.stringify({ em: new Date().toISOString(), perfil: contas().map((c) => c.formatoPerfil).find(Boolean) ?? null, itensComPreco: mercado.pisoItens.size, historico: { linhas: historico.linhas.length, compras: historico.linhas.filter((l) => l.lado === 'compra').length, amostra: mercado.amostra ?? null }, pausas: Object.fromEntries(mercado.pausas), contas: contas().map((c) => ({ nome: rotulo(c.id), conectada: c.conectada, nomesDeItens: c.catalogo.size, pedidos: c.contagem })) }, null, 1) }), teste ? 3000 : 60e3);
  atualizar();
}

function acertarContas(lista) {
  const ids = new Set(lista.map((c) => c.id));
  for (const [id, c] of contasMap) if (!ids.has(id)) { c.fechar(); contasMap.delete(id); }
  for (const { id, nome } of lista) {
    nomes.set(id, nome);
    if (contasMap.has(id)) continue;
    const c = new Conta(id, (msg) => mandar({ para: 'conta', id, texto: JSON.stringify(msg) }), teste ? { folgaMs: 40 } : {});
    c.on('estado', (e) => { ritmo.ver(id, e?.pokemons); atualizar(); });
    c.on('conexao', atualizar);
    c.on('eventos', (evs) => { for (const e of evs ?? []) if (e.k === 'marketComprado' && historico?.somarCompra(id, e)) atualizar(); });
    c.on('partida', (p) => pvp?.viuPartida(id, p));
    contasMap.set(id, c);
  }
}

function avisar(texto, tipo = 'info') {
  for (const t of abertas.keys()) mandar({ para: 'tela', tela: t, dados: { canal: 'aviso', dados: { texto, tipo } } });
  if (tipo !== 'info') { ultimoAviso = { texto, tipo, em: Date.now() }; const lendo = [...abertas.values()].some((x) => x.pagina === 'mercado' && x.sub === 'resumo' && x.visivel && Date.now() - x.visto < 6000); if (!lendo) novos++; ultimoResumo = ''; atualizar(); }
  if (C().avisosWindows) mandar({ para: 'aviso', titulo: 'Mercado', texto });
}

let relogio = null;
let ultimoResumo = '';
let novos = 0; // avisos que você ainda não viu no Resumo
let ultimoAviso = null;
function atualizar() {
  relogio ??= setTimeout(() => {
    relogio = null;
    if (!mercado) return;
    const agora = Date.now();
    for (const [t, x] of abertas) {
      if (agora - x.visto > 20e3) { abertas.delete(t); continue; } // janela fechada: a tela para de dar sinal
      mandar({ para: 'tela', tela: t, dados: { canal: 'estado', dados: estado(x) } });
    }
    const boas = [...mercado.achados.values()].filter((a) => a.analise.ok && !['perdeu', 'sem confirmação', 'comprado', 'fora dos limites'].includes(a.estado)).length;
    const n = mercado.ligadas().length;
    const auto = C().mercado.compraAuto ? ' · comprando' : '';
    const m = !n ? 'esperando o jogo…' : `${boas} ${boas === 1 ? 'boa compra' : 'boas compras'} agora${auto}`;
    const presos = contas().filter((c) => c.estado && (pvp.time(c) ?? []).some((x) => !x.luta)).map((c) => rotulo(c.id));
    const p = presos.length ? `${presos.join(', ')}: time desfalcado` : pvp.info.size ? `${pvp.info.size} de ${contas().length} contas lidas` : 'esperando o jogo…';
    if (ultimoResumo !== m + p) { ultimoResumo = m + p; mandar({ para: 'resumo', mercado: m, pvp: p, novos, aviso: ultimoAviso?.texto ?? null, avisoTipo: ultimoAviso?.tipo ?? null, avisoEm: ultimoAviso?.em ?? 0 }); }
  }, 300);
}

let especies = null;
function estado(x) {
  const c = C();
  especies ??= [...carregar().U.SPECIES.values()].filter((e) => e.id < 13000).map((e) => [e.id, e.n]).sort((a, b) => a[1].localeCompare(b[1]));
  const base = {
    contas: contas().map((k) => ({ id: k.id, nome: rotulo(k.id), conectada: k.conectada && !!k.estado, gold: k.estado?.gold ?? null, orbs: k.estado?.orbs ?? null })),
    cfg: { mercado: c.mercado, pvp: c.pvp, avisos: c.avisosWindows }, automatico: c.mercado.compraAuto || c.mercado.vendaAuto || c.pvp.ajusteAuto,
  };
  if (!x.temEspecies) { x.temEspecies = true; base.especies = especies; }
  if (x.pagina === 'pvp') {
    base.pvp = pvp.resumo();
    for (const k of base.pvp.contas) { const r = ritmoDe(contasMap.get(k.conta), 'medido', true); k.ritmo = r; k.treinador = contasMap.get(k.conta)?.estado?.level ?? null; }
    base.casas = CASAS;
    if (x.sub === 'comparar') base.pokemons = contas().filter((k) => k.estado).flatMap((k) => (k.estado.pokemons ?? []).map((p) => ({ conta: k.id, id: p.id, nome: p.nome ?? nomeDe(p.speciesId), nivel: p.level, potencia: p.potencia, shiny: !!p.shiny }))).sort((a, b) => b.nivel - a.nivel).slice(0, 200);
    return base;
  }
  base.mercado = mercado.resumo();
  if (x.sub === 'monitor' || x.sub === 'nivel') base.monitor = mercado.monitor();
  if (x.sub === 'resumo') base.historico = historico.resumo({ conta: x.conta, diarias: mercado.diarias(), cruzadas: mercado.cruzadas(), cambio: mercado.cambio() });
  if (x.sub === 'meus') base.meus = mercado.meusPokemons();
  return base;
}

// ---- Pedidos das telas ----
const numero = (v, min, max, padrao) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? Math.min(max, Math.max(min, Number(v))) : padrao);
const exige = (id) => { const c = contasMap.get(Number(id)); if (!c?.conectada || !c.estado) throw new Error('Essa conta não está conectada ao jogo agora.'); return c; };
const lerAnunciosDe = async (c) => { if (!mercado.anuncios.has(c.id)) await mercado.lerAnuncios(c).catch(() => {}); };

// Ritmo de XP de um Pokémon na casa: o medido na conta, ou a parte que a casa escolhida passa do XP da hunt
const xpDaHunt = new Map(); // conta -> { em, v }
function ritmoDe(c, casa = 'medido', soMedido = false) {
  if (!c) return null;
  const l = ritmo.de(c.id);
  const ativo = l.find((x) => x.id === c.estado?.activeId) ?? null;
  const nasCasas = l.filter((x) => x.id !== c.estado?.activeId);
  const daHunt = ativo?.porHora ?? xpDaHunt.get(c.id)?.v ?? null;
  const escolhida = CASAS.find((x) => x.id === casa);
  if (!escolhida && nasCasas.length) return { porHora: nasCasas[0].porHora, fonte: 'medido', ativo: daHunt };
  if (soMedido) return { porHora: null, fonte: null, ativo: daHunt };
  const k = escolhida ?? CASAS[0];
  return { porHora: daHunt ? daHunt * k.parte : null, fonte: daHunt ? 'estimado' : null, casa: k.nome, ativo: daHunt };
}
async function lerXpDaHunt(c) {
  if (Date.now() - (xpDaHunt.get(c.id)?.em ?? 0) < 600e3) return;
  const r = await c.hunts([]).catch(() => null);
  if (r?.atual?.xpH > 0) xpDaHunt.set(c.id, { em: Date.now(), v: r.atual.xpH });
}

// Ficha colada (ou um Pokémon seu) -> o formato do jogo, com o que faltou preenchido pelo meio e avisado
function fichaDe(x, qual) {
  if (x?.pokemonId) {
    const p = contasMap.get(Number(x.conta))?.estado?.pokemons?.find((y) => y.id === Number(x.pokemonId));
    if (!p) throw new Error(`${qual}: esse Pokémon não está mais na conta.`);
    return { ficha: p, avisos: [] };
  }
  let f;
  try { f = lerFicha(x?.texto); } catch (err) { throw new Error(`${qual}: ${err.message}`); }
  const especie = f.especie ?? [...carregar().U.SPECIES.values()].find((e) => e.n.toLowerCase() === String(f.nome).toLowerCase())?.id;
  if (!especie || !especieDe(especie)) throw new Error(`${qual}: não conheço ${f.nome ?? 'esse Pokémon'} ainda.`);
  const avisos = [];
  if (!f.ivs) avisos.push('sem os IVs: usei 16 em todos');
  if (!f.qualidade) avisos.push('sem a qualidade: usei 1,4');
  if (!f.potencia) avisos.push('sem a potência: usei P1');
  if (f.tmElemental && !f.zTipo) avisos.push('não entendi o tipo do Z-Move: fiz a conta sem ele');
  return { avisos, ficha: { speciesId: especie, nome: nomeDe(especie), level: f.nivel, quality: f.qualidade ?? 1.4, potencia: f.potencia ?? 1, shiny: !!f.shiny, nota: f.nota ?? 3.6, ivs: f.ivs ?? Object.fromEntries(STATS.map((k) => [k, 16])), refino: f.refinos ?? {}, refinoTotal: f.refino || 0, tmElemental: f.zTipo, tmAoe: !!f.tmAoe } };
}
// Dano em um minuto e quanto aguenta, os dois contra o mesmo alvo: serve quando a página do jogo não pode fazer a conta das hunts
function brutoDe(ficha, alvo) {
  const e = entrada(ficha); const s = carregar().U.statsOf(e, e.nivel);
  const f = forca(e, especieDe(e.especie), e.ivs, alvo);
  return { stats: s, dano: Math.round(f.fis + f.spe), resistencia: Math.round(s.hp * 12 * ((s.def + s.spDef) / 2) / alvo) };
}

// ---- Bonecos ----
// Os desenhos dos Pokémon vêm do site do jogo, pela página de uma conta, e ficam guardados: cada um é pedido uma vez só.
let bonecos = null;
const semBoneco = new Map(); // chave → quando falhou, para tentar de novo só depois
const chaveBoneco = (x) => `${Number(x.id)}${x.shiny ? 's' : ''}`;
async function lerBonecos(lista) {
  bonecos ??= abrir('/dados/bonecos.json', {});
  const l = (Array.isArray(lista) ? lista : []).filter((x) => Number(x?.id) > 0).slice(0, 80);
  const faltam = l.filter((x) => !bonecos.get()[chaveBoneco(x)] && Date.now() - (semBoneco.get(chaveBoneco(x)) ?? 0) > 10 * 60e3);
  const c = faltam.length ? contas().find((x) => x.estado && x.conectada) : null;
  for (let i = 0; c && i < faltam.length; i += 20) {
    const lote = faltam.slice(i, i + 20);
    for (const x of lote) semBoneco.set(chaveBoneco(x), Date.now());
    const r = await c.bonecos(lote).catch((err) => { console.warn('bonecos:', err.message); return null; });
    if (!r) break;
    for (const [k, v] of Object.entries(r)) if (typeof v === 'string' && v.startsWith('data:image/png;base64,') && v.length < 60e3) { bonecos.get()[k] = v; semBoneco.delete(k); }
    const ks = Object.keys(bonecos.get());
    for (const k of ks.slice(0, Math.max(0, ks.length - 900))) delete bonecos.get()[k];
    bonecos.set(bonecos.get());
  }
  return Object.fromEntries(l.map((x) => [chaveBoneco(x), bonecos.get()[chaveBoneco(x)] ?? null]));
}

// Quanto tempo ele leva para upar caçando: a hunt que mais dá XP a ele no nível de hoje, no meio do caminho e perto do fim, pelas contas do módulo Hunt
async function horasNaHunt(c, ficha, vira) {
  const e = entrada(ficha);
  if (!c?.estado || !e || vira.nivel <= e.nivel) return null;
  const U = carregar().U;
  const pontos = [0, 0.5, 0.9].map((k) => Math.max(1, Math.round(e.nivel * (vira.nivel / e.nivel) ** k)));
  const passos = [];
  for (const [i, nivel] of pontos.entries()) {
    const x = { ...(i ? vira : e), nivel };
    const s = U.statsOf(x, nivel);
    const r = await c.hunts([{ speciesId: x.especie, nome: nomeDe(x.especie), level: nivel, ivs: ficha.ivs, stats: s, maxHp: Math.max(24, Math.round(s.hp * 12)), tmElemental: ficha.tmElemental ?? null, tmAoe: !!ficha.tmAoe }]);
    const h = r?.lista?.[0]?.xp?.[0];
    if (!(h?.xpH > 0)) return null;
    passos.push(h);
  }
  const cortes = [e.nivel, pontos[1], pontos[2], vira.nivel];
  let horas = 0;
  passos.forEach((h, i) => { horas += Math.max(0, xpTotal(cortes[i + 1]) - xpTotal(cortes[i])) / h.xpH; });
  return { horas, hunt: passos[2].nome, comeca: passos[0].nome };
}

// Os Pokémon da conta, e os do time que estão presos num anúncio
const fichasDa = (c) => new Map([...(pvp.time(c) ?? []).filter((x) => x.ficha).map((x) => [x.id, x.ficha]), ...(c.estado.pokemons ?? []).map((p) => [p.id, p])]);
const paraCarta = (f, extra = {}) => ({ id: f.id ?? null, nome: f.nome ?? nomeDe(f.speciesId), notaJogo: f.nota ?? null, entrada: entrada(f), ...extra });
const cartasDoRival = async (g) => cartas.fazer(g.entradas.map((e, i) => ({ id: i, casa: pvp.casasDoGrupo(g).casas[i], entrada: e })));

const ACOES = {
  notas: ({ l }) => cartas.notas((Array.isArray(l) ? l : []).slice(0, 40)),
  cartasLista: ({ id }) => [...fichasDa(exige(id)).values()].filter((f) => entrada(f)).map((f) => ({ id: f.id, nivel: f.level })).sort((a, b) => b.nivel - a.nivel).slice(0, 600),
  cartas: ({ id, ids }) => { const m = fichasDa(exige(id)); return cartas.fazer((Array.isArray(ids) ? ids : []).slice(0, 40).map((x) => m.get(x)).filter(Boolean).map((f) => paraCarta(f))); },
  acharJogador: async ({ id, nick }) => pvp.acharJogador(exige(id), nick),
  // Quanto o nível de hoje pesa para um Pokémon seu, contra quem você enfrenta
  nivelDaCarta: async ({ id, pokemon }) => { const c = exige(id); const f = fichasDa(c).get(pokemon); if (!f) throw new Error('Não achei esse Pokémon na conta.'); return pvp.nivelDe(c, entrada(f)); },
  rivalTime: async ({ id, nick }) => { const g = pvp.grupoDe(Number(id), String(nick)); if (!g) throw new Error('Não tenho mais o time desse adversário guardado.'); const k = pvp.casasDoGrupo(g); return { cartas: await cartasDoRival(g), casas: k.casas, casasReais: k.real, procurado: g.procurado ?? null }; },
  verRival: async ({ id, nick }) => {
    const c = exige(id);
    await lerAnunciosDe(c);
    const { grupo, chave, ...r } = await pvp.verRival(c, String(nick));
    const m = fichasDa(c);
    const minhas = new Map((await cartas.fazer(r.formacao.map((x) => m.get(x.id)).filter(Boolean).map((f) => paraCarta(f)))).map((x) => [x.id, x]));
    const k = pvp.casasDoGrupo(grupo);
    return { ...r, time: await cartasDoRival(grupo), casas: k.casas, casasReais: k.real, procurado: grupo.procurado ?? null, formacao: r.formacao.map((x) => ({ ...x, carta: minhas.get(x.id) ?? null })) };
  },
  zmoves: async ({ id, nick }) => { const c = exige(id); await lerAnunciosDe(c); return pvp.verZmoves(c, nick ? String(nick) : null); },
  torneio: async ({ id, modo }) => pvp.timeDeTorneio(exige(id), String(modo)),
  verIdeal: async ({ id }) => { const c = exige(id); await lerAnunciosDe(c); return pvp.verIdeal(c); },
  bonecos: ({ l }) => lerBonecos(l),
  comparar: async ({ id, a, b }) => {
    const fs = [fichaDe(a, 'Pokémon A'), fichaDe(b, 'Pokémon B')];
    const c = contasMap.get(Number(id))?.estado ? contasMap.get(Number(id)) : contas().find((x) => x.estado) ?? null;
    if (c) await lerAnunciosDe(c);
    const pvpR = await pvp.compararPvp(c, fs[0].ficha, fs[1].ficha);
    const def = fs.map((x) => { const s = carregar().U.statsOf(entrada(x.ficha), x.ficha.level); return (s.def + s.spDef) / 2; });
    const alvo = Math.max(1, (def[0] + def[1]) / 2);
    const brutos = fs.map((x) => brutoDe(x.ficha, alvo));
    let hunts = null;
    if (c) {
      const pk = fs.map((x, i) => ({ speciesId: x.ficha.speciesId, nome: x.ficha.nome, level: x.ficha.level, ivs: x.ficha.ivs, stats: brutos[i].stats, maxHp: Math.max(24, Math.round(brutos[i].stats.hp * 12)), tmElemental: x.ficha.tmElemental ?? null, tmAoe: !!x.ficha.tmAoe }));
      hunts = await c.hunts(pk).catch((err) => { console.warn('hunts:', err.message); return null; });
      for (const x of fs) await mercado.garantirEspecie(c, Number(x.ficha.speciesId), 1).catch(() => {});
    }
    return { conta: c?.id ?? null, pvp: pvpR, hunts, lados: fs.map((x, i) => ({ nome: x.ficha.nome, ficha: { ...x.ficha }, avisos: x.avisos, stats: brutos[i].stats, dano: brutos[i].dano, resistencia: brutos[i].resistencia, ivs: avaliarIvs(x.ficha), preco: mercado.precosDe(x.ficha) })) };
  },
  pvpForca: async ({ id }) => { const c = exige(id); await lerAnunciosDe(c); await lerXpDaHunt(c); return pvp.medirForca(c, { porHora: ritmoDe(c)?.porHora ?? null }); },
  pvpUsarTime: ({ id }) => {
    const c = exige(id);
    const f = pvp.forcaDe(c);
    if (!f?.melhorTime?.time || f.velha) throw new Error('Meça a força de novo antes de usar esse time.');
    return pvp.aplicar(c, Object.fromEntries(f.melhorTime.time.map((x) => [x.id, x.casa])), f.melhorTime.time.map((x) => x.id));
  },
  sinal: (d, x) => { x.pagina = d.pagina; x.sub = d.sub; x.conta = Number(d.conta) || 0; x.visivel = d.visivel !== false; if (d.sub === 'resumo' && x.visivel && novos) { novos = 0; ultimoResumo = ''; } },
  especies: () => especies,
  avisos: ({ on }) => cfg.mudar((c) => { c.avisosWindows = !!on; }) && undefined,
  parar: () => { cfg.mudar((c) => { c.mercado.compraAuto = false; c.mercado.vendaAuto = false; c.pvp.ajusteAuto = false; }); mercado.anotar('Tudo que é automático na Central e no PvP foi desligado.'); },
  mercadoCfg: (p) => {
    cfg.mudar((c) => {
      const m = c.mercado;
      for (const k of ['analise', 'compraAuto', 'vendaAuto', 'pokemon', 'itens', 'pedras', 'venderGemas']) if (typeof p[k] === 'boolean') m[k] = p[k];
      if (p.conta) m.contas[p.conta] = !!p.participa;
      if (['alta', 'media'].includes(p.confiancaMin)) m.confiancaMin = p.confiancaMin;
      m.margemMin = numero(p.margemMin, 5, 500, m.margemMin);
      m.diasAnuncio = Math.round(numero(p.diasAnuncio, 1, 30, m.diasAnuncio));
      m.baixarHoras = numero(p.baixarHoras, 1, 240, m.baixarHoras);
      m.baixarPct = numero(p.baixarPct, 1, 50, m.baixarPct);
      m.margemSaida = numero(p.margemSaida, 0, 100, m.margemSaida);
      for (const moeda of ['gold', 'orb']) if (p.lucroMin?.[moeda] !== undefined) (m.lucroMin ??= {})[moeda] = Math.round(numero(p.lucroMin[moeda], 0, 1e13, 0));
      for (const moeda of ['gold', 'orb']) for (const k of ['porCompra', 'porDia', 'reserva']) if (p.lim?.[moeda]?.[k] !== undefined) m.lim[moeda][k] = Math.round(numero(p.lim[moeda][k], 0, 1e13, m.lim[moeda][k]));
    });
  },
  retomar: ({ id }) => mercado.retomar(Number(id)),
  guardar: ({ uid, on }) => mercado.guardar(String(uid), on),
  comprar: ({ id, uso }) => { const a = mercado.acharOferta(Number(id)); if (a) a.uso = uso === 'time' ? 'time' : undefined; return a ? mercado.comprar(a) : { ok: false, motivo: 'Essa oferta já saiu da lista.' }; },
  pesquisar: (p) => mercado.pesquisar({ especie: Number(p.especie), moeda: ['gold', 'orb'].includes(p.moeda) ? p.moeda : '', nivelMin: p.nivelMin, notaMin: p.notaMin, soShiny: !!p.soShiny, soP5: !!p.soP5 }),
  precificar: (p) => mercado.precificar(p),
  nivelDe: ({ especie }) => mercado.nivelDe(Number(especie)),
  avaliarMeus: () => mercado.avaliarMeus(),
  anunciar: ({ id, pokemonId, preco, moeda, dias }) => {
    const c = exige(id);
    preco = Math.floor(Number(preco));
    if (!(preco >= 2) || !['gold', 'orb'].includes(moeda)) return { ok: false, motivo: 'Preço inválido.' };
    return mercado.anunciar(c, { tipo: 'pokemon', pokemonId: Number(pokemonId), preco, moeda, dias: Math.round(numero(dias, 1, 30, 2)) });
  },
  mudarPreco: ({ id, anuncio, preco }) => {
    const c = exige(id);
    const l = mercado.anuncios.get(c.id)?.linhas.find((x) => x.id === anuncio);
    preco = Math.floor(Number(preco));
    return !l || !(preco >= 2) ? { ok: false, motivo: 'Preço inválido ou anúncio que já saiu.' } : mercado.mudarPreco(c, l, preco);
  },
  cancelar: async ({ id, anuncio }) => { const r = await mercado.cancelar(exige(id), Number(anuncio)); if (r.ok) pvp.lidoEm.delete(Number(id)); return r; },
  lerAnuncios: async () => { for (const c of mercado.ligadas()) await mercado.lerAnuncios(c); },
  pvpCfg: (p) => { cfg.mudar((c) => { if (typeof p.ajusteAuto === 'boolean') c.pvp.ajusteAuto = p.ajusteAuto; c.pvp.ganhoMin = numero(p.ganhoMin, 1, 50, c.pvp.ganhoMin); if (['min', 'partidas'].includes(p.cada?.modo)) c.pvp.cada = { modo: p.cada.modo, n: Math.round(numero(p.cada.n, p.cada.modo === 'min' ? 5 : 3, 500, 15)) }; }); },
  pvpLer: async ({ id }) => { const c = exige(id); await mercado.lerAnuncios(c).catch(() => {}); await pvp.coletar(c); },
  pvpAnalisar: async ({ id }) => {
    const c = exige(id);
    await lerAnunciosDe(c);
    const r = await pvp.analisar(c);
    pvp.estudarRivais(c).catch((err) => console.warn('rivais:', err.message)); // segue sozinho, a tela vai mostrando
    return r;
  },
  pvpAplicar: ({ id, casas }) => pvp.aplicar(exige(id), Object.fromEntries(Object.entries(casas ?? {}).map(([k, v]) => [k, Number(v)]))),
  pvpTestar: async ({ id, oferta }) => { const a = mercado.acharOferta(Number(oferta)); if (!a?.ficha) throw new Error('Essa oferta já saiu da lista.'); const c = exige(id); await lerAnunciosDe(c); return pvp.testar(c, a.ficha); },
  // Procura no mercado quem melhoraria o time: prontos para lutar e os que ainda precisam evoluir ou upar
  pvpReforcos: async (p) => {
    const c = exige(p.id);
    await lerAnunciosDe(c);
    const luta = pvp.time(c)?.filter((x) => x.luta && x.entrada) ?? [];
    if (!luta.length) throw new Error('Preciso primeiro ler seu time de PvP nesta conta.');
    const minimo = Number(pvp.info.get(c.id)?.regras?.nivelMin) || 150;
    const max = { gold: Math.floor(numero(p.maxGold, 0, 1e13, 0)), orb: Math.floor(numero(p.maxOrb, 0, 1e7, 0)) };
    const pot = Math.round(numero(p.potenciaMin, 1, 5, 1));
    const shiny = !!p.soShiny; const p5 = !!p.soP5 || pot === 5;
    const nivelMin = Math.round(numero(p.nivelMin, minimo, 200000, minimo));
    const moedas = ['gold', 'orb'].filter((m) => max[m] >= 2 && !(shiny && m === 'gold')); // shiny só é vendido em gemas
    if (!moedas.length) throw new Error(shiny && max.gold ? 'Shiny só é vendido em gemas. Diga até quantas gemas você paga.' : 'Diga quanto você aceita pagar.');
    const treinador = Number(c.estado.level) || 0;
    const teto = treinador ? treinador + FOLGA_TREINADOR : 1e6;
    const passiva = !!p.soPassiva;
    const tipo = typeof p.tipo === 'string' && /^[A-Z]{3,9}$/.test(p.tipo) ? p.tipo : null;
    const temPassiva = (id) => (!passiva || !!passivaDe(id)) && (!tipo || !!especieDe(id)?.t.includes(tipo));
    const poucos = passiva || !!tipo; // filtro que o jogo não faz: lê mais páginas e escolhe aqui
    const serve = (f) => !(shiny && !f.shiny) && !(p5 && Number(f.potencia) < 5) && Number(f.potencia ?? 1) >= pot;
    const comuns = { ...(shiny ? { soShiny: true } : {}), ...(p5 ? { soP5: true } : {}), ...(pot > 1 && !p5 ? { potenciaMin: String(pot) } : {}) };
    const modo = ['pronto', 'potencial'].includes(p.modo) ? p.modo : 'tudo';
    const consultas = [];
    for (const moeda of moedas) {
      if (modo !== 'potencial') for (const ordem of ['recentes', 'baratos']) for (let pagina = 0; pagina < (poucos ? 6 : 3); pagina++) consultas.push({ moeda, maximo: max[moeda], pagina, filtros: { ...comuns, ordem, nivelMin: String(nivelMin) }, vale: (f) => serve(f) && temPassiva(f.speciesId) && f.level >= nivelMin && f.level <= teto });
      if (modo !== 'pronto') {
        // sem filtro seu, "potencial" quer dizer nascer melhor que o comum: P4 ou P5, ou shiny
        const jeitos = pot > 1 || shiny || p5 || poucos ? [comuns] : [{ potenciaMin: '4' }, ...(moeda === 'orb' ? [{ soShiny: true }] : [])];
        for (const extra of jeitos) for (const ordem of ['recentes', 'baratos']) for (let pagina = 0; pagina < (poucos ? 5 : 2); pagina++) consultas.push({ moeda, maximo: max[moeda], pagina, potencial: true, filtros: { ...extra, ordem }, vale: (f) => serve(f) && (temPassiva(f.speciesId) || finais(f.speciesId).some(temPassiva)) });
      }
    }
    const achadas = await mercado.procurarOfertas(consultas);
    await lerXpDaHunt(c);
    const r = ritmoDe(c, p.casa);
    const horas = numero(p.dias, 0.1, 90, 7) * 24;
    const maisFraco = Math.min(...luta.map((x) => x.entrada.nivel));
    const cands = [];
    for (const { l, potencial } of achadas) {
      const e = entrada(l.ficha);
      if (!e) continue;
      if (!potencial) { cands.push({ id: l.id, l, versoes: [e] }); continue; }
      const alvo = Math.floor(Math.min(teto, r?.porHora ? nivelEm(e.nivel, horas, r.porHora) : Math.max(e.nivel, maisFraco)));
      if (alvo < minimo) continue; // nem no prazo ele entra no Ranqueado
      const versoes = projetar(e, alvo).filter((v) => temPassiva(v.especie));
      if (!versoes.length) continue;
      if (versoes.every((v) => v.especie === e.especie && v.nivel <= e.nivel * 1.02)) continue; // não tem para onde crescer
      cands.push({ id: `p${l.id}`, l, potencial: true, versoes, horas: r?.porHora ? horasAte(e.nivel, alvo, r.porHora) : null });
    }
    const base = { testadas: cands.length, ritmo: r, teto: treinador ? teto : null, dias: horas / 24, tabela: [], meus: [] };
    if (!cands.length) return base;
    const t = await pvp.reforcos(c, cands.slice(0, 260));
    const por = new Map(cands.map((o) => [o.id, o]));
    const caca = new Map();
    for (const x of t.melhores) if (x.potencial) { const h = await horasNaHunt(c, por.get(x.oferta).l.ficha, x.vira).catch((err) => { console.warn('tempo na hunt:', err.message); return null; }); if (h) caca.set(x.oferta, h); }
    return { ...base, atual: t.atual, notaTime: t.notaTime, meus: t.meus, tabela: t.melhores.map((x) => { const o = por.get(x.oferta); return { ...mercado.paraTabela(o.l), reforco: { potencial: x.potencial, sai: x.sai, chance: x.chance, ganho: x.media, margem: x.margem, nota: x.nota, notaTime: x.notaTime, horas: o.horas ?? null, hunt: caca.get(x.oferta) ?? null, especie: x.vira.especie, passiva: nomeDaPassiva(x.vira.especie), evolui: x.vira.especie !== entrada(o.l.ficha).especie ? nomeDe(x.vira.especie) : null, nivel: x.vira.nivel } }; }) };
  },
};
const FRASES = { 'sem-conexao': 'A conta não está conectada ao jogo agora.', 'sem-resposta': 'O jogo não respondeu. Tente de novo em alguns segundos.', ritmo: 'Muitos pedidos seguidos. Espere um minuto.', fechada: 'A conta foi desligada.' };

async function daTela(t, m) {
  const x = abertas.get(t) ?? { visto: 0 };
  x.visto = Date.now();
  abertas.set(t, x);
  if (m.nova) x.temEspecies = false;
  const r = { canal: 'resposta', pedido: m.pedido };
  if (!mercado || !Object.hasOwn(ACOES, m.acao)) r.erro = mercado ? 'pedido desconhecido' : 'Ainda abrindo. Espere alguns segundos.';
  else try { r.r = await ACOES[m.acao](m.dados ?? {}, x); } catch (err) { r.erro = FRASES[err.codigo] ?? err.message; }
  mandar({ para: 'tela', tela: t, dados: JSON.parse(JSON.stringify(r)) });
  atualizar();
}

app.addEventListener('message', (e) => {
  const m = e.data;
  if (m.de === 'inicio') { if (!mercado) iniciar(m); }
  else if (m.de === 'contas') { if (mercado) acertarContas(m.contas); }
  else if (m.de === 'posse') { posses.get(m.seq)?.(m.ok !== false); }
  else if (m.de === 'conta') contasMap.get(m.id)?.receber(m.m);
  else if (m.de === 'tela') daTela(m.tela, m.m);
});
mandar({ para: 'pronto' });
