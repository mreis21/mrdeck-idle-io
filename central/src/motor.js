// O motor do MRdeck, numa página escondida do programa: guarda os dados, faz as contas e responde às telas.
// O que ele sabe das contas chega pela página do jogo (escuta-pagina.js), que ouve o que o próprio jogo recebe. O que sai daqui para o jogo
// são só consultas às listas que qualquer jogador vê, quando você abre o Ranking ou pede para olhar o RMT. Nada aqui joga por você.
const { Vendas } = require('./vendas');
const { Historico } = require('./historico');
const { Precos } = require('./precos');
const { Contas, doTexto } = require('./contas');
const { Escuta } = require('./escuta');
const { parecePlanilha } = require('./importar');
const { Pvp, Simulador } = require('./pvp');
const { Cartas } = require('./cartas');
const { Ofertas } = require('./ofertas');
const { Revezar } = require('./revezar');
const { Consultas } = require('./consultas');
const { Ranking } = require('./ranking');
const { Figuras } = require('./figuras');
const { Coleta } = require('./coleta');
const Tracker = require('./tracker');
const Planos = require('./planos');
const Rotina = require('./rotina');
const Buscas = require('./buscas');
const { abrir } = require('./guarda');
const { carregar, entrada, especieDe, nomeDe } = require('./motor-pvp');
const { avaliarIvs, forca } = require('./nucleo-ficha');
const { passivaDe, nomeDaPassiva } = require('./passivas');
const { FOLGA_TREINADOR, Ritmo } = require('./nucleo-xp');
const { Partidas } = require('./partidas');
const { Melhores } = require('./melhores');
const { Ranqueado } = require('./ranqueado');
const { Guia } = require('./guia');
const N = require('./nucleo-mercado');
const J = require('./nota-jogo');

const app = window.chrome.webview;
const mandar = (o) => app.postMessage(o);
let contas = null; let vendas = null; let historico = null; let precos = null; let pvp = null; let cartas = null; let ofertas = null; let revezar = null; let consultas = null; let ranking = null; let coleta = null; let partidas = null; let melhores = null; let cfg = null; let bonecos = null; let siteErro = null; let figuras = null; let ranqueado = null; let guia = null; let colunas = null; const site = { ligado: false, em: null, erro: null, indo: false };
const TIPOS_JOGO = ['FIRE', 'WATER', 'GRASS', 'ELECTRIC', 'NORMAL', 'ICE', 'FIGHTING', 'POISON', 'GROUND', 'FLYING', 'PSYCHIC', 'BUG', 'ROCK', 'GHOST', 'DRAGON', 'DARK', 'STEEL', 'FAIRY'];
const telas = new Map(); // tela -> { pagina, sub, conta, visto }
const escutas = new Map(); // conta -> Escuta
const ritmo = new Ritmo();
const escalado = new Map(); // conta -> o time como o jogo diz, com quem está anunciado e saiu da bolsa
const anuncios = new Map(); // conta -> os seus anúncios, quando você abre "Meus anúncios" no jogo
const PADRAO = { margem: 20, limGold: 50e6, limOrb: 20, itens: {}, sniper: null, noRadar: {}, horaPvp: true, avisoMercado: true, avisosWindows: true, preco: 'meu' };

window.addEventListener('error', (e) => mandar({ para: 'erro', texto: `${e.message} ${e.filename}:${e.lineno}` }));
window.addEventListener('unhandledrejection', (e) => mandar({ para: 'erro', texto: String(e.reason?.stack ?? e.reason).slice(0, 600) }));
const ler = (nome) => { try { return JSON.parse(window.__arquivos[nome] ?? 'null'); } catch { return null; } };
const numero = (v, min, max, padrao) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? Math.min(max, Math.max(min, Number(v))) : padrao);

function iniciar(m) {
  window.__arquivos = m.arquivos ?? {};
  const nomes = (ler('diagnostico.json')?.contas ?? []).map((c) => c?.nome).filter((n) => typeof n === 'string' && n.trim());
  const velha = ler('central.json')?.mercado;
  cfg = abrir('/dados/ajustes.json', { ...PADRAO, ...(velha ? { limGold: velha.lim?.gold?.porCompra ?? PADRAO.limGold, limOrb: velha.lim?.orb?.porCompra ?? PADRAO.limOrb, margem: velha.margemMin ?? PADRAO.margem } : {}) });
  if (!cfg.get().meiaHora) cfg.mudar((c) => { c.meiaHora = true; c.horaPvp = true; }); // agora confere de 30 em 30 minutos, com as suas partidas: começa ligado
  contas = new Contas('/dados/minhas-contas.json', nomes);
  partidas = new Partidas('/dados/partidas.json');
  // as regras que estavam no Sniper viram a lista do que pôr no Radar do RMT do próprio jogo
  if (!cfg.get().sniper && Array.isArray(m.sniper)) cfg.mudar((c) => { c.sniper = Buscas.deRegras(m.sniper); });
  vendas = new Vendas('/dados/vendas.txt');
  historico = new Historico('/dados/historico.json');
  precos = new Precos({ vendas, historico, arquivo: '/dados/carteira.json', config: () => cfg.get() });
  ofertas = new Ofertas({ precos, vendas });
  pvp = new Pvp({ contas: () => contas.todas(), infoDe: (id) => contas.info(id), arquivo: '/dados/posicoes.json', partidas });
  pvp.horasDeCasa = (c, de, para) => { const h = require('./nucleo-xp').horasAte(de, para, xpHora(c.id)); return h === null ? null : { casa: h, hunt: null }; };
  pvp.precoPeca = (_c, nome) => { const p = (md) => { const e = N.estimarItem(nome, vendas.itens, md, precos.agora()); return e.justo ? { justo: e.justo, n: e.n } : null; }; return { gold: p('gold'), orb: p('orb') }; };
  // as notas guardadas pelo MRdeck antigo foram medidas com as regras de antes de 27/12/2026
  cartas = new Cartas({ simulador: new Simulador(Math.max(1, Math.min(2, Math.floor((navigator.hardwareConcurrency || 2) / 2)))), arquivo: '/dados/notas3.json' });
  revezar = new Revezar({ contas, arquivo: '/dados/revezar.json', plano: planoGuardado, temPedra: temItem, doTime: (id) => new Set(contas.achar(id)?.time ?? []), aoMudar: atualizar });
  consultas = new Consultas({ contas: () => [...escutas.values()].filter((e) => e.conectada), ...(window.__rapido ? { entre: 20, janela: 90e3 } : {}) });
  ranking = new Ranking({ arquivo: '/dados/ranking.json', consultas, meus: meusNicks, aoVender: (l) => paraOfertas(l), aoMudar: atualizar, gravarEm: window.__rapido ? 0 : 180e3 });
  coleta = new Coleta({ consultas, cfg, aoChegar: chegaramVendas });
  precos.anuncios = (e) => ranking.anunciosDe(e); precos.todosAnuncios = () => ranking.todosAnuncios();
  figuras = new Figuras({ arquivo: '/dados/figuras.json', pedir: async (l) => { const e = [...escutas.values()].find((y) => y.conectada); return e ? e.figuras(l).catch(() => null) : null; } });
  melhores = new Melhores({ ofertas, config: () => cfg.get(), consultar: (q) => consultas.lista(q, true), receber: daVitrine, avisar: (t) => avisar(t, 'compra'), aoMudar: atualizar, testar: (id, f) => pvp.testar(viva(id), f, true),
    contas: () => contas.visiveis().filter((c) => contas.viva(c.id).conectada).map((c) => { const v = contas.viva(c.id); return { id: c.id, nome: c.nome, nivel: v.estado.level ?? null, gold: v.estado.gold ?? 0, orbs: v.estado.orbs ?? 0, time: (pvp.time(v) ?? []).map((x) => x.ficha), assinatura: pvp.assinatura(v) }; }) });
  // o Ranqueado para o site: só no programa de quem envia o site
  const principal = () => { const l = contas.visiveis().map((c) => contas.viva(c.id).estado).filter((e) => e.nick).sort((a, b) => (b.level ?? 0) - (a.level ?? 0)); return l[0]?.nick ?? null; };
  ranqueado = new Ranqueado({ arquivo: '/dados/ranqueado.json', consultas, eu: principal, ...(window.__rapido ? { entre: 300, gravarEm: 0 } : {}) });
  guia = new Guia({ arquivo: '/dados/guia-comps.json', base: require('../site-time/guia-base.json').guia, ranqueado, elenco: () => colunas });
  pvp.on('mudou', atualizar);
  precos.on('mudou', atualizar);
  setInterval(() => { vendas.salvar(); historico.salvar(); }, 60e3);
  setInterval(atualizar, 15e3);
  setInterval(deHoraEmHora, window.__rapido ? 1500 : 30e3);
  setInterval(() => melhores.vez().catch((e) => console.error('mercado:', e)), window.__rapido ? 1500 : 20e3);
  setInterval(() => coleta.vez(() => !ranking.leitura && [...escutas.values()].some((e) => e.conectada)).catch((e) => { if (!/consultas|respondeu|caiu|Feche|Abra/.test(e.message)) console.error('vendas:', e); }), window.__rapido ? 1500 : 60e3);
  setInterval(() => vezDoSite().catch((e) => console.error('site:', e)), window.__rapido ? 1500 : 60e3);
  setInterval(() => ranqueado.vez(() => site.ligado && !ranking.leitura && !(window.__rapido && ranqueado.lidos().jogadores >= 8) && [...escutas.values()].some((e) => e.conectada)).catch((e) => console.error('ranqueado:', e.message)), window.__rapido ? 400 : 15e3);
  if (!window.__rapido) setInterval(() => guia.vez(() => site.ligado && !pvp.ocupado && !site.indo).catch((e) => console.error('guia:', e.message)), 60e3);
  setInterval(() => { ultimoResumo = ''; atualizar(); }, 60e3); // sinal de vida para o programa
  if (Array.isArray(m.contas)) ligarContas(m.contas);
  atualizar();
}

