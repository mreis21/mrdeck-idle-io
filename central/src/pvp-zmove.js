// Qual Z-Move rende mais em cada Pokémon e no time inteiro. Regras do jogo no PvP: o Z-Move tem poder 1.800, recarga de 60 s e
// acerta um alvo só; o tipo é um dos tipos do Pokémon na hora de aplicar; na ficha dá para trocar de graça entre Especial
// (Sp. Atk contra Sp. Def) e Físico (Atk contra Def). O TM em área não muda nada no PvP. O TM do inicial vale metade (900).
// Também monta o time dos torneios com as restrições de cada um.
const { especieDe, nomeDe, entrada, unidades, carregar } = require('./motor-pvp');

const PECA = 'TM Disk Piece'; // o Fragmento de Z-Move no mercado: 10 fazem um Z-Move do tipo que você escolher
const PECAS = 10;
const TORNEIOS = {
  showdown: { nome: 'Showdown', nivelMax: 150, proibe: (p) => (p.shiny ? 'shiny' : p.potencia >= 5 ? 'P5' : lendario(p.speciesId) ? 'lendário' : outland(p.speciesId) ? 'Outland' : p.tmElemental ? 'tem Z-Move' : p.tmAoe ? 'tem TM em área' : null) },
  amador: { nome: 'Campeonato Amador', nivelMax: null, proibe: (p) => (p.shiny ? 'shiny' : p.potencia >= 5 ? 'P5' : lendario(p.speciesId) ? 'lendário' : null) },
};
const outland = (id) => id >= 2001 && id < 2059;
// Lendário e mítico valem x4: a espécie que, sem mais nada, passa muito da própria base
function lendario(id) {
  const { U } = carregar();
  const e = especieDe(id);
  if (!e) return false;
  const s = U.statsOf({ especie: e.id, nivel: 100, potencia: 1, qualidade: 1, shiny: false, ivs: [1, 1, 1, 1, 1, 1], refino: [0, 0, 0, 0, 0, 0] }, 100);
  return !!s && s.hp / (e.b[0] + 2) > 3;
}
const media = (l) => l.reduce((s, v) => s + v, 0) / l.length;

