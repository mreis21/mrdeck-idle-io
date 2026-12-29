// Dicas de melhora: a força de 1 a 10 do seu time e de cada um dos seus cinco, e o que mais sobe. Também compara dois Pokémons.
// A nota sai de lutas simuladas contra times de treino do mesmo porte (treino.js): 5,5 = ganha metade; 10 = ganha todas.
const { entrada, unidades, especieDe, nomeDe } = require('./motor-pvp');
const { horasAte, FOLGA_TREINADOR } = require('./nucleo-xp');

const MAX_AMOSTRA = 60;
const LIVRES = [9, 10, 2, 3, 17, 18];
const nota10 = (chance) => Math.round((1 + 9 * Math.min(1, Math.max(0, chance))) * 10) / 10;
const TIPOS = ['NORMAL', 'FIRE', 'WATER', 'ELECTRIC', 'GRASS', 'ICE', 'FIGHTING', 'POISON', 'GROUND', 'FLYING', 'PSYCHIC', 'BUG', 'ROCK', 'GHOST', 'DRAGON', 'DARK', 'STEEL', 'FAIRY'];

// As formas finais de uma espécie (Charmander -> Charizard), sem as Megas
function finais(especie, vistos = new Set()) {
  const e = especieDe(especie);
  if (!e || vistos.has(e.id)) return [];
  vistos.add(e.id);
  const prox = (e.evo ?? []).map(especieDe).filter((x) => x && !/^Mega /.test(x.n));
  return prox.length ? [...new Set(prox.flatMap((x) => finais(x.id, vistos)))] : [e.id];
}
// O mesmo Pokémon (IVs, qualidade, potência, shiny e refino iguais) já evoluído e no nível dado: uma versão para cada forma final
const projetar = (e, nivel) => finais(e.especie).map((especie) => ({ ...e, especie, nivel: Math.max(e.nivel, Math.round(nivel)) }));