const meusNicks = () => contas.visiveis().map((c) => contas.viva(c.id).estado.nick ?? c.nick ?? c.nome).filter(Boolean);
// Um anúncio visto numa consulta também entra no "Vale a pena?"
const paraOfertas = (l) => ofertas.receber(null, l.filter((x) => x.anuncio && !x.meu).map((x) => ({ id: x.anuncio.id, preco: x.anuncio.preco, moeda: x.anuncio.moeda, vendedor: x.dono, pokemonId: x.id, ficha: x })), () => null);

// Uma página da vitrine: entra no Ranking e no "Vale a pena?"
function daVitrine(linhas, lista) { for (const y of linhas) ranking.ver(lista === 'shiny' ? { ...y, shiny: true } : y, y.dono, { anuncio: y.anuncio, lista }); paraOfertas(linhas); }
// As últimas partidas da conta, do tracker. Sem elas o treino continua com os times montados.
async function lerPartidas(c) { if (Date.now() - (partidas.de(c.id).em ?? 0) < (window.__rapido ? 1000 : 5 * 60e3)) return 0; const nick = c.estado.nick ?? contas.achar(c.id)?.nick; if (!nick) return 0; try { return partidas.receber(c.id, await Tracker.partidasDe(consultas, nick)); } catch (e) { console.error('partidas:', e.message); return 0; } }

