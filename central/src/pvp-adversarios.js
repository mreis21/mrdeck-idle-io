// Adversários que você guarda: o nome e as fichas do time dele, copiadas do perfil dele no jogo e coladas aqui.
// Os times que o MRdeck antigo já tinha guardado continuam valendo.
const { entrada, carregar } = require('./motor-pvp');
const { abrir } = require('./guarda');
const { doTexto, separar } = require('./contas');

const MAX_GUARDADOS = 60;
const igual = (a, b) => String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase();
const casasValidas = (l, n) => Array.isArray(l) && l.length === n && l.every((k) => Number.isInteger(k) && k >= 0 && k < 30) && new Set(l).size === n;
function nickDe(texto) { const n = String(texto ?? '').trim().replace(/^@/, '').trim(); return n && n.length <= 30 && !/[\u0000-\u001f"\\<>]/.test(n) ? n : null; }

const METODOS = {
  guardaDeJogadores() { return (this.jogadoresG ??= abrir(this.arquivo.replace(/[^/\\]+$/, 'jogadores.json'), {})); },
  jogadores() { return this.guardaDeJogadores().get(); },
  // No mesmo formato dos times das partidas
  colados() {
    return Object.values(this.jogadores()).map((j) => {
      const entradas = (j.time ?? []).map(entrada);
      if (entradas.length < 3 || !entradas.every(Boolean)) return null;
      return { nick: j.nick, colado: true, pontos: null, venci: null, meus: null, em: j.em, partidas: 0, vitorias: 0, peso: 2, time: j.time, casas: casasValidas(j.casas, j.time.length) ? [j.casas] : [],
        sig: `${j.fonte}:${j.time.map((x) => `${x.id ?? x.speciesId}.${x.level}`).join()}`, entradas, copias: 2 };
    }).filter(Boolean).map((g) => { // se vocês já lutaram, o placar vem junto
      const v = this.placarCom(g.nick);
      return v ? { ...g, partidas: v.partidas, vitorias: v.vitorias, pontos: v.pontos, venci: v.venci } : g;
    });
  },
  placarCom(nick) {
    let r = null;
    for (const id of Object.keys(this.dados).filter((k) => /^\d+$/.test(k))) { const g = this.grupos(Number(id)).find((x) => igual(x.nick, nick)); if (g) r = r ? { ...r, partidas: r.partidas + g.partidas, vitorias: r.vitorias + g.vitorias } : { partidas: g.partidas, vitorias: g.vitorias, pontos: g.pontos, venci: g.venci }; }
    return r;
  },
  grupoProcurado(nick) { return this.colados().find((g) => igual(g.nick, nick)) ?? null; },

  // Cola o time de um adversário: de três a cinco fichas, uma atrás da outra
  guardarAdversario({ nick, texto, casas = null }) {
    const n = nickDe(nick);
    if (!n) throw new Error('Escreva o nick do adversário.');
    const partes = separar(texto);
    const antes = Object.values(this.jogadores()).find((x) => igual(x.nick, n));
    let time = antes?.time ?? [];
    let lidas = 0;
    if (partes.length) {
      const novas = partes.map((p, i) => doTexto(p, partes.length > 1 ? `Ficha ${i + 1}` : 'Ficha').ficha);
      lidas = novas.length;
      // colou o time inteiro: troca tudo; colou um só: entra no lugar dele mesmo ou completa o time
      time = novas.length >= 3 ? novas : [...time.filter((x) => !novas.some((y) => y.id === x.id)), ...novas];
      if (time.length > 5) throw new Error(`${n} já tem cinco Pokémon guardados. Apague o time dele para colar outro.`);
    }
    if (!time.length) throw new Error('Cole pelo menos uma ficha do time dele.');
    const m = this.jogadores();
    m[n.toLowerCase()] = { nick: antes?.nick ?? n, em: Date.now(), fonte: 'colado', time, casas: casasValidas(casas, time.length) ? casas : antes && antes.time.length === time.length ? antes.casas ?? null : null };
    for (const k of Object.keys(m).sort((a, b) => m[b].em - m[a].em).slice(MAX_GUARDADOS)) delete m[k];
    this.guardaDeJogadores().set(m);
    this.mudouTimes();
    return { nick: antes?.nick ?? n, lidas, total: time.length };
  },
  // Onde você viu cada um começar no tabuleiro dele
  posicaoDoAdversario({ nick, casas }) {
    const m = this.jogadores(); const k = Object.keys(m).find((x) => igual(m[x].nick, nick));
    if (!k) throw new Error('Esse adversário não está guardado.');
    if (!casasValidas(casas, m[k].time.length)) throw new Error('Cada Pokémon precisa de uma casa só dele.');
    m[k].casas = casas; this.guardaDeJogadores().set(m); this.mudouTimes();
  },
  apagarAdversario({ nick }) {
    const m = this.jogadores();
    for (const k of Object.keys(m)) if (igual(m[k].nick, nick)) delete m[k];
    this.guardaDeJogadores().set(m);
    this.mudouTimes();
  },
  listaDeAdversarios() { return Object.values(this.jogadores()).sort((a, b) => b.em - a.em).map((j) => ({ nick: j.nick, em: j.em, fonte: j.fonte, total: j.time.length, temCasas: casasValidas(j.casas, j.time.length), time: j.time.map((x) => ({ especie: x.speciesId, nome: x.nome, nivel: x.level, shiny: !!x.shiny })), ...(this.placarCom(j.nick) ?? {}) })); },
  // Onde cada um começa: a casa vista numa partida (ou marcada por você), ou a que o jogo põe sozinho
  casasDoGrupo(g) {
    if (g.casas?.length) return { casas: g.casas[0], real: true };
    const { T, U } = carregar();
    return { casas: T.posicionar(g.entradas.map(() => null), g.entradas.map((e) => U.baseStats(e))), real: false };
  },
};

module.exports = { METODOS, nickDe };
