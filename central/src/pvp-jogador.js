// Procurar qualquer jogador pelo nick. O time vem do perfil público dele no jogo (o mesmo que abre quando se clica num nick), com
// nível, IVs, qualidade e potência. Se o perfil não trouxer o time, vale o da última partida no tracker público do site, que só
// mostra espécie, nível, shiny e HP: o resto é estimado. A casa de cada um só é certa quando já foi vista numa partida sua.
const { entrada, carregar, STATS } = require('./motor-pvp');
const { abrir } = require('./guarda');

const MAX_GUARDADOS = 40;
const VALE_MS = 10 * 60e3;
const IV_TIPICO = 24;
const num = (v) => (v !== null && v !== '' && Number.isFinite(Number(v)) ? Number(v) : null);
const objeto = (v) => { if (typeof v === 'string') { try { v = JSON.parse(v); } catch { return null; } } return v && typeof v === 'object' && !Array.isArray(v) ? v : null; };
const igual = (a, b) => String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase();

// Aceita o nick ou o link do tracker
function nickDe(texto) {
  const t = String(texto ?? '').trim();
  const link = /\/tracker\/j\/([^/?#\s]+)/i.exec(t);
  let n = t;
  if (link) { try { n = decodeURIComponent(link[1]); } catch { return null; } }
  n = n.replace(/^@/, '').trim();
  return n && n.length <= 30 && !/[\u0000-\u001f"\\<>]/.test(n) ? n : null;
}

const APELIDOS = { hp: ['hp'], atk: ['atk', 'attack'], def: ['def', 'defense'], spAtk: ['spAtk', 'spatk', 'spa', 'sp_atk'], spDef: ['spDef', 'spdef', 'sp_def'], speed: ['speed', 'spe', 'spd'] };
const pegar = (o, k) => { for (const n of APELIDOS[k]) if (num(o?.[n]) !== null) return Number(o[n]); return null; };
// Um Pokémon do perfil no formato das fichas daqui, ou null se faltar o essencial
function doPerfil(p) {
  if (!p || typeof p !== 'object') return null;
  const speciesId = num(p.speciesId ?? p.especieId ?? p.pokeId ?? p.especie);
  const level = num(p.level ?? p.nivel); const potencia = num(p.potencia ?? p.power); const quality = num(p.quality ?? p.qualidade);
  if (speciesId === null || !(level >= 1) || potencia === null || quality === null) return null;
  const iv = objeto(p.ivs);
  let ivs = iv ? Object.fromEntries(STATS.map((k) => [k, pegar(iv, k)])) : null;
  if (!ivs || Object.values(ivs).some((v) => v === null)) {
    const total = num(p.iv ?? p.ivTotal);
    if (total === null) return null;
    ivs = Object.fromEntries(STATS.map((k, i) => [k, Math.floor(total / 6) + (i < Math.round(total) % 6 ? 1 : 0)]));
  }
  const ref = objeto(p.refino);
  const tm = p.tmElemental ?? p.tm_elemental;
  const f = {
    id: num(p.id), speciesId, nome: String(p.nome ?? p.name ?? '').slice(0, 40) || undefined, level: Math.round(level), quality, potencia: Math.min(5, Math.max(1, Math.round(potencia))), shiny: p.shiny === true || p.shiny === 1,
    ivs: Object.fromEntries(STATS.map((k) => [k, Math.min(32, Math.max(1, Math.round(ivs[k])))])), refino: Object.fromEntries(STATS.map((k) => [k, Math.max(0, Math.round(pegar(ref, k) ?? 0))])),
    ...(tm ? { tmElemental: String(tm).toUpperCase() } : {}), tmFisico: p.tmFisico === true, tmAoe: [true, 1, 'true'].includes(p.tmAoe ?? p.tm_aoe), ...(p.zmoveInicial ? { zmoveInicial: true } : {}), ...(p.desmoralizado ? { desmoralizado: true } : {}),
  };
  return entrada(f) ? f : null;
}
const nivelReal = (b) => (b <= 150 ? b : Math.round(150 * (b / 150) ** (1 / 0.45)));
// Um Pokémon do tracker: a qualidade e a potência são as que dão o HP que ele mostrou, com IV típico e sem refino
function doTracker(p, zmove = null) {
  const { U } = carregar();
  if (!(Number(p?.nivel) > 0) || !(Number(p?.hp) > 0) || !U.SPECIES.has(Number(p.id))) return null;
  const base = { especie: Number(p.id), nivel: nivelReal(Number(p.nivel)), shiny: !!p.shiny, ivs: STATS.map(() => IV_TIPICO), refino: STATS.map(() => 0) };
  const alvo = Number(p.hp) / 18; // HP de luta x1,5 no tabuleiro
  let melhor = null;
  for (let potencia = 1; potencia <= 5; potencia++) for (let q = 0.8; q <= 1.8001; q += 0.02) {
    const hp = U.statsOf({ ...base, potencia, qualidade: q }, Number(p.nivel))?.hp;
    const erro = Math.abs(hp - alvo) / alvo;
    if (hp && (!melhor || erro < melhor.erro - 0.01)) melhor = { erro, potencia, q };
  }
  if (!melhor) return null;
  const s = U.statsOf({ ...base, potencia: melhor.potencia, qualidade: melhor.q }, Number(p.nivel));
  return { id: null, speciesId: base.especie, nome: p.nome ? String(p.nome).slice(0, 40) : undefined, level: base.nivel, quality: Math.round(melhor.q * 1000) / 1000, potencia: melhor.potencia, shiny: base.shiny, ivs: Object.fromEntries(STATS.map((k) => [k, IV_TIPICO])), refino: Object.fromEntries(STATS.map((k) => [k, 0])), ...(zmove ? { tmElemental: zmove, tmFisico: s.atk > s.spAtk } : {}), tmAoe: false };
}
function timeDoTracker(d) {
  const golpes = Array.isArray(d?.golpes) ? d.golpes : []; const tabela = Array.isArray(d?.tabelaGolpes) ? d.tabelaGolpes : [];
  const z = new Map();
  for (const g of golpes) { const m = tabela[g[4]]; if (g[1] === 0 && /^Z-Move /.test(String(m?.nome)) && !z.has(g[2])) z.set(g[2], String(m.tipo).toUpperCase()); }
  return (d?.eu?.pks ?? []).slice(0, 5).map((p, i) => doTracker(p, z.get(i) ?? null)).filter(Boolean);
}
const casasValidas = (l, n) => Array.isArray(l) && l.length === n && l.every((k) => Number.isInteger(k) && k >= 0 && k < 30) && new Set(l).size === n;
// A casa de cada Pokémon deste time, se um time guardado (com casas) tiver os mesmos: pelo id, ou pela espécie
function casasDe(time, conhecidos) {
  for (const g of conhecidos) {
    const c = g.casas?.[0];
    if (!c || !g.time) continue;
    const livres = g.time.map((x, i) => ({ x, casa: c[i] }));
    const l = time.map((f) => {
      let k = livres.findIndex((y) => f.id !== null && f.id !== undefined && y.x.id === f.id);
      if (k < 0) k = livres.findIndex((y) => y.x.speciesId === f.speciesId && !!y.x.shiny === !!f.shiny);
      return k < 0 ? null : livres.splice(k, 1)[0].casa;
    });
    if (casasValidas(l, time.length)) return l;
  }
  return null;
}

const METODOS = {
  guardaDeJogadores() { return (this.jogadoresG ??= abrir(this.arquivo.replace(/[^/\\]+$/, 'jogadores.json'), {})); },
  jogadores() { return this.guardaDeJogadores().get(); },
  // Todos os times guardados deste nick, em qualquer conta sua, do mais novo para o mais velho
  vistosDe(nick) { return Object.keys(this.dados).filter((k) => /^\d+$/.test(k)).flatMap((id) => this.comTime(Number(id))).filter((g) => igual(g.nick, nick)).sort((a, b) => b.em - a.em); },
  // O time procurado vira um "adversário" como os outros
  grupoProcurado(nick) {
    const j = Object.values(this.jogadores()).find((x) => igual(x.nick, nick));
    if (!j) return null;
    const entradas = j.time.map(entrada);
    if (entradas.length < 3 || !entradas.every(Boolean)) return null;
    return { nick: j.nick, time: j.time, entradas, casas: j.casas ? [j.casas] : [], sig: `${j.fonte}:${j.time.map((x) => `${x.id ?? x.speciesId}.${x.level}`).join()}`, em: j.em, procurado: { fonte: j.fonte, em: j.em, stats: j.stats, nivel: j.nivel } };
  },
  async acharJogador(c, texto) {
    const nick = nickDe(texto);
    if (!nick) throw new Error('Escreva o nick do jogador, igual aparece no jogo.');
    const antigo = Object.values(this.jogadores()).find((x) => igual(x.nick, nick));
    if (antigo && Date.now() - antigo.em < VALE_MS && antigo.fonte === 'perfil') return { nick: antigo.nick, fonte: antigo.fonte };
    const [perfil, tracker] = await Promise.all([c.perfil(nick).catch((err) => ({ falha: err })), c.tracker(nick).catch((err) => ({ falha: err }))]);
    const p = perfil.falha ? null : perfil;
    const t = tracker.falha ? null : tracker;
    const vistos = this.vistosDe(nick);
    let time = (p?.time ?? []).slice(0, 5).map(doPerfil).filter(Boolean);
    let fonte = 'perfil';
    if (time.length < 3) { time = timeDoTracker(t?.partida); fonte = 'tracker'; }
    if (time.length < 3 && vistos[0]) { time = vistos[0].time; fonte = 'partida'; }
    if (time.length < 3) {
      if (perfil.falha?.codigo === 'sem-conexao') throw new Error('Esta conta não está conectada ao jogo.');
      if (p || t?.partidas?.length) throw new Error(`${p?.nick ?? nick} não mostra um time de PvP com pelo menos 3 Pokémon.`);
      throw new Error(`Não achei "${nick}". Confira se está escrito igual ao jogo.`);
    }
    const certo = p?.nick ?? vistos[0]?.nick ?? t?.nick ?? nick;
    const ps = t?.partidas ?? [];
    const j = {
      nick: certo, em: Date.now(), fonte, time, nivel: p?.nivel ?? null, casas: casasDe(time, vistos),
      stats: ps.length ? { pontos: ps[0].pontos ?? null, vitorias: ps.filter((x) => x.venci).length, partidas: ps.length, ultima: Date.parse(ps[0].em) || null } : null,
    };
    const m = this.jogadores();
    m[certo.toLowerCase()] = j;
    for (const k of Object.keys(m).sort((a, b) => m[b].em - m[a].em).slice(MAX_GUARDADOS)) delete m[k];
    this.guardaDeJogadores().set(m);
    return { nick: certo, fonte };
  },
  // Onde cada um começa: a casa vista numa partida, ou a que o jogo põe sozinho
  casasDoGrupo(g) {
    if (g.casas?.length) return { casas: g.casas[0], real: true };
    const { T, U } = carregar();
    return { casas: T.posicionar(g.entradas.map(() => null), g.entradas.map((e) => U.baseStats(e))), real: false };
  },
};

module.exports = { METODOS, nickDe, doPerfil, doTracker, timeDoTracker, casasDe, nivelReal };