// ---- As contas abertas no programa ----
function ligarContas(l) {
  if (!contas.ligar(l)) return;
  const abertas = new Set(l.map((x) => contas.daqui(x.id)).filter(Boolean));
  for (const [id, e] of escutas) if (!abertas.has(id)) { e.fechar(); contas.caiu(id); escutas.delete(id); }
  for (const id of abertas) if (!escutas.has(id)) escutas.set(id, novaEscuta(id));
  atualizar();
}
function novaEscuta(id) {
  const e = new Escuta(id, (texto) => mandar({ para: 'conta', id: contas.noPrograma(id), texto }));
  e.on('conexao', (on) => { if (!on) contas.caiu(id); atualizar(); });
  e.on('estado', (x) => {
    const antes = contas.viva(id).conectada ? evoluiveis.get(id) : null;
    contas.aoVivo(id, x); ritmo.ver(id, (x.pokemons ?? []).filter((p) => p.slot != null || (x.casas ?? []).some((k) => k.postos.includes(p.id))));
    if (!contas.achar(id).time.length || contas.achar(id).palpite) palpiteDoTime(id);
    avisarEvolucoes(id, antes);
    atualizar();
  });
  e.on('pvp', (m) => { escalado.set(id, (m.time ?? []).map(Number)); if (contas.timeDoJogo(id, m.time, m.casas, { palpite: false })) pvp.largarFundo(id); atualizar(); });
  e.on('mercado', (m) => doMercado(id, e, m));
  e.on('eventos', (l) => {
    for (const x of l) {
      if (x.k === 'marketComprado') { const o = ofertas.achar(x.id); if (historico.somarCompra(id, { ...x, nome: o?.nome, descricao: x.descricao ?? o?.nome, pid: o?.ficha?.id ?? null, nivel: o?.ficha?.level ?? null })) atualizar(); }
      if (x.k === 'evolucao') avisar(`${contas.rotulo(id)}: ${x.de} evoluiu para ${x.nome}.`, 'equipe', false);
    }
  });
  return e;
}
// O que você abriu no RMT do jogo
function doMercado(id, e, m) {
  const c = contas.viva(id);
  if (m.aba === 'historicoGlobal') { ranking?.vendidos(m.linhas); if (vendas.somar(m.linhas)) precos.mudou(); } else if (m.aba === 'historico') { if (historico.somar(id, c.estado.nick, m.linhas, e.regras)) atualizar(); } else if (m.aba === 'vitrine' || m.aba === 'item') {
    if (ofertas.receber(id, m.linhas, (x) => e.catalogo.get(Number(x)) ?? null)) atualizar();
  } else if (m.aba === 'meus') { anuncios.set(id, (m.linhas ?? []).filter((l) => l.estado === 'aberto')); atualizar(); }
}
// Enquanto o jogo não mostra o seu time de PvP, os cinco mais fortes que podem lutar, nos lugares naturais deles. Sobe quem ficou mais forte.
function palpiteDoTime(id) {
  const v = contas.viva(id); const teto = Number(v.estado.level) > 0 ? v.estado.level + FOLGA_TREINADOR : Infinity;
  const l = v.estado.pokemons.filter((p) => p.level >= 150 && (p.starter || p.level <= teto) && entrada(p)).sort((a, b) => (J.poderDe(b) ?? 0) - (J.poderDe(a) ?? 0)).slice(0, 5);
  if (l.length < 3) return;
  const antes = contas.achar(id).time; if (antes.length === l.length && l.every((p) => antes.includes(p.id))) return;
  const { T, U } = carregar(); const k = T.posicionar(l.map(() => null), l.map((p) => U.baseStats(entrada(p))));
  contas.timeDoJogo(id, l.map((p) => p.id), Object.fromEntries(l.map((p, i) => [p.id, k[i]])), { palpite: true });
}
const xpHora = (id) => { const m = ritmo.de(id)[0]?.porHora; return contas.achar(id).xpHora ?? (m > 0 ? Math.round(m) : null); };
const temItem = (id, nome) => { const e = escutas.get(id); const it = contas.viva(id).estado.items; if (!e?.catalogo.size || !it) return null; for (const [k, n] of e.catalogo) if (n === nome) return Number(it[k] ?? 0) > 0; return null; };
// ---- Avisos ----
const avisos = []; let novos = 0; let ultimoResumo = '';
function avisar(texto, tipo = 'info', windows = tipo !== 'info') {
  avisos.unshift({ texto, tipo, em: Date.now() }); avisos.length = Math.min(avisos.length, 40);
  const lendo = [...telas.values()].some((x) => x.pagina === 'mercado' && x.sub === 'resumo' && x.visivel && Date.now() - x.visto < 6000);
  if (!lendo) novos++;
  for (const t of telas.keys()) mandar({ para: 'tela', tela: t, dados: { canal: 'aviso', dados: { texto, tipo } } });
  if (windows && cfg.get().avisosWindows) mandar({ para: 'aviso', titulo: 'MRdeck', texto });
  ultimoResumo = ''; atualizar();
}
// Quem acabou de chegar ao nível de evoluir, na Coleção ou na Equipe
const evoluiveis = new Map();
function avisarEvolucoes(id, antes) {
  const v = contas.viva(id); const agora = new Set(); const novosE = [];
  for (const p of v.estado.pokemons) if (p.colecao || p.slot != null) { const x = planoGuardado(p); if (x.estado === 'evoluir' && (x.vira?.nota ?? 0) >= 3.5) { agora.add(p.id); if (antes && !antes.has(p.id)) novosE.push([p, x]); } }
  evoluiveis.set(id, agora);
  for (const [p, x] of novosE.slice(0, 3)) avisar(`${contas.rotulo(id)}: ${p.nome} chegou ao nível ${p.level.toLocaleString('pt-BR')} e já pode virar ${x.vira.passos[0].nome}, com uma ${x.vira.passos[0].pedra}.`, 'equipe');
}
// De 30 em 30 minutos, uma conta por vez: lê as suas partidas e procura as cinco melhores posições. Só refaz se o time mudou ou se há partidas novas.
async function deHoraEmHora() {
  if (!cfg.get().horaPvp || deHoraEmHora.indo || pvp.ocupado) return;
  deHoraEmHora.indo = true;
  try {
    const vista = [...telas.values()].find((x) => x.pagina === 'pvp' && x.visivel)?.conta;
    const ordem = (c) => (c.id === vista ? 0 : 1) + (contas.info(c.id).palpite ? 2 : 0);
    const l = contas.todas().filter((c) => c.conectada && (pvp.time(c) ?? []).length >= 3).sort((a, b) => ordem(a) - ordem(b) || (pvp.horaDe(a).ultima ?? 0) - (pvp.horaDe(b).ultima ?? 0));
    for (const c of l) {
      if (Date.now() < pvp.horaDe(c).proxima) continue;
      await lerPartidas(c);
      const r = await pvp.rodarHora(c);
      if (!r || r.igual) continue;
      if (r.r) avisar(`PvP de ${contas.rotulo(c.id)}: as 5 posições estão prontas.${r.ganho >= 0.02 ? ` A 1ª ganha ${Math.round(r.r.lista[0].chance * 100)} de cada 100 lutas no treino; a que está no jogo, ${Math.round(r.r.hoje * 100)}.` : ''}`, 'pvp');
      return; // uma conta por volta
    }
  } catch (err) { if (!err.cedeu) console.error('hora do pvp:', err); } finally { deHoraEmHora.indo = false; }
}

// ---- O site do ranking ----
// Os preços são feitos em pedacinhos: a conta inteira de uma vez travava a tela por alguns segundos
const respiro = () => new Promise((ok) => setTimeout(ok, 0));
const precoDoResto = new Map(); // quem não está no topo nem à venda: o preço vale de 6 a 12 horas, para não refazer milhares de contas a cada envio
async function textoDoSite(junto = false) {
  const fichas = []; const { dados, todos } = ranking.paraSite((f, resto) => { fichas.push([f, resto]); return null; }, undefined, { junto }); await figuras.completar([...Object.keys(dados.figs), ...Object.keys(todos.figs)].map((k) => ({ id: parseInt(k, 10), shiny: k.endsWith('s') }))).catch((e) => console.error('figuras:', e.message));
  const valor = new Map(); const tem = vendas.total(); const agora = Date.now(); for (const [k, x] of precoDoResto) if (agora - x.em > 6 * 3600e3) precoDoResto.delete(k);
  if (tem) { precos.modelos(); let feitas = 0; for (const [f, resto] of fichas) {
    const k = resto && f.id ? `${f.id}|${f.speciesId}|${f.level}|${f.refinoTotal ?? 0}` : null; const ja = k && precoDoResto.get(k); if (ja) { valor.set(f, ja.p); continue; }
    const p = precos.precosDe(f); valor.set(f, p); if (k) precoDoResto.set(k, { p, em: agora + Math.random() * 6 * 3600e3 }); if (++feitas % 15 === 0) await respiro();
  } }
  const r = ranking.paraSite((f) => valor.get(f) ?? (tem ? precos.precosDe(f) : null), (e, q) => figuras.de(e, q), { junto }); colunas = [r.dados.col, r.todos.col]; return { texto: JSON.stringify(r.dados), todos: JSON.stringify(r.todos) };
}
// O que o guia de comps e o simulador do site usam, em dois arquivos: o guia, que todo mundo abre, e os times, só de quem procura um nick
async function doPvp() {
  const { meta, times } = ranqueado.paraSite(); const g = guia.paraSite(); const quem = new Set([...require('../site-time/guia-base.json').desenhos, ...(g.servidor?.l ?? []).flatMap((f) => [...f.t.flatMap((x) => x.m.map((m) => m[0])), ...(f.reais ?? []).flatMap((x) => x.t.map((m) => m[0]))]), ...g.comps.flatMap((c) => [...c.t, ...c.tr.flat().map(([e]) => e), ...c.b.map(([e]) => e), ...c.m.map(([e]) => e)]), ...Object.values(g.pokes).flatMap((x) => Object.keys(x).map(Number)), ...Object.values(meta.meta).flatMap((m) => m.l.slice(0, 40).map((x) => x[0]))]);
  await figuras.completar([...quem].map((id) => ({ id, shiny: false }))).catch((e) => console.error('figuras:', e.message)); const figs = {}; for (const e of quem) { const f = figuras.de(e, false); if (f) figs[e] = f; }
  return { 'pvp.json': JSON.stringify({ ...meta, guia: g, figs }), 'times.json': JSON.stringify(times) };
}
async function enviarSite() {
  const { texto, todos } = await textoDoSite(); const pvpSite = await doPvp(); await new Promise((ok, falha) => { const t = setTimeout(() => site.espera?.({ erro: 'O envio demorou demais.' }), 120e3); site.espera = (r) => { clearTimeout(t); site.espera = null; if (r.erro) falha(new Error(r.erro)); else ok(); }; mandar({ para: 'site', texto, todos, pvp: pvpSite }); });
  site.em = Date.now();
}
// Com o envio ligado: o RMT de 30 em 30 minutos, o geral a cada 3 horas e tudo uma vez por dia. Quem envia é o programa; aqui só se monta o texto.
const MEIA_HORA = 30 * 60e3;
const PAGINAS_POR_VEZ = 60;
async function vezDoSite() {
  if (!site.ligado || site.indo || ranking.leitura || ![...escutas.values()].some((e) => e.conectada)) return;
  if (!site.pedido && Date.now() - (site.em ?? 0) < MEIA_HORA) return;
  site.indo = true; site.pedido = false; site.erro = null; atualizar();
  try {
    const c = cfg.get(); const tudo = !window.__rapido && !ranking.varreu() && Date.now() - (c.siteEm ?? 0) > 22 * 3600e3;
    if (!await ranking.lerTudo({ tipos: TIPOS_JOGO, soRmt: !tudo, cheia: tudo ? null : false })) return; precos.mudou(); cfg.mudar((x) => { x.siteRmt = Date.now(); if (tudo) x.siteEm = x.siteGeral = Date.now(); });
    if (!tudo && !window.__rapido && Date.now() - (c.siteGeral ?? 0) > 3 * 3600e3) { await ranking.lerAte(ranking.limpo({}), 0, 100, () => consultas.folga(30)); cfg.mudar((x) => { x.siteGeral = Date.now(); }); }
    await enviarSite(); // primeiro vai o que é novo; a volta cheia demora mais e vai depois
    // depois os anúncios de cada faixa de preço, para quem procura pelo quanto pode gastar; e por fim todos os shiny e P5 à venda
    if (ranking.faltaPrecos()) { if (!await ranking.lerTudo({ tipos: TIPOS_JOGO, soRmt: true, cheia: 'precos' })) return; precos.mudou(); await enviarSite(); }
    if (ranking.faltaCheia()) { if (!await ranking.lerTudo({ tipos: TIPOS_JOGO, soRmt: true, cheia: true })) return; precos.mudou(); await enviarSite(); }
    // o que sobra da meia hora vai para ler todos os Shiny e P5 do servidor, algumas páginas por vez
    if (!ranking.descansa()) await ranking.varrer(PAGINAS_POR_VEZ, () => !!ranking.leitura?.parar);
  } catch (e) { site.erro = e.message; site.em = Math.max(site.em ?? 0, Date.now() - MEIA_HORA + 5 * 60e3); } finally { site.indo = false; atualizar(); }
}

