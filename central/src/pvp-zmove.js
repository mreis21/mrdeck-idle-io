// Qual Z-Move rende mais em cada Pokémon e no time inteiro. Regras do jogo no PvP: o Z-Move tem poder 1.800, recarga de 60 s e
// acerta um alvo só; o tipo é um dos tipos do Pokémon na hora de aplicar; na ficha dá para trocar de graça entre Especial
// (Sp. Atk contra Sp. Def) e Físico (Atk contra Def). O TM em área não muda nada no PvP. O TM do inicial vale metade (900).
const { especieDe, nomeDe, unidades, carregar } = require('./motor-pvp');

const PECA = 'TM Disk Piece'; // o Fragmento de Z-Move no mercado: 10 fazem um Z-Move do tipo que você escolher
const PECAS = 10;
// Lendário e mítico valem x4: a espécie que, sem mais nada, passa muito da própria base
function lendario(id) {
  const { U } = carregar();
  const e = especieDe(id);
  if (!e) return false;
  const s = U.statsOf({ especie: e.id, nivel: 100, potencia: 1, qualidade: 1, shiny: false, ivs: [1, 1, 1, 1, 1, 1], refino: [0, 0, 0, 0, 0, 0] }, 100);
  return !!s && s.hp / (e.b[0] + 2) > 3;
}

const METODOS = {
  async verZmoves(c) {
    const luta = this.exigeTime(c);
    return this.comVez(c.id, 'Testando os Z-Moves do seu time', async (prog) => {
      const gs = this.treino(luta, 60);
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
        em: Date.now(), chave: this.chaveZ(luta), hoje, comTrocas, total: atual, ordem,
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
      this.de(c.id).zmoves = r; this.salvar();
      return r;
    });
  },
  chaveZ(luta) { return luta.map((x) => [x.id, x.entrada.nivel, x.entrada.zmove, x.entrada.fisico ? 1 : 0, x.casa].join('.')).sort().join(); },
  zmovesDe(c) {
    const z = this.de(c.id).zmoves;
    return z ? { ...z, velha: z.chave !== this.chaveZ((this.time(c) ?? []).filter((x) => x.entrada)) } : null;
  },
};

module.exports = { METODOS, PECA, PECAS, lendario };
