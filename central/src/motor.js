// O motor do MRdeck, numa página escondida do programa: guarda os dados, faz as contas e responde à tela.
// Ele não fala com o jogo. Tudo que sabe vem de três lugares: a planilha de preços que você baixa no jogo, as fichas que você cola
// e o que já estava guardado neste computador.
const { Vendas } = require('./vendas');
const { Historico } = require('./historico');
const { Precos } = require('./precos');
const { Contas, doTexto, MAX_CONTAS } = require('./contas');
const { parecePlanilha } = require('./importar');
const { Pvp, Simulador } = require('./pvp');
const { Cartas } = require('./cartas');
const Planos = require('./planos');
const Rotina = require('./rotina');
const { abrir } = require('./guarda');
const { carregar, entrada, especieDe, nomeDe } = require('./motor-pvp');
const { avaliarIvs, forca } = require('./nucleo-ficha');
const { passivaDe, nomeDaPassiva } = require('./passivas');
const N = require('./nucleo-mercado');
const J = require('./nota-jogo');

const app = window.chrome.webview;
const mandar = (o) => app.postMessage(o);
let contas = null; let vendas = null; let historico = null; let precos = null; let pvp = null; let cartas = null; let cfg = null; let bonecos = null;
let tela = { visto: 0 };
const PADRAO = { margem: 20, limGold: 50e6, limOrb: 20, itens: {}, novo: true };

window.addEventListener('error', (e) => mandar({ para: 'erro', texto: `${e.message} ${e.filename}:${e.lineno}` }));
window.addEventListener('unhandledrejection', (e) => mandar({ para: 'erro', texto: String(e.reason?.stack ?? e.reason).slice(0, 600) }));
const ler = (nome) => { try { return JSON.parse(window.__arquivos[nome] ?? 'null'); } catch { return null; } };
const numero = (v, min, max, padrao) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? Math.min(max, Math.max(min, Number(v))) : padrao);

function iniciar(m) {
  window.__arquivos = m.arquivos ?? {};
  // quem vem do MRdeck antigo já tem os nomes das contas e os limites por compra
  const nomes = (ler('diagnostico.json')?.contas ?? []).map((c) => c?.nome).filter((n) => typeof n === 'string' && n.trim());
  const velha = ler('central.json')?.mercado;
  cfg = abrir('/dados/ajustes.json', { ...PADRAO, ...(velha ? { limGold: velha.lim?.gold?.porCompra ?? PADRAO.limGold, limOrb: velha.lim?.orb?.porCompra ?? PADRAO.limOrb, margem: velha.margemMin ?? PADRAO.margem } : {}) });
  contas = new Contas('/dados/minhas-contas.json', nomes);
  vendas = new Vendas('/dados/vendas.txt');
  historico = new Historico('/dados/historico.json');
  precos = new Precos({ vendas, historico, arquivo: '/dados/carteira.json', config: () => cfg.get() });
  pvp = new Pvp({ contas: () => contas.todas(), infoDe: (id) => contas.info(id), arquivo: '/dados/pvp.json', rotulo: (id) => contas.rotulo(id) });
  pvp.horasDeCasa = (c, de, para) => { const h = require('./nucleo-xp').horasAte(de, para, contas.achar(c.id).xpHora); return h === null ? null : { casa: h, hunt: null }; };
  pvp.precoPeca = (_c, nome) => { const p = (md) => { const e = N.estimarItem(nome, vendas.itens, md, precos.agora()); return e.justo ? { justo: e.justo, n: e.n } : null; }; return { gold: p('gold'), orb: p('orb') }; };
  pvp.vendidas = () => [...vendas.porEspecie.keys()];
  // as notas guardadas pelo MRdeck antigo foram medidas com as regras de antes de 27/12/2026
  cartas = new Cartas({ simulador: new Simulador(Math.max(1, Math.min(2, Math.floor((navigator.hardwareConcurrency || 2) / 2)))), arquivo: '/dados/notas3.json' });
  pvp.on('mudou', atualizar);
  precos.on('mudou', atualizar);
  setInterval(() => { vendas.salvar(); historico.salvar(); }, 20e3);
  setInterval(atualizar, 15e3);
  atualizar();
}