// ---- O que cada tela recebe ----
let relogio = null;
function atualizar() {
  relogio ??= setTimeout(() => {
    relogio = null;
    if (!contas) return;
    const agora = Date.now();
    for (const [t, x] of telas) {
      if (agora - x.visto > 20e3) { telas.delete(t); continue; } // janela fechada: a tela para de dar sinal
      mandar({ para: 'tela', tela: t, dados: { canal: 'estado', dados: JSON.parse(JSON.stringify(estado(x))) } });
    }
    const vs = contas.todas(); const on = vs.filter((v) => v.conectada).length;
    const boas = ofertas.lista().filter((x) => x.v === 'sim').length;
    const r = { mercado: !on ? 'esperando o jogo…' : boas ? `${boas} ${boas === 1 ? 'anúncio que vale' : 'anúncios que valem'} a pena` : `${on} de ${vs.length} contas ligadas`,
      pvp: pvp.ocupado ? `${pvp.ocupado.nome}: ${pvp.ocupado.pct}%` : (() => { const n = vs.filter((v) => pvp.formacoesDe(v)).length; return n ? `posições de ${n} ${n === 1 ? 'conta' : 'contas'}` : 'esperando o seu time…'; })(),
      auto: (() => { const n = vs.reduce((t, v) => t + (v.conectada ? revezar.fazer(v.id) : 0), 0); return n ? `${n} ${n === 1 ? 'coisa' : 'coisas'} para fazer na Equipe` : 'Equipe em dia'; })(),
      ranking: ranking.andando ? 'consultando o jogo…' : `${Object.keys(ranking.guarda.get().p).length.toLocaleString('pt-BR')} Pokémons vistos` };
    const chave = JSON.stringify([r, novos, avisos[0]?.em]);
    if (chave !== ultimoResumo) { ultimoResumo = chave; mandar({ para: 'resumo', ...r, novos, aviso: avisos[0]?.texto ?? null, avisoTipo: avisos[0]?.tipo ?? null }); }
  }, 200);
}