const METODOS = {
  // Pokémon dos times de treino, sem repetir
  amostra(gs) {
    const l = []; const vistos = new Set();
    for (const g of gs) for (const e of g.entradas) { const k = `${e.especie}:${e.nivel}`; if (!vistos.has(k)) { vistos.add(k); l.push(e); } }
    const passo = Math.max(1, l.length / MAX_AMOSTRA);
    return Array.from({ length: Math.min(l.length, MAX_AMOSTRA) }, (_, i) => l[Math.floor(i * passo)]);
  },
  // Chance de cada um em duelos de um contra um com a amostra
  async duelos(es, pool, voltas = 4) {
    const bs = pool.map((e) => unidades([e]));
    this.simulador.preparar(bs[0], bs);
    const n = bs.length * voltas;
    const rs = await this.simulador.avaliar(es.map((e) => unidades([e])), n, 11e6, false, true);
    return rs.map((r) => r.s / n);
  },

  // Nota de cada um do time e do time todo, quem faz mais falta e o que mais ajudaria
  async medirForca(c, { porHora = null } = {}) {
    const luta = this.exigeTime(c);
    return this.comVez(c.id, 'Vendo o que melhora o seu time', async (prog) => {
      const gs = this.treino(luta, 60); const pool = this.amostra(gs);
      const casas = luta.map((x) => x.casa); const es = luta.map((x) => x.entrada);
      const ch = await this.duelos(es, pool);
      prog(0.15);
      const { bs } = this.bancaDe(gs);
      const base = unidades(es, casas);
      const N = 1440;
      const av = (l, n = N, ini = 12e6, placar = true) => this.simulador.avaliar(l, n, ini, placar, true);
      this.simulador.preparar(base, bs);
      const [hoje] = await av([base]);
      const chance = hoje.s / N;
      // quanto cada um faz falta: o time sem ele
      const sem = luta.length > 1 ? await av(luta.map((_, i) => base.filter((_u, j) => j !== i))) : [];
      prog(0.35);
      const melhorias = await this.verMelhorias(c, { luta, casas, hoje, pool, av, base, bs, N, porHora });
      prog(0.95);
      const r = {
        em: Date.now(), time: luta.map((x) => x.id).sort().join(), chance, nota: nota10(chance), incompleto: luta.length < 5,
        pokemons: luta.map((x, i) => ({ id: x.id, especie: x.entrada.especie, nome: x.ficha.nome ?? nomeDe(x.entrada.especie), nivel: x.entrada.nivel, potencia: x.entrada.potencia, shiny: x.entrada.shiny, nota: nota10(ch[i]), falta: sem[i] ? Math.max(0, this.diferenca(sem[i].pl, hoje.pl).media) : null })).sort((a, b) => (b.falta ?? 0) - (a.falta ?? 0)),
        melhorias,
      };
      this.de(c.id).forca = r;
      this.salvar();
      return r;
    });
  },

  // Testa, um de cada vez, o que dá para mudar em cada Pokémon do time
  async verMelhorias(c, { luta, casas, hoje, pool, av, base, bs, N, porHora }) {
    const teto = (Number(c.estado?.level) || 0) + FOLGA_TREINADOR;
    const ideias = [];
    for (const [i, x] of luta.entries()) {
      const e = x.entrada; const nome = x.ficha.nome ?? nomeDe(e.especie);
      const por = (tipo, texto, novo, extra = {}) => ideias.push({ i, nome, tipo, texto, novo, ...extra });
      for (const f of finais(e.especie)) if (f !== especieDe(e.especie).id) por('evoluir', `Evoluir para ${nomeDe(f)}`, { ...e, especie: f });
      const alvo = Math.min(teto, Math.round(e.nivel * 1.3));
      if (alvo >= e.nivel * 1.05) por('nivel', `Upar do nível ${e.nivel.toLocaleString('pt-BR')} para o ${alvo.toLocaleString('pt-BR')}`, { ...e, nivel: alvo }, { horas: horasAte(e.nivel, alvo, porHora) });
      por('refino', 'Mais 10 de refino no HP', { ...e, refino: e.refino.map((v, k) => (k === 0 ? v + 10 : v)) });
      const ataque = this.ataqueDe(x.ficha);
      por('refino', `Mais 10 de refino no ${ataque === 3 ? 'ataque especial' : 'ataque'}`, { ...e, refino: e.refino.map((v, k) => (k === ataque ? v + 10 : v)) });
    }
    // Z-Move: um dos tipos do Pokémon, Especial ou Físico; escolhe o melhor nos duelos. Quem já tem pode trocar a categoria de graça.
    const z = luta.flatMap((x, i) => (x.entrada.zmove ? [] : especieDe(x.entrada.especie).t.filter((t) => TIPOS.includes(t)).flatMap((t) => [false, true].map((fisico) => ({ i, t, novo: { ...x.entrada, zmove: t, fisico } })))));
    luta.forEach((x, i) => { const e = x.entrada; if (e.zmove) ideias.push({ i, nome: x.ficha.nome ?? nomeDe(e.especie), tipo: 'categoria', texto: `Trocar o Z-Move para ${e.fisico ? 'Especial' : 'Físico'}, de graça na ficha dele`, novo: { ...e, fisico: !e.fisico } }); });
    if (z.length) {
      const d = await this.duelos(z.map((x) => x.novo), pool, 2);
      for (const i of new Set(z.map((x) => x.i))) { let m = null; z.forEach((x, k) => { if (x.i === i && (!m || d[k] > m.d)) m = { ...x, d: d[k] }; }); ideias.push({ i, nome: luta[i].ficha.nome ?? nomeDe(luta[i].entrada.especie), tipo: 'zmove', texto: `Colocar um Z-Move ${m.novo.fisico ? 'Físico' : 'Especial'}`, z: m.t, novo: m.novo }); }
      this.simulador.preparar(base, bs);
    }
    if (!ideias.length) return [];
    const rs = await av(ideias.map((x) => unidades(luta.map((y, j) => (j === x.i ? x.novo : y.entrada)), casas)));
    return ideias.map((x, k) => ({ id: luta[x.i].id, nome: x.nome, tipo: x.tipo, texto: x.texto, z: x.z ?? null, horas: x.horas ?? null, chance: rs[k].s / N, nota: nota10(rs[k].s / N), ...this.diferenca(hoje.pl, rs[k].pl) }))
      .filter((x) => x.media > x.margem && x.media > 0.005).sort((a, b) => b.media - a.media).slice(0, 10);
  },

  forcaDe(c) {
    const f = this.de(c.id).forca;
    if (!f) return null;
    return { ...f, velha: f.time !== (this.time(c) ?? []).map((x) => x.id).sort().join() };
  },

  // Dois Pokémon frente a frente: duelo direto, nota de cada um contra os adversários e o que cada um faria no seu time
  async compararPvp(c, a, b) {
    const ea = entrada(a); const eb = entrada(b);
    if (!ea || !eb) throw new Error('Não conheço um desses Pokémons ainda.');
    return this.comVez(c?.id ?? 0, 'Comparando os dois', async (prog) => {
      const ub = unidades([eb]);
      this.simulador.preparar(ub, [ub]);
      const [d] = await this.simulador.avaliar([unidades([ea])], 400, 21e6, false, true);
      prog(0.2);
      const r = { duelo: d.s / 400, notas: null, noTime: null };
      const luta = c ? (this.time(c) ?? []).filter((x) => x.entrada) : [];
      const gs = this.treino(luta.length ? luta : [{ entrada: ea }, { entrada: eb }]);
      const ns = await this.duelos([ea, eb], this.amostra(gs), 6);
      r.notas = ns.map(nota10);
      prog(0.45);
      if (!luta.length) return r;
      const casas = luta.map((x) => x.casa);
      const { bs } = this.bancaDe(gs);
      const base = unidades(luta.map((x) => x.entrada), casas);
      this.simulador.preparar(base, bs);
      const N = Math.max(1000, bs.length * 4);
      const cands = [];
      for (const [q, e] of [ea, eb].entries()) {
        luta.forEach((x, i) => cands.push({ q, sai: x, time: unidades(luta.map((y, j) => (j === i ? e : y.entrada)), casas) }));
        if (luta.length < 5) cands.push({ q, sai: null, time: unidades([...luta.map((x) => x.entrada), e], [...casas, LIVRES.find((k) => !casas.includes(k))]) });
      }
      const rs = await this.simulador.avaliar([base, ...cands.map((x) => x.time)], N, 22e6, true, true);
      r.hoje = rs[0].s / N;
      r.noTime = [0, 1].map((q) => { let m = null; cands.forEach((x, i) => { if (x.q === q && (!m || rs[i + 1].s > m.s)) m = { s: rs[i + 1].s, sai: x.sai?.ficha.nome ?? null, dif: this.diferenca(rs[0].pl, rs[i + 1].pl) }; }); return { chance: m.s / N, sai: m.sai, ganho: m.dif.media, margem: m.dif.margem }; });
      return r;
    });
  },

  // Quanto o nível pesa para um Pokémon: hoje, com a média do treino e com 30% a mais. Pergunta curta, não espera a vez.
  async nivelDe(c, e) {
    const pool = this.amostra(this.treino(this.time(c)?.filter((x) => x.entrada).length ? this.exigeTime(c) : [{ entrada: e }]));
    const ref = Math.round([...pool].sort((a, b) => a.nivel - b.nivel)[Math.floor(pool.length / 2)].nivel); const alvo = Math.round(e.nivel * 1.3);
    const bs = pool.map((x) => unidades([x])); const n = bs.length * 6;
    const [hoje, igual, mais] = (await this.simulador.avaliar([e, { ...e, nivel: ref }, { ...e, nivel: alvo }].map((x) => unidades([x])), n, 11e6, false, true, bs)).map((r) => r.s / n);
    return { nivel: e.nivel, ref, alvo, hoje, igual, mais, tempo: this.horasDeCasa?.(c, e.nivel, alvo) ?? null };
  },
};

module.exports = { METODOS, finais, projetar, nota10 };