let relogio = null;
function atualizar() {
  relogio ??= setTimeout(() => {
    relogio = null;
    if (!contas || Date.now() - tela.visto > 20e3) return;
    mandar({ para: 'tela', dados: { canal: 'estado', dados: JSON.parse(JSON.stringify(estado(tela))) } });
  }, 150);
}

let especies = null;
const resumoDe = (p) => ({ id: p.id, especie: p.speciesId, nome: p.nome, nivel: p.level, nota: p.nota, potencia: p.potencia, qualidade: p.quality, shiny: !!p.shiny, zmove: p.tmElemental ?? null, aoe: !!p.tmAoe, em: p.em ?? null });
function estado(x) {
  especies ??= [...carregar().U.SPECIES.values()].filter((e) => e.id < 13000).map((e) => [e.id, e.n]).sort((a, b) => a[1].localeCompare(b[1]));
  const c = cfg.get();
  const base = {
    contas: contas.d.contas.map((k) => ({ id: k.id, nome: k.nome, nivel: k.nivel, xpHora: k.xpHora ?? null, total: k.pokemons.length, noTime: k.time.length })), maxContas: MAX_CONTAS,
    dados: { ...vendas.periodo(), cambio: precos.cambio(), negocios: historico.linhas.length }, cfg: { margem: c.margem, limGold: c.limGold, limOrb: c.limOrb },
    ocupado: pvp.ocupado ?? precos.ocupado ?? null, pagina: x.pagina, sub: x.sub,
  };
  if (!x.temEspecies) { x.temEspecies = true; base.especies = especies; }
  const p = x.pagina; const s = x.sub;
  if (p === 'meus') { const k = contas.d.contas.find((y) => y.id === x.conta) ?? contas.d.contas[0]; base.meus = { conta: k.id, lista: k.pokemons.map((f) => { const v = precosGuardados(f); return { ...resumoDe(f), noTime: k.time.includes(f.id), plano: planoGuardado(f), preco: v }; }) }; }
  if (p === 'mercado') {
    if (s === 'lucro') base.historico = historico.resumo({ conta: x.conta, diarias: precos.diarias(), cruzadas: precos.cruzadas(), cambio: precos.cambio() });
    if (s === 'monitor' || s === 'nivel') base.monitor = precos.monitor();
    if (s === 'vender') { base.itens = precos.itens().slice(0, 60); base.meusItens = c.itens; base.vender = contas.d.contas.map((k) => ({ conta: k.id, lista: k.pokemons.filter((f) => !k.time.includes(f.id) && planoGuardado(f).apto).map((f) => ({ ...resumoDe(f), preco: precosGuardados(f), vira: planoGuardado(f).vira })) })); }
  }
  if (p === 'pvp') {
    base.pvp = { contas: contas.todas().map((k) => ({ ...pvp.resumoDa(k), treinador: k.estado.level })) };
    base.meusTodos = contas.d.contas.map((k) => ({ conta: k.id, lista: k.pokemons.map(resumoDe).sort((a, b) => b.nivel - a.nivel) }));
    if (s === 'rivais') base.adversarios = pvp.listaDeAdversarios();
  }
  if (p === 'auto') base.auto = guiaDasAutomacoes(x.conta);
  if (p === 'rotina' || p === 'inicio') base.rotina = Rotina.resumo(contas.d.rotina, contas.d.contas);
  return base;
}
// Preço e plano de cada Pokémon colado só mudam quando a ficha ou as vendas mudam
const guardados = new Map();
function daFicha(f, qual, fn) {
  const k = `${qual}:${f.id}`; const v = `${qual === 'preco' ? precos.versao : 0}|${f.level}|${f.speciesId}|${f.nota}|${f.refinoTotal}|${f.tmElemental}|${f.tmAoe}`;
  const g = guardados.get(k);
  if (g?.v === v) return g.r;
  const r = fn(f); guardados.set(k, { v, r }); return r;
}
const planoGuardado = (f) => daFicha(f, 'plano', Planos.plano);
const precosGuardados = (f) => (vendas.total() ? daFicha(f, 'preco', (y) => precos.precosDe(y)) : null);