let especies = null;
const resumoDe = (p) => ({ id: p.id, especie: p.speciesId, nome: p.nome, nivel: p.level, nota: p.nota, potencia: p.potencia, qualidade: p.quality, shiny: !!p.shiny, zmove: p.tmElemental ?? null, aoe: !!p.tmAoe });
const contaDaTela = (x) => contas.visiveis().find((y) => y.id === x.conta) ?? contas.visiveis()[0];
const nasCasas = (v) => new Set((v.estado.casas ?? []).flatMap((k) => k.postos ?? []).filter(Boolean).map(Number));
function estado(x) {
  especies ??= [...carregar().U.SPECIES.values()].filter((e) => e.id < 13000).map((e) => [e.id, e.n]).sort((a, b) => a[1].localeCompare(b[1]));
  const c = cfg.get(); const visiveis = contas.visiveis();
  const base = {
    contas: visiveis.map((k) => { const v = contas.viva(k.id); return { id: k.id, nome: k.nome, conectada: v.conectada, nivel: v.estado.level ?? k.nivel, gold: v.estado.gold ?? null, orbs: v.estado.orbs ?? null, hunt: v.estado.huntSlug ?? null, xpHora: xpHora(k.id), total: (v.estado.pokemons ?? []).length, noTime: k.time.length, palpite: !!k.palpite, nick: v.estado.nick ?? k.nick ?? k.nome }; }),
    dados: { ...vendas.periodo(), cambio: precos.cambio(), negocios: historico.linhas.length }, cfg: { margem: c.margem, limGold: c.limGold, limOrb: c.limOrb, horaPvp: c.horaPvp, avisoMercado: c.avisoMercado, avisos: c.avisosWindows, preco: c.preco },
    ocupado: pvp.ocupado ?? precos.ocupado ?? null, pagina: x.pagina, sub: x.sub,
  };
  if (!x.temEspecies) { x.temEspecies = true; base.especies = especies; }
  const p = x.pagina; const s = x.sub; const k = contaDaTela(x);
  if (p === 'mercado') {
    if (s === 'resumo' || s === 'lucro') base.historico = historico.resumo({ conta: s === 'lucro' ? x.lucro ?? 0 : 0, diarias: precos.diarias(), cruzadas: precos.cruzadas(), cambio: precos.cambio() });
    if (s === 'resumo') { if (x.visivel && novos) { novos = 0; ultimoResumo = ''; } base.avisos = avisos.slice(0, 12); base.quadro = visiveis.map(quadroDaConta); }
    if (s === 'meus') base.meus = meusPokemon(k, x.filtro ?? {});
    if (s === 'vale') { const m = melhores.paraTela(); const magro = ({ ficha, ...o }) => ({ ...o, ficha: ficha ? resumoDe(ficha) : null }); base.melhores = { ...m, lucro: m.lucro.map(magro), time: m.time.map(magro) }; }
    if (s === 'vale') base.ofertas = ofertas.lista().slice(0, 120).map(({ ficha, ...o }) => ({ ...o, ficha: ficha ? resumoDe(ficha) : null }));
    if (s === 'monitor' || s === 'nivel') base.monitor = precos.monitor();
  }
  if (p === 'auto') {
    if (s === 'equipe') base.revezar = visiveis.map((y) => revezar.paraTela(y.id, precosGuardados, valorEmCoins));
    if (s === 'comprar') base.radar = { plano: Buscas.repartir(c.sniper ?? [], visiveis.map((y) => y.id), c.noRadar, visiveis.filter((y) => contas.viva(y.id).estado.vip === false).map((y) => y.id)), noRadar: Object.fromEntries(visiveis.map((y) => [y.id, c.noRadar[y.id] ?? []])), sniper: c.sniper?.length ?? 0 };
    if (s === 'vender') { base.itens = precos.itens().slice(0, 60); base.meusItens = c.itens; const v = contas.viva(k.id); const fora = nasCasas(v); base.vender = [{ conta: k.id, lista: contas.pokemons(k.id).filter((f) => !k.time.includes(f.id) && !fora.has(f.id) && (f.colecao !== false || f.slot != null) && planoGuardado(f).apto && !planoGuardado(f).alvo).sort((a, b) => b.level - a.level).slice(0, 80).map((f) => ({ ...resumoDe(f), preco: precosGuardados(f) })) }]; }
    if (s === 'conta') base.filaXp = revezar.paraTela(k.id).fila.filter((y) => y.pl.alvo).slice(0, 10);
    if (s === 'rotina') base.rotina = Rotina.resumo(contas.d.rotina, visiveis);
  }
  if (p === 'ranking') base.rank = { versao: ranking.versao, andando: !!ranking.andando, site: { dono: [...meusNicks(), ...contas.visiveis().map((c) => c.nome)].some((n) => String(n).toLowerCase() === 'mreis21'), em: cfg.get().siteEm ?? null, rmt: cfg.get().siteRmt ?? null, erro: siteErro ?? site.erro, ligado: site.ligado, enviado: site.em && !site.erro ? site.em : null, indo: site.indo, pvp: site.ligado ? { ...ranqueado.lidos(), guia: guia.em(), fazendo: guia.indo, ...guia.andamento() } : null, lendoRmt: !!ranking.lendoRmt, todos: ranking.quantos(), totalRmt: ranking.guarda.get().rmt ?? null, leitura: ranking.leitura ? { feito: ranking.leitura.feito, total: ranking.leitura.total, o: ranking.leitura.o, rmt: ranking.leitura.rmt ?? null, aviso: ranking.leitura.aviso ?? null } : null } };
  if (p === 'pvp') {
    base.pvp = { contas: contas.todas().map((y) => ({ ...pvp.resumoDa(y), hora: pvp.horaDe(y), presos: (anuncios.get(y.id) ?? []).filter((l) => (escalado.get(y.id) ?? []).includes(Number(l.pokemonId))).map((l) => l.ficha?.nome ?? l.descricao ?? 'Um Pokémon do time') })) };
    if (s === 'comparar') base.meusTodos = visiveis.map((y) => ({ conta: y.id, lista: [...contas.pokemons(y.id)].sort((a, b) => b.level - a.level).slice(0, 150).map(resumoDe) }));
  }
  return base;
}
// Quantos podem evoluir e quantos já podem ser anunciados, na conta inteira. São os mesmos filtros de Meus Pokémons.
const contagens = new Map();
function contagem(k) {
  const g = contagens.get(k.id); if (g && Date.now() - g.em < 5000) return g;
  const time = new Set(k.time); const r = { em: Date.now(), evoluir: 0, pedra: 0, vender: 0 };
  for (const p of contas.viva(k.id).estado.pokemons ?? []) { const x = planoGuardado(p); if (x.estado === 'evoluir') { r.evoluir++; if (temItem(k.id, x.vira?.passos[0]?.pedra)) r.pedra++; } if (x.apto && !time.has(p.id)) r.vender++; }
  contagens.set(k.id, r); return r;
}
function quadroDaConta(k) {
  const v = contas.viva(k.id); const r = revezar.situacao(k.id); const f = pvp.formacoesDe(v);
  return { conta: k.id, conta4: contagem(k), subindo: r.equipe.filter((x) => x.reveza && x.p && !x.saiu).map((x) => ({ ...resumoDe(x.p), alvo: x.pl.alvo, vira: x.pl.vira?.nome ?? null })), fila: r.fila.length, evoluir: r.evoluir.length, fazer: revezar.fazer(k.id, r), completos: r.completos.length, formacao: f ? { chance: f.lista[0].chance, hoje: f.hoje ?? null, em: f.em } : null, proxima: pvp.horaDe(v).proxima };
}
// Meus Pokémons: milhares por conta, então quem filtra é o motor e a tela recebe só o que mostra
function meusPokemon(k, f) {
  const v = contas.viva(k.id); const todos = v.estado.pokemons ?? []; const casa = nasCasas(v); const time = new Set(k.time);
  const onde = (p) => (p.slot != null ? 'equipe' : casa.has(p.id) ? 'casa' : p.colecao ? 'colecao' : 'depot');
  const FILTRO = { todos: () => true, time: (p) => time.has(p.id), equipe: (p) => p.slot != null, colecao: (p) => p.colecao || p.slot != null, pronto: (p) => planoGuardado(p).apto && !time.has(p.id), evoluir: (p) => planoGuardado(p).estado === 'evoluir', shiny: (p) => p.shiny, p5: (p) => Number(p.potencia) >= 5 };
  const q = String(f.busca ?? '').trim().toLowerCase(); const ver = FILTRO[f.ver] ? f.ver : 'colecao';
  let l = todos.filter(FILTRO[ver]); if (q) l = l.filter((p) => p.nome.toLowerCase().includes(q)); if (f.tipo) l = l.filter((p) => especieDe(p.speciesId)?.t.includes(f.tipo));
  const preco = (p) => valorEmCoins(precosGuardados(p));
  const forte = new Map(); const poder = (p) => { if (!forte.has(p)) forte.set(p, J.poderDe(p) ?? 0); return forte.get(p); };
  const ORD = { forte: (a, b) => poder(b) - poder(a), nivel: (a, b) => b.level - a.level, nota: (a, b) => (b.nota ?? 0) - (a.nota ?? 0), valor: null };
  if (f.ordem === 'valor' && vendas.total()) l = [...l].sort((a, b) => (b.nota ?? 0) * Math.log(b.level + 10) - (a.nota ?? 0) * Math.log(a.level + 10)).slice(0, 400).sort((a, b) => preco(b) - preco(a)); else l = [...l].sort(ORD[f.ordem] ?? ORD.forte);
  const quantos = Math.min(300, Math.max(30, Number(f.mostrar) || 60));
  return { conta: k.id, ver, total: todos.length, achados: l.length, contas: Object.fromEntries(['time', 'equipe', 'evoluir', 'pronto', 'shiny', 'p5'].map((n) => [n, todos.filter(FILTRO[n]).length])), lista: l.slice(0, quantos).map((p) => ({ ...resumoDe(p), onde: onde(p), noTime: time.has(p.id), plano: planoGuardado(p), preco: precosGuardados(p) })) };
}
// Preço e plano de cada Pokémon só mudam quando a ficha ou as vendas mudam
const guardados = new Map();
function daFicha(f, qual, fn) {
  const k = `${qual}:${f.id}`; const v = `${qual === 'preco' ? precos.versao : 0}|${f.level}|${f.speciesId}|${f.nota}|${f.refinoTotal}|${f.tmElemental}|${f.tmAoe}`;
  const g = guardados.get(k);
  if (g?.v === v) return g.r;
  const r = fn(f); guardados.set(k, { v, r }); if (guardados.size > 60000) guardados.clear(); return r;
}
const planoGuardado = (f) => daFicha(f, 'plano', Planos.plano);
// O preço em coins, para somar e ordenar coins e gemas juntos
const valorEmCoins = (p) => (!p?.melhor ? -1 : p.melhor === 'orb' ? p.orb.justo * (precos.cambio() ?? 1e6) : p.gold.justo);
const precoMedio = (f) => { const p = precosGuardados(f); if (!p?.melhor) return null; const v = p[p.melhor].justo; return p.melhor === 'orb' ? `${v.toLocaleString('pt-BR')} gemas` : `${v.toLocaleString('pt-BR')} coins`; };
let recontar = null; const chegaramVendas = (l) => { const n = vendas.somar(l); ranking?.vendidos(l); if (n) { clearTimeout(recontar); recontar = setTimeout(() => precos.mudou(), 4000); } return n; };
const precosGuardados = (f) => (vendas.total() ? daFicha(f, 'preco', (y) => precos.precosDe(y)) : null);