const METODOS = {
  // sem nick: contra todos os times que você enfrenta. Com nick: contra um jogador só.
  async verZmoves(c, nick = null) {
    const luta = (this.time(c) ?? []).filter((x) => x.luta && x.entrada);
    if (!luta.length) throw new Error('Esta conta não tem um time de PvP com Pokémon dentro dela.');
    const alvo = nick ? this.grupoDe(c.id, nick) : null;
    if (nick && !alvo) throw new Error('Não tenho mais o time desse adversário guardado.');
    const gs = alvo ? [{ ...alvo, copias: 1 }] : this.exigeAdversarios(c.id);
    await this.quandoDer();
    return this.comVez(c.id, nick ? `Testando Z-Moves contra ${nick}` : 'Testando os Z-Moves do seu time', async (prog) => {
      const { U } = carregar();
      const es = luta.map((x) => x.entrada); const casas = luta.map((x) => x.casa);
      const { bs } = this.bancaDe(gs);
      const base = unidades(es, casas);
      this.simulador.preparar(base, bs);
      const com = (trocas) => unidades(es.map((e, i) => trocas.get(i) ?? e), casas);
      const N1 = Math.max(400, bs.length * 2); const N2 = Math.max(1200, bs.length * 4);
      // 1) cada tipo e cada categoria em cada Pokémon. Quem já tem o Z-Move do disco só troca a categoria.
      const ops = es.flatMap((e, i) => {
        const doDisco = e.zmove && !e.zInicial;
        const tipos = doDisco ? [e.zmove] : especieDe(e.especie).t;
        return tipos.flatMap((t) => [false, true].map((fisico) => ({ i, tipo: t, fisico, gratis: !!doDisco, e: { ...e, zmove: t, fisico, zInicial: false } })))
          .filter((o) => !(doDisco && o.fisico === e.fisico))
          .concat(e.zmove && e.zInicial ? [{ i, tipo: e.zmove, fisico: !e.fisico, gratis: true, e: { ...e, fisico: !e.fisico } }] : []);
      });
      const [b1, ...r1] = await this.simulador.avaliar([base, ...ops.map((o) => com(new Map([[o.i, o.e]])))], N1, 71e6, false, true);
      ops.forEach((o, k) => { o.chance = r1[k].s / N1; o.ganho1 = (r1[k].s - b1.s) / N1; });
      prog(0.4);
      // 2) a melhor de cada um, com mais lutas
      const melhorDe = (i, gratis) => ops.filter((o) => o.i === i && o.gratis === gratis).sort((a, b) => b.chance - a.chance)[0] ?? null;
      const finais = es.flatMap((_, i) => [melhorDe(i, true), melhorDe(i, false)]).filter(Boolean);
      const [b2, ...r2] = await this.simulador.avaliar([base, ...finais.map((o) => com(new Map([[o.i, o.e]])))], N2, 72e6, true, true);
      const hoje = b2.s / N2;
      finais.forEach((o, k) => { o.chance = r2[k].s / N2; Object.assign(o, this.diferenca(b2.pl, r2[k].pl)); });
      prog(0.65);
      const vale = (o) => !!o && o.media > Math.max(0.004, o.margem);
      // 3) as trocas de graça juntas, e depois os Z-Moves novos na ordem em que mais ajudam
      const feitas = new Map(finais.filter((o) => o.gratis && vale(o)).map((o) => [o.i, o.e]));
      const deGraca = feitas.size;
      let atual = hoje;
      if (deGraca) atual = (await this.simulador.avaliar([com(feitas)], N2, 72e6, false, true))[0].s / N2;
      const comTrocas = atual;
      const faltam = finais.filter((o) => !o.gratis);
      const ordem = [];
      for (let volta = 0; faltam.length && volta < 5; volta++) {
        const l = faltam.map((o) => new Map([...feitas, [o.i, o.e]]));
        const rs = await this.simulador.avaliar(l.map(com), N1, 73e6 + volta * 1e5, false, true);
        const m = rs.reduce((q, r, k) => (r.s > rs[q].s ? k : q), 0);
        const [o] = faltam.splice(m, 1);
        feitas.set(o.i, o.e);
        const antes = atual;
        atual = (await this.simulador.avaliar([com(feitas)], N2, 72e6, false, true))[0].s / N2;
        ordem.push({ id: luta[o.i].id, nome: luta[o.i].ficha.nome ?? nomeDe(es[o.i].especie), especie: es[o.i].especie, shiny: es[o.i].shiny, tipo: o.tipo, fisico: o.fisico, antes, chance: atual });
        prog(0.65 + 0.07 * (volta + 1));
      }
      const r = {
        em: Date.now(), nick, chave: this.chaveZ(luta), hoje, comTrocas, total: atual, ordem,
        lista: luta.map((x, i) => {
          const e = es[i]; const s = U.statsOf(e, U.battleLevel(e.nivel));
          const troca = finais.find((o) => o.i === i && o.gratis); const novo = finais.find((o) => o.i === i && !o.gratis);
          return {
            id: x.id, nome: x.ficha.nome ?? nomeDe(e.especie), especie: e.especie, shiny: e.shiny, nivel: e.nivel, tipos: especieDe(e.especie).t, atk: s.atk, spAtk: s.spAtk,
            tem: e.zmove ? { tipo: e.zmove, fisico: e.fisico, inicial: e.zInicial } : null, troca: vale(troca) ? { fisico: troca.fisico, chance: troca.chance, ganho: troca.media } : null,
            melhor: novo ? { tipo: novo.tipo, fisico: novo.fisico, chance: novo.chance, ganho: novo.media, vale: vale(novo) } : null,
            opcoes: ops.filter((o) => o.i === i && !o.gratis).map((o) => ({ tipo: o.tipo, fisico: o.fisico, ganho: o.ganho1 })).sort((a, b) => b.ganho - a.ganho),
          };
        }),
        preco: this.precoPeca?.(c, PECA) ?? null, pecas: PECAS,
      };
      if (!nick) { this.de(c.id).zmoves = r; this.salvar(); }
      return r;
    });
  },
  chaveZ(luta) { return luta.map((x) => [x.id, x.entrada.nivel, x.entrada.zmove, x.entrada.fisico ? 1 : 0, x.casa].join('.')).sort().join(); },
  zmovesDe(c) {
    const z = this.de(c.id).zmoves;
    return z ? { ...z, velha: z.chave !== this.chaveZ((this.time(c) ?? []).filter((x) => x.luta && x.entrada)) } : null;
  },

  // O melhor time que pode entrar num torneio, com o que há na conta. Os adversários são os do Ranqueado, com as mesmas restrições.
  async timeDeTorneio(c, modo) {
    const R = TORNEIOS[modo];
    if (!R) throw new Error('Não conheço esse torneio.');
    const cap = (e) => (R.nivelMax && e.nivel > R.nivelMax ? { ...e, nivel: R.nivelMax } : e);
    const teto = Number(c.estado?.level) > 0 ? Number(c.estado.level) + 5 : Infinity;
    const fora = {}; const noTime = new Set(this.info.get(c.id)?.time ?? []); // quem já luta no Ranqueado pode, com certeza
    const podem = [];
    for (const p of c.estado?.pokemons ?? []) {
      const e = entrada(p);
      if (!e) continue;
      if (p.level > teto && !p.starter && !noTime.has(p.id)) { fora['acima do nível do treinador'] = (fora['acima do nível do treinador'] ?? 0) + 1; continue; }
      const m = R.proibe(p);
      if (m) { fora[m] = (fora[m] ?? 0) + 1; continue; }
      podem.push({ id: p.id, ficha: p, entrada: cap(e), nivelReal: e.nivel });
    }
    if (!podem.length) throw new Error(`Nenhum Pokémon desta conta pode entrar no ${R.nome}: todos têm alguma proibição (${Object.entries(fora).map(([m, n]) => `${n} ${m}`).join(', ')}).`);
    const gs = this.exigeAdversarios(c.id).map((g) => {
      const es = g.entradas.filter((e) => !lendario(e.especie) && !(modo === 'showdown' && outland(e.especie))).map((e) => cap({ ...e, shiny: false, potencia: Math.min(4, e.potencia), ...(modo === 'showdown' ? { zmove: null, aoe: false } : {}) }));
      return { ...g, entradas: es, casas: [] };
    }).filter((g) => g.entradas.length >= 3);
    if (gs.length < 3) throw new Error('Ainda não conheço times suficientes para comparar neste torneio.');
    await this.quandoDer();
    return this.comVez(c.id, `Montando o time do ${R.nome}`, async (prog) => {
      const { U, T } = carregar();
      // muitos Pokémon na conta: os 60 que mais aguentam e batem pela conta simples vão para os duelos
      const forca = (x) => { const s = U.statsOf(x.entrada, U.battleLevel(x.entrada.nivel)); return s.hp * (s.def + s.spDef) * Math.max(s.atk, s.spAtk); };
      const l = podem.sort((a, b) => forca(b) - forca(a)).slice(0, 60);
      const d = await this.duelos(l.map((x) => x.entrada), this.amostra(gs), 3);
      l.forEach((x, i) => { x.duelo = d[i]; });
      l.sort((a, b) => b.duelo - a.duelo);
      prog(0.3);
      const luta = l.slice(0, 5);
      const casas = T.posicionar(luta.map(() => null), luta.map((x) => U.baseStats(x.entrada)));
      const r = await this.melhorTimeDaConta(c, { luta, banco: l.slice(5, 17), casas, gs, prog: (p) => prog(0.3 + (p - 0.6) * 1.7) });
      const N = 1200;
      this.simulador.preparar(unidades(luta.map((x) => x.entrada), casas), this.bancaDe(gs).bs);
      const ids = r?.time ?? luta.map((x, i) => ({ id: x.id, casa: casas[i] }));
      const xs = ids.map((t) => ({ ...l.find((x) => x.id === t.id), casa: t.casa }));
      const [f] = await this.simulador.avaliar([unidades(xs.map((x) => x.entrada), xs.map((x) => x.casa))], N, 81e6, false, true);
      return {
        em: Date.now(), modo, nome: R.nome, nivelMax: R.nivelMax, chance: f.s / N, podem: podem.length, fora, nivelMedio: media(xs.map((x) => x.entrada.nivel)),
        time: xs.map((x) => ({ id: x.id, nome: x.ficha.nome ?? nomeDe(x.entrada.especie), especie: x.entrada.especie, shiny: false, nivel: x.nivelReal, lutaComo: x.entrada.nivel, potencia: x.entrada.potencia, casa: x.casa, duelo: x.duelo })),
      };
    });
  },
};

module.exports = { METODOS, TORNEIOS, PECA, PECAS, lendario };