// O que pôr em cada automação do jogo, com o que já se sabe da conta
function guiaDasAutomacoes(conta) {
  const k = contas.d.contas.find((y) => y.id === conta) ?? contas.d.contas[0];
  const time = new Set(k.time);
  const fila = k.pokemons.map((f) => ({ ...resumoDe(f), plano: planoGuardado(f), noTime: time.has(f.id) })).filter((x) => x.plano.alvo && x.plano.estado !== 'fraco').sort((a, b) => Number(b.noTime) - Number(a.noTime) || (a.plano.alvo - a.nivel) - (b.plano.alvo - b.nivel)).slice(0, 20);
  const f = pvp.formacoesDe(contas.viva(k.id));
  return { conta: k.id, fila, evoluir: k.pokemons.filter((y) => planoGuardado(y).estado === 'evoluir').map((y) => ({ ...resumoDe(y), plano: planoGuardado(y) })).slice(0, 20), formacoes: f ? { modo: f.modo, total: f.lista.length, velha: f.velha } : null,
    radar: precos.cacheOport ? precos.cacheOport.r.lista.length : null, itens: Object.keys(cfg.get().itens).length, rodizio: pvp.rodizioDe(contas.viva(k.id))?.upar?.slice(0, 5) ?? [] };
}

// ---- Pedidos da tela ----
const viva = (id) => contas.viva(id);
function fichaDe(x, qual) {
  if (x?.pokemonId) { const p = contas.achar(x.conta).pokemons.find((y) => y.id === Number(x.pokemonId)); if (!p) throw new Error(`${qual}: esse Pokémon não está mais na conta.`); return { ficha: p, avisos: [] }; }
  return doTexto(x?.texto, qual);
}
// Dano em um minuto e quanto aguenta, os dois contra o mesmo alvo
function brutoDe(ficha, alvo) {
  const e = entrada(ficha); const s = carregar().U.statsOf(e, e.nivel);
  const f = forca(e, especieDe(e.especie), e.ivs, alvo);
  return { stats: s, dano: Math.round(f.fis + f.spe), resistencia: Math.round(s.hp * 12 * ((s.def + s.spDef) / 2) / alvo) };
}
const paraCarta = (f, extra = {}) => ({ id: f.id ?? null, nome: f.nome ?? nomeDe(f.speciesId), notaJogo: f.nota ?? null, entrada: entrada(f), ...extra });
const cartasDoRival = async (g) => cartas.fazer(g.entradas.map((e, i) => ({ id: i, casa: pvp.casasDoGrupo(g).casas[i], entrada: e })));
const casaLivre = (c, p) => {
  // o lugar natural dele pelo papel, ou a casa livre mais parecida
  const { U, T } = carregar();
  const usadas = new Set(c.time.filter((id) => id !== p.id).map((id) => c.casas[id]));
  const [q] = T.posicionar([null], [U.baseStats(entrada(p))]);
  if (!usadas.has(q)) return q;
  const alvo = T.CASAS[q];
  return [...Array(30).keys()].filter((k) => !usadas.has(k)).sort((a, b) => { const d = (k) => Math.abs(T.CASAS[k].fileira - alvo.fileira) * 10 + Math.abs(T.CASAS[k].cx - alvo.cx); return d(a) - d(b); })[0];
};
const usarPosicao = (id, casas) => { for (const [p, casa] of Object.entries(casas ?? {})) contas.guarda.mudar((d) => { const c = d.contas.find((x) => x.id === Number(id)); if (c.time.includes(Number(p))) c.casas[p] = Number(casa); }); };