// ---- Pedidos da tela ----
const viva = (id) => contas.viva(id);
function fichaDe(x, qual) {
  if (x?.pokemonId) { const p = contas.pokemons(x.conta).find((y) => y.id === Number(x.pokemonId)); if (!p) throw new Error(`${qual}: esse Pokémon não está mais na conta.`); return { ficha: p, avisos: [] }; }
  return doTexto(x?.texto, qual);
}
// Dano em um minuto e quanto aguenta, os dois contra o mesmo alvo
function brutoDe(ficha, alvo) {
  const e = entrada(ficha); const s = carregar().U.statsOf(e, e.nivel);
  const f = forca(e, especieDe(e.especie), e.ivs, alvo, e.zmove ? (e.fisico ? 'F' : 'E') : null);
  return { stats: s, dano: Math.round(f.fis + f.spe), resistencia: Math.round((s.hp * 12) / (0.5 / Math.max(1, s.def) + 0.5 / Math.max(1, s.spDef)) / alvo) };
}
const paraCarta = (f, extra = {}) => ({ id: f.id ?? null, nome: f.nome ?? nomeDe(f.speciesId), notaJogo: f.nota ?? null, entrada: entrada(f), posicoes: ranking?.posicoes(f) ?? null, ...extra });

const ACOES = {
  sinal: (d, x) => { Object.assign(x, { pagina: d.pagina, sub: d.sub, conta: Number(d.conta) || 0, lucro: Number(d.lucro) || 0, filtro: d.filtro ?? null, visivel: d.visivel !== false }); },
  especies: () => especies,

  // Um arquivo solto ou um texto colado: a planilha de preços do jogo ou a ficha de um Pokémon, que vai para o precificador
  receber: ({ texto }) => {
    if (parecePlanilha(texto)) return { tipo: 'planilha', ...precos.importar(texto, contas.d.contas.map((c) => ({ id: c.id, nick: c.nick ?? c.nome }))) };
    if (/n[íi]vel|level/i.test(texto) && /pok[eé]\s?idle|esp[ée]cie|species/i.test(texto)) return { tipo: 'ficha', preco: precos.precificar({ texto }) };
    throw new Error('Não reconheci esse texto. Aqui entram a planilha da Tabela de preços e a ficha de um Pokémon, copiadas do jogo.');
  },
  ajustar: (p) => cfg.mudar((c) => { if ('horaPvp' in p) c.horaPvp = !!p.horaPvp; if ('avisoMercado' in p) c.avisoMercado = !!p.avisoMercado; if ('avisos' in p) c.avisosWindows = !!p.avisos; if (['meu', 'bom'].includes(p.preco)) c.preco = p.preco; }) && undefined,

  // ---- Ranking: consultas às listas do jogo e ao tracker do PvP ----
  ranking: (p) => { const r = ranking.top(p, { mostrar: p.mostrar, novo: !!p.novo }); r.linhas = r.linhas.map((l) => { const f = ranking.achar(l.k)?.ficha; return { ...l, preco: l.temIvs && f ? precosGuardados({ ...f, id: f.id ?? l.k }) : null, v: l.anuncio && f && l.temIvs && !l.meu ? ofertas.veredito(ofertas.avaliar({ ficha: f, moeda: l.anuncio.moeda, preco: l.anuncio.preco }))[0] : null }; }); return r; },
  rankingCartas: async ({ ks }) => { const l = (Array.isArray(ks) ? ks : []).slice(0, 60).map((k) => ranking.achar(k)).filter((x) => x && entrada(x.ficha)); const c = await cartas.fazer(l.map((x) => paraCarta(x.ficha, { k: x.k, posicoes: null }))); return Object.fromEntries(c.map((x) => [x.k, x])); },
  rankingVer: async ({ k }) => {
    const x = ranking.achar(k); if (!x) throw new Error('Esse Pokémon saiu da lista. Atualize o ranking.');
    const [carta] = entrada(x.ficha) ? await cartas.fazer([paraCarta(x.ficha)]) : [null]; const a = x.anuncio;
    const preco = vendas.total() && entrada(x.ficha) ? precos.precosDe(x.ficha) : null; const compra = a && preco ? ofertas.avaliar({ ficha: x.ficha, moeda: a.moeda, preco: a.preco }) : null;
    return { ...x, posicoes: ranking.posicoes(x.ficha, k), nome: x.ficha.nome, nivel: x.ficha.level, especie: x.ficha.speciesId, shiny: !!x.ficha.shiny, potencia: x.ficha.potencia ?? null, nota: J.notaCerta(x.ficha) ?? x.ficha.nota ?? null, poder: J.poderDe(x.ficha), carta, preco, compra: compra ? { ...compra, v: ofertas.veredito(compra) } : null, plano: entrada(x.ficha) ? Planos.plano(x.ficha) : null };
  },
  // Um Pokémon que você abriu: as vendas dele e da espécie nos últimos 30 dias, direto da Tabela de preços
  conferirVendas: async ({ k, id, pokemon }) => {
    const f = k ? ranking.achar(k)?.ficha : contas.pokemons(id).find((x) => x.id === Number(pokemon)); if (!f || !entrada(f)) return null;
    const r = await coleta.deUm(f, nomeDe(f.speciesId)); if (r.novas) { clearTimeout(recontar); precos.mudou(); } return { novas: r.novas, preco: precos.precosDe(f) };
  },
  vendaConhecida: ({ k, moeda, valor }) => {
    const f = ranking.achar(k)?.ficha; if (!f?.id || !entrada(f)) throw new Error('Esse Pokémon saiu da lista. Atualize o ranking.'); const v = Math.floor(Number(valor)); if (!(v > 1) || v > 1e13) throw new Error('Confira o valor.');
    if (f.shiny && moeda !== 'orb') throw new Error('Shiny só é vendido em gemas.'); vendas.dizer(f, moeda === 'gold' ? 'gold' : 'orb', v); vendas.salvar(); precos.mudou(); return { preco: precos.precosDe(f) };
  },
  conferirPosicoes: async ({ k, id, pokemon }) => {
    const f = k ? ranking.achar(k)?.ficha : contas.pokemons(id).find((x) => x.id === Number(pokemon)); if (!f) throw new Error('Esse Pokémon saiu da lista. Atualize o ranking.');
    return ranking.confirmar(f, k ?? null);
  },
  // Os dados do site: a leitura completa, devagar, e o arquivo que vai para lá
  siteLer: ({ soRmt } = {}) => { if (ranking.leitura) throw new Error('A leitura já está em andamento.'); siteErro = null; ranking.lerTudo({ tipos: TIPOS_JOGO, soRmt: !!soRmt }).then((ok) => { if (ok) { cfg.mudar((c) => { c.siteRmt = Date.now(); if (!soRmt) c.siteEm = Date.now(); }); avisar('Os dados do site estão prontos. Abra a aba Ranking e baixe o arquivo.', 'pvp'); } }).catch((e) => { siteErro = e.message; }).finally(atualizar); },
  siteParar: () => { if (ranking.leitura) ranking.leitura.parar = true; },
  siteArquivo: async () => (await textoDoSite(true)).texto,
  siteAgora: () => { site.pedido = true; vezDoSite().catch((e) => console.error('site:', e)); },
  rankingTestar: async ({ id, k }) => { const x = ranking.achar(k); if (!x || !entrada(x.ficha)) throw new Error('Sem os IVs dele não dá para testar.'); const c = viva(id); if (!(pvp.time(c) ?? []).length) throw new Error(`Ainda não sei o time de PvP de ${contas.rotulo(id)}.`); return pvp.testar(c, x.ficha); },
  familia: ({ id }) => { const e = especieDe(id); return e ? J.familia(e.id).map(nomeDe).slice(0, 6) : null; },
  meta: async ({ faixa, novo }) => Tracker.meta(consultas, faixa, novo),
  metaDe: async ({ id, faixa }) => Tracker.especie(consultas, Number(id), faixa),
  mestres: async ({ paginas, novo }) => Tracker.ladder(consultas, Number(paginas) || 1, novo),
  treinador: async ({ nick, novo }) => { const r = await Tracker.jogador(consultas, nick, novo); return { ...r, vistos: ranking.doDono(r.nick).slice(0, 30) }; },
  // Olha a vitrine do RMT agora, sem esperar os 15 minutos
  olharRmt: async () => {
    const r = await melhores.olhar(); ranking.enxugar(); ranking.guarda.set(ranking.guarda.get()); ranking.mudou();
    return { ...r, talvez: ofertas.lista().filter((x) => x.v === 'talvez').length };
  },

  // ---- Guia da Equipe de hunt ----
  revezarVaga: ({ id, vaga, reveza }) => revezar.vaga(Number(id), vaga, reveza),
  revezarQuieto: ({ id, pokemon, on }) => revezar.quieto(Number(id), pokemon, on !== false),
  revezarLiberar: ({ id }) => revezar.liberar(Number(id)),
  revezarFrente: ({ id, pokemon }) => revezar.passarNaFrente(Number(id), pokemon),

  verPokemon: async ({ id, pokemon }) => {
    const c = contas.achar(id); const f = contas.pokemons(id).find((x) => x.id === Number(pokemon));
    if (!f) throw new Error('Esse Pokémon não está mais na conta.');
    const [carta] = await cartas.fazer([paraCarta(f)]);
    return { carta, plano: Planos.plano(f), preco: precosGuardados(f), subir: vendas.total() ? Planos.subir(f, (x) => precos.precosDe(x), xpHora(id)) : null, refino: f.refinoTotal || 0, noTime: c.time.includes(f.id) };
  },

  notas: ({ l }) => cartas.notas((Array.isArray(l) ? l : []).slice(0, 40)),
  cartas: ({ id, ids }) => { const m = new Map(contas.pokemons(id).map((p) => [p.id, p])); return cartas.fazer((Array.isArray(ids) ? ids : []).slice(0, 40).map((x) => m.get(x)).filter(Boolean).map((f) => paraCarta(f))); },
  // Os desenhos ficam guardados neste computador. Os que faltam são lidos da página do jogo aberta; sem ela, um círculo com a cor do tipo.
  bonecos: async ({ l }) => {
    bonecos ??= ler('bonecos.json') ?? {};
    const chave = (x) => `${Number(x.id)}${x.shiny ? 's' : ''}`; const png = (v) => typeof v === 'string' && v.startsWith('data:image/png;base64,');
    const quer = (Array.isArray(l) ? l : []).slice(0, 80).filter((x) => especieDe(x.id));
    const faltam = quer.filter((x) => !png(bonecos[chave(x)]));
    const e = [...escutas.values()].find((y) => y.conectada);
    if (faltam.length && e) {
      const r = await e.bonecos(faltam.map((x) => ({ id: Number(x.id), shiny: !!x.shiny }))).catch(() => null);
      let n = 0; for (const [k, v] of Object.entries(r ?? {})) if (png(v)) { bonecos[k] = v; n++; }
      if (n) { window.__arquivos['bonecos.json'] = JSON.stringify(bonecos); mandar({ para: 'salvar', nome: 'bonecos.json', texto: window.__arquivos['bonecos.json'] }); }
    }
    return Object.fromEntries(quer.map((x) => { const v = bonecos[chave(x)] ?? (e ? null : bonecos[String(Number(x.id))]); return [chave(x), png(v) ? v : { t: especieDe(x.id)?.t ?? [], n: (nomeDe(x.id) ?? '?').replace(/^(Shiny|Mega|Ancient|Brave|Furious|Enraged|Alolan|Galarian|Hisuian|Paldean) /, '').slice(0, 2) }]; }));
  },

  // ---- Mercado ----
  mercadoCfg: (p) => { cfg.mudar((c) => { c.margem = numero(p.margem, 0, 500, c.margem); c.limGold = Math.round(numero(p.limGold, 0, 1e13, c.limGold)); c.limOrb = Math.round(numero(p.limOrb, 0, 1e7, c.limOrb)); }); },
  oportunidades: async () => { if (!vendas.total()) throw new Error('Ainda não há vendas guardadas. Baixe a planilha no jogo e solte aqui.'); return precos.oportunidades(); },
  // As buscas do Sniper antigo, cada uma testada nas vendas guardadas. Com poucas vendas, vão sem o teste.
  buscasSniper: async () => { const l = cfg.get().sniper ?? []; const r = vendas.total() ? await precos.testarBuscas(l) : null; const t = new Map((r?.lista ?? []).map((x) => [x.id, x])); return { em: r?.em ?? null, dias: r?.dias ?? null, lista: l.map((b) => ({ ...b, teste: t.get(b.id) ?? null })) }; },
  buscaApagar: ({ id }) => cfg.mudar((c) => { c.sniper = (c.sniper ?? []).filter((b) => b.id !== id); }) && undefined,
  // O que você já pôs no Radar de cada conta, para não repetir e para avisar quando o preço bom mudar
  radarMarcar: ({ conta, busca }) => {
    const id = contas.achar(conta).id; const k = Buscas.chave(busca ?? {});
    cfg.mudar((c) => {
      const l = c.noRadar[id] ?? [];
      if (l.some((x) => x.chave === k)) { c.noRadar[id] = l.filter((x) => x.chave !== k); return; }
      if (l.length >= Buscas.MAX_RADAR) throw new Error(`O Radar aceita ${Buscas.MAX_RADAR} buscas por conta. Tire uma de ${contas.rotulo(id)} antes.`);
      c.noRadar[id] = [...l, { chave: k, nome: String(busca.nome ?? '').slice(0, 60), gold: Math.round(numero(busca.gold, 0, 1e13, 0)), orb: Math.round(numero(busca.orb, 0, 1e7, 0)), em: Date.now() }];
    });
  },
  precificar: async (p) => {
    const r = precos.precificar(p); if (![...escutas.values()].some((e) => e.conectada)) return r;
    const z = await Promise.race([coleta.deUm({ id: r.ficha?.id, speciesId: r.especie, shiny: !!r.alvo.s, potencia: r.alvo.p }, r.nome).catch(() => null), new Promise((ok) => setTimeout(ok, 9000, null))]);
    if (!z?.novas) return r; clearTimeout(recontar); precos.mudou(); return precos.precificar(p);
  },
  nivelDe: ({ especie }) => precos.nivelDe(Number(especie)),
  itemGuardar: ({ nome, guardar }) => cfg.mudar((c) => { if (guardar === null) delete c.itens[nome]; else { if (!(nome in c.itens) && Object.keys(c.itens).length >= 10) throw new Error('A automação Vender no RMT aceita até 10 itens.'); c.itens[nome] = Math.round(numero(guardar, 0, 1e9, 0)); } }) && undefined,
  anotar: (p) => { historico.anotar(p); historico.salvar(); },
  apagarNegocio: ({ id }) => { historico.apagar(String(id)); historico.salvar(); },

  // ---- PvP: tudo aqui é conta e conselho sobre o seu time; quem muda a posição no jogo é você ----
  pvpForca: ({ id }) => pvp.medirForca(viva(id), { porHora: xpHora(id) }),
  formacoes: async ({ id }) => { const c = viva(id); await lerPartidas(c); const r = await pvp.verFormacoes(c); pvp.de(c.id).hora = { em: Date.now() }; pvp.salvar(); return r; },
  zmoves: ({ id }) => pvp.verZmoves(viva(id)),
  nivelDaCarta: ({ id, pokemon }) => { const f = contas.pokemons(id).find((x) => x.id === Number(pokemon)); if (!f) throw new Error('Não achei esse Pokémon na conta.'); return pvp.nivelDe(viva(id), entrada(f)); },

  // Um Pokémon do RMT: quanto vale, se dá lucro e se melhora o time. Pela ficha colada ou por um anúncio que passou na sua tela.
  testarAnuncio: async ({ id, texto, preco, moeda, oferta }) => {
    const o = oferta ? ofertas.achar(oferta) : null;
    if (oferta && !o?.ficha) throw new Error('Esse anúncio já saiu da lista. Abra ele de novo no jogo.');
    const { ficha, avisos } = o ? { ficha: { ...o.ficha, nome: nomeDe(o.ficha.speciesId) }, avisos: [] } : doTexto(texto, 'Ficha do anúncio');
    if (o) { preco = o.preco; moeda = o.moeda; }
    const [carta] = await cartas.fazer([paraCarta(ficha)]);
    const r = { carta, avisos, preco: vendas.total() ? precos.precosDe(ficha) : null, compra: null, time: null, plano: Planos.plano(ficha) };
    if (Number(preco) > 0 && vendas.total()) r.compra = precos.valeComprar(ficha, moeda === 'orb' ? 'orb' : 'gold', Number(preco));
    const c = viva(id);
    if ((pvp.time(c) ?? []).length) r.time = await pvp.testar(c, ficha).catch((err) => ({ erro: err.message }));
    return r;
  },
  comparar: async ({ id, a, b }) => {
    const fs = [fichaDe(a, 'Pokémon A'), fichaDe(b, 'Pokémon B')];
    const pvpR = await pvp.compararPvp(viva(id), fs[0].ficha, fs[1].ficha);
    const def = fs.map((x) => { const s = carregar().U.statsOf(entrada(x.ficha), x.ficha.level); return (s.def + s.spDef) / 2; });
    const alvo = Math.max(1, (def[0] + def[1]) / 2);
    return { pvp: pvpR, lados: fs.map((x) => { const y = brutoDe(x.ficha, alvo); return { nome: x.ficha.nome, ficha: { ...x.ficha }, avisos: x.avisos, stats: y.stats, dano: y.dano, resistencia: y.resistencia, ivs: avaliarIvs(x.ficha), preco: vendas.total() ? precos.precosDe(x.ficha) : null, passiva: nomeDaPassiva(x.ficha.speciesId), alcance: carregar().T.alcance(especieDe(x.ficha.speciesId).b) }; }) };
  },

  // ---- Rotina ----
  rotinaMarcar: ({ conta, id, on }) => contas.guarda.mudar((d) => { const k = `${Number(conta)}:${id}`; if (on) d.rotina.feitos[k] = Date.now(); else delete d.rotina.feitos[k]; }) && undefined,
  rotinaNova: ({ nome, quando }) => { nome = String(nome ?? '').trim().slice(0, 60); if (!nome) throw new Error('Escreva o que você quer lembrar.'); contas.guarda.mudar((d) => { if (d.rotina.minhas.length >= 20) throw new Error('Já são 20 lembretes seus.'); d.rotina.minhas.push({ id: `m${Date.now()}`, nome, quando: ['dia', 'virada', 'semana'].includes(quando) ? quando : 'dia', meu: true }); }); },
  rotinaApagar: ({ id }) => contas.guarda.mudar((d) => { d.rotina.minhas = d.rotina.minhas.filter((x) => x.id !== id); }) && undefined,
};