const ACOES = {
  sinal: (d) => { Object.assign(tela, { pagina: d.pagina, sub: d.sub, conta: Number(d.conta) || 0, visivel: d.visivel !== false }); },
  especies: () => especies,
  passosDaPrimeiraVez: ({ visto }) => cfg.mudar((c) => { c.novo = !visto; }) && undefined,

  // Um arquivo solto ou um texto colado: descobre o que é
  receber: ({ texto, conta }) => {
    if (parecePlanilha(texto)) return { tipo: 'planilha', ...precos.importar(texto, contas.d.contas.map((c) => ({ id: c.id, nick: c.nome }))) };
    if (/n[íi]vel|level/i.test(texto) && /pok[eé]\s?idle|esp[ée]cie|species/i.test(texto)) return { tipo: 'ficha', ...contas.colar(conta, texto) };
    throw new Error('Não reconheci esse texto. Aqui entram a planilha da Tabela de preços e a ficha de um Pokémon, copiadas do jogo.');
  },

  contaNova: ({ nome }) => ({ id: contas.criar(nome) }),
  contaEditar: ({ id, nome, nivel, xpHora }) => { contas.editar(id, { nome, nivel }); if (xpHora !== undefined) contas.guarda.mudar((d) => { d.contas.find((c) => c.id === Number(id)).xpHora = Number(xpHora) > 0 ? Math.round(Number(xpHora)) : null; }); },
  contaApagar: ({ id }) => contas.apagar(id),
  colar: ({ id, texto }) => contas.colar(id, texto),
  nivelar: ({ id, pokemon, nivel }) => contas.nivelar(id, pokemon, nivel),
  tirar: ({ id, pokemon }) => contas.tirar(id, pokemon),
  verPokemon: async ({ id, pokemon }) => {
    const c = contas.achar(id); const f = c.pokemons.find((x) => x.id === Number(pokemon));
    if (!f) throw new Error('Esse Pokémon não está mais na conta.');
    const [carta] = await cartas.fazer([paraCarta(f)]);
    return { carta, plano: Planos.plano(f), preco: precosGuardados(f), subir: vendas.total() ? Planos.subir(f, (x) => precos.precosDe(x), c.xpHora) : null, refino: f.refinoTotal || 0, em: f.em ?? null, noTime: c.time.includes(f.id) };
  },

  notas: ({ l }) => cartas.notas((Array.isArray(l) ? l : []).slice(0, 40)),
  cartas: ({ id, ids }) => { const m = new Map(contas.achar(id).pokemons.map((p) => [p.id, p])); return cartas.fazer((Array.isArray(ids) ? ids : []).slice(0, 40).map((x) => m.get(x)).filter(Boolean).map((f) => paraCarta(f))); },
  // Os desenhos que o MRdeck antigo já tinha guardado neste computador. Os que faltam aparecem como um círculo com a cor do tipo.
  bonecos: ({ l }) => {
    bonecos ??= ler('bonecos.json') ?? {};
    const chave = (x) => `${Number(x.id)}${x.shiny ? 's' : ''}`;
    return Object.fromEntries((Array.isArray(l) ? l : []).slice(0, 80).map((x) => { const v = bonecos[chave(x)] ?? bonecos[String(Number(x.id))]; return [chave(x), typeof v === 'string' && v.startsWith('data:image/png;base64,') ? v : { t: especieDe(x.id)?.t ?? [], n: (nomeDe(x.id) ?? '?').replace(/^(Shiny|Mega|Ancient|Brave|Furious|Enraged|Alolan|Galarian|Hisuian|Paldean) /, '').slice(0, 2) }]; }));
  },

  // ---- Mercado ----
  mercadoCfg: (p) => { cfg.mudar((c) => { c.margem = numero(p.margem, 0, 500, c.margem); c.limGold = Math.round(numero(p.limGold, 0, 1e13, c.limGold)); c.limOrb = Math.round(numero(p.limOrb, 0, 1e7, c.limOrb)); }); },
  oportunidades: async () => { if (!vendas.total()) throw new Error('Ainda não há vendas guardadas. Baixe a planilha no jogo e solte aqui.'); return precos.oportunidades(); },
  precificar: (p) => precos.precificar(p),
  nivelDe: ({ especie }) => precos.nivelDe(Number(especie)),
  itemGuardar: ({ nome, guardar }) => cfg.mudar((c) => { if (guardar === null) delete c.itens[nome]; else { if (!(nome in c.itens) && Object.keys(c.itens).length >= 10) throw new Error('A automação Vender no RMT aceita até 10 itens.'); c.itens[nome] = Math.round(numero(guardar, 0, 1e9, 0)); } }) && undefined,
  anotar: (p) => { historico.anotar(p); historico.salvar(); },
  apagarNegocio: ({ id }) => { historico.apagar(String(id)); historico.salvar(); },

  // ---- PvP: o time montado aqui ----
  timePor: ({ id, pokemon }) => contas.porNoTime(id, Number(pokemon), casaLivre),
  timeTirar: ({ id, pokemon }) => contas.tirarDoTime(id, Number(pokemon)),
  timeMover: ({ id, pokemon, casa }) => contas.mover(id, pokemon, casa),
  timeUsar: ({ id, casas }) => contas.usarTime(id, casas),
  usarPosicao: ({ id, casas }) => { usarPosicao(id, casas); pvp.posicaoAplicada(Number(id), pvp.chaveCasas(viva(id))); },
  pvpAnalisar: async ({ id }) => { const c = viva(id); const r = await pvp.analisar(c); pvp.estudarRivais(c).catch((err) => console.warn('rivais:', err.message)); return r; },
  pvpForca: ({ id }) => pvp.medirForca(viva(id), { porHora: contas.achar(id).xpHora ?? null }),
  formacoes: ({ id }) => pvp.verFormacoes(viva(id)),
  rodizio: ({ id }) => pvp.verRodizio(viva(id), { porHora: contas.achar(id).xpHora ?? null }),
  zmoves: ({ id, nick }) => pvp.verZmoves(viva(id), nick ? String(nick) : null),
  torneio: ({ id, modo }) => pvp.timeDeTorneio(viva(id), String(modo)),
  verIdeal: ({ id }) => pvp.verIdeal(viva(id)),
  nivelDaCarta: ({ id, pokemon }) => { const f = contas.achar(id).pokemons.find((x) => x.id === Number(pokemon)); if (!f) throw new Error('Não achei esse Pokémon na conta.'); return pvp.nivelDe(viva(id), entrada(f)); },
  rivalTime: async ({ id, nick }) => { const g = pvp.grupoDe(Number(id), String(nick)); if (!g) throw new Error('Não tenho o time desse adversário guardado.'); const k = pvp.casasDoGrupo(g); return { cartas: await cartasDoRival(g), casas: k.casas, casasReais: k.real, colado: !!g.colado, em: g.em, comum: !!g.comum }; },
  verRival: async ({ id, nick }) => {
    const c = viva(id);
    const { grupo, chave, ...r } = await pvp.verRival(c, String(nick));
    const m = new Map(c.estado.pokemons.map((p) => [p.id, p]));
    const minhas = new Map((await cartas.fazer(r.formacao.map((x) => m.get(x.id)).filter(Boolean).map((f) => paraCarta(f)))).map((x) => [x.id, x]));
    const k = pvp.casasDoGrupo(grupo);
    return { ...r, time: await cartasDoRival(grupo), casas: k.casas, casasReais: k.real, colado: !!grupo.colado, em: grupo.em, comum: !!grupo.comum, formacao: r.formacao.map((x) => ({ ...x, carta: minhas.get(x.id) ?? null })) };
  },
  advGuardar: (p) => pvp.guardarAdversario(p),
  advPosicao: (p) => pvp.posicaoDoAdversario(p),
  advApagar: (p) => pvp.apagarAdversario(p),

  // Um anúncio que você está olhando no jogo: quanto vale, se dá lucro e se melhora o time
  testarAnuncio: async ({ id, texto, preco, moeda }) => {
    const { ficha, avisos } = doTexto(texto, 'Ficha do anúncio');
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
  tela.visto = Date.now();
  if (m.nova) tela.temEspecies = false;
  const r = { canal: 'resposta', pedido: m.pedido };
  if (!contas || !Object.hasOwn(ACOES, m.acao)) r.erro = contas ? 'pedido desconhecido' : 'Ainda abrindo. Espere alguns segundos.';
  else try { r.r = await ACOES[m.acao](m.dados ?? {}); } catch (err) { r.erro = err.message; }
  mandar({ para: 'tela', dados: JSON.parse(JSON.stringify(r)) });
  atualizar();
}

app.addEventListener('message', (e) => {
  const m = e.data;
  if (m.de === 'inicio') { if (!contas) iniciar(m); } else if (m.de === 'tela') daTela(m.m);
});
mandar({ para: 'pronto' });