async function daTela(m) {
  const tela = Number(m.tela) || 0; const x = telas.get(tela) ?? telas.set(tela, {}).get(tela);
  x.visto = Date.now();
  if (m.m.nova) x.temEspecies = false;
  const r = { canal: 'resposta', pedido: m.m.pedido };
  if (!contas || !Object.hasOwn(ACOES, m.m.acao)) r.erro = contas ? 'pedido desconhecido' : 'Ainda abrindo. Espere alguns segundos.';
  else try { r.r = await ACOES[m.m.acao](m.m.dados ?? {}, x); } catch (err) { r.erro = err.message; }
  mandar({ para: 'tela', tela, dados: JSON.parse(JSON.stringify(r)) });
  atualizar();
}

app.addEventListener('message', (e) => {
  const m = e.data;
  if (m.de === 'site') { site.ligado = !!m.ligado; if (m.resultado) site.espera?.(m.resultado); else if (site.ligado) site.pedido = true; atualizar(); return; }
  if (m.de === 'inicio') { if (!contas) iniciar(m); } else if (m.de === 'tela') daTela(m); else if (!contas) return; else if (m.de === 'contas') ligarContas(m.contas ?? []); else if (m.de === 'conta') { const id = contas.daqui(m.id); if (id) escutas.get(id)?.receber(m.m); } else if (m.de === 'planilha') { try { const r = precos.importar(m.texto, contas.d.contas.map((c) => ({ id: c.id, nick: c.nick ?? c.nome }))); avisar(`Planilha de preços lida: ${r.novas.toLocaleString('pt-BR')} vendas novas.`, 'venda', false); } catch (err) { avisar(`Não consegui ler a planilha: ${err.message}`, 'erro', false); } }
});
mandar({ para: 'pronto' });
