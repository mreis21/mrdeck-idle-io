// Contra um adversário: a melhor formação com o que há na conta, e que tipo de Pokémon ganharia mais dele.
// Também o que falta ao seu time contra todos os adversários.
const { entrada, unidades, especieDe, nomeDe, carregar } = require('./motor-pvp');
const { FOLGA_TREINADOR } = require('./nucleo-xp');
const { nomeDaPassiva } = require('./passivas');
const { finais } = require('./pvp-forca');

const LIVRES = [9, 10, 2, 3, 17, 18];
const mediana = (l) => { const s = [...l].sort((a, b) => a - b); return s[Math.floor((s.length - 1) / 2)]; };
const maiores = (l, rs, n) => l.map((x, i) => [rs[i].s, x]).sort((a, b) => b[0] - a[0]).slice(0, n).map((x) => x[1]);

let comuns = null;
// Formas finais que qualquer um pode ter: sem Megas, lendários e formas especiais (essas só entram se um adversário seu usa)
function especiesComuns() {
  if (comuns) return comuns;
  const { U } = carregar();
  const lendario = (e) => { const s = U.statsOf({ especie: e.id, nivel: 1000, potencia: 1, qualidade: 1, shiny: false, ivs: [1, 1, 1, 1, 1, 1], refino: [0, 0, 0, 0, 0, 0] }, 1000); return s && s.atk > (e.b[1] + 2) * 10 * 2; };
  comuns = [...new Set([...U.SPECIES.values()].filter((e) => e.id < 1100 && !/^Mega /.test(e.n) && e.b.reduce((s, v) => s + v, 0) >= 400 && !lendario(e)).flatMap((e) => finais(e.id)))].filter((id) => id < 1100);
  return comuns;
}
// Quantos deste time apanham mais do tipo
function bateEm(tipo, time) {
  const { SE, NVE, IMUNE } = carregar().M;
  return time.filter((e) => especieDe(e.especie).t.reduce((s, t) => s + (SE[tipo]?.includes(t) ? 1 : NVE[tipo]?.includes(t) ? -1 : IMUNE[tipo]?.includes(t) ? -2 : 0), 0) > 0).map((e) => nomeDe(e.especie));
}

const METODOS = {
  lutadores(c) {
    const time = this.time(c);
    if (!time) throw new Error('Monte primeiro o time desta conta.');
    const luta = time.filter((x) => x.luta && x.entrada);
    if (!luta.length) throw new Error('Monte primeiro o time desta conta.');
    const minimo = Number(this.info.get(c.id)?.regras?.nivelMin) || 150;
    const teto = Number(c.estado.level) > 0 ? Number(c.estado.level) + FOLGA_TREINADOR : Infinity;
    const noTime = new Set(time.map((x) => x.id));
    const banco = (c.estado.pokemons ?? []).filter((p) => !noTime.has(p.id) && p.level >= minimo && (p.starter || p.level <= teto)).map((p) => ({ id: p.id, ficha: p, entrada: entrada(p) })).filter((x) => x.entrada).sort((a, b) => b.ficha.level - a.ficha.level).slice(0, 40);
    return { luta, banco };
  },
  // O procurado pelo nick vale mais que a última partida, se for mais novo: é o time dele de agora
  grupoDe(id, nick) {
    const p = this.grupoProcurado(nick);
    const g = this.grupoVisto(id, nick);
    return p && (!g || p.em >= g.em) ? { ...p, casas: p.casas.length ? p.casas : [] } : g;
  },
  grupoVisto(id, nick) { return this.comTime(id).find((g) => g.nick === nick) ?? this.comTime(this.fonteDe(id)).find((g) => g.nick === nick) ?? null; },

  // O que a diferença de nível está fazendo. Tudo com o time e as casas de hoje, contra o time que já está no simulador.
  // No PvP o jogo encurta os níveis (o dobro de nível vira uns 37% a mais), então o número que vale é o de dentro da luta.
  async estudarNiveis(c, luta, casas, deles, hoje, { N = 300 } = {}) {
    const { U } = carregar();
    const media = (l) => l.reduce((s, v) => s + v, 0) / l.length;
    const es = luta.map((x) => x.entrada);
    const [meu, dele] = [media(es.map((e) => e.nivel)), media(deles.map((e) => e.nivel))];
    const comNivel = (f) => unidades(es.map((e) => ({ ...e, nivel: Math.max(1, Math.round(f(e))) })), casas);
    const teto = (Number(c.estado?.level) || 0) + FOLGA_TREINADOR;
    const fatores = hoje < 0.5 ? [1.2, 1.5, 2, 3] : [0.85, 0.7, 0.5];
    const sobe = luta.map((x) => ({ x, para: Math.min(teto, Math.round(x.entrada.nivel * 1.3)) })).filter((y) => y.para >= y.x.entrada.nivel * 1.03);
    const rodar = async (l, n) => (await this.simulador.avaliar(l, n, 51e6, false, true)).map((r) => r.s / n);
    const rs = await rodar([comNivel(() => dele), ...sobe.map((y) => unidades(es.map((e, i) => (luta[i] === y.x ? { ...e, nivel: y.para } : e)), casas))], N);
    // primeiro ponto em que passa (ou cai) da metade das lutas: acha o trecho com poucos testes e depois olha dentro dele
    const passou = (s) => (hoje < 0.5 ? s >= 0.5 : s < 0.5);
    const largos = await rodar(fatores.map((f) => comNivel((e) => e.nivel * f)), Math.ceil(N / 2));
    const k = largos.findIndex(passou);
    let vira = null;
    if (k >= 0) {
      const [a, b] = [k ? fatores[k - 1] : 1, fatores[k]];
      const meio = [a + (b - a) / 3, a + ((b - a) * 2) / 3];
      const pts = [[a, k ? largos[k - 1] : hoje], ...(await rodar(meio.map((f) => comNivel((e) => e.nivel * f)), Math.ceil(N / 2))).map((s, i) => [meio[i], s]), [b, largos[k]]];
      const i = pts.findIndex(([, s], j) => j && passou(s));
      const [[f0, s0], [f1, s1]] = [pts[i - 1], pts[i]];
      vira = s1 === s0 ? f1 : Math.min(Math.max(f0, f1), Math.max(Math.min(f0, f1), f0 + ((0.5 - s0) / (s1 - s0)) * (f1 - f0)));
    }
    return {
      meu, dele, meuPvp: media(es.map((e) => U.battleLevel(e.nivel))), delePvp: media(deles.map((e) => U.battleLevel(e.nivel))), igual: rs[0], vira, limite: fatores.at(-1),
      upar: sobe.map((y, i) => ({ id: y.x.id, nome: y.x.ficha.nome ?? nomeDe(y.x.entrada.especie), especie: y.x.entrada.especie, shiny: !!y.x.ficha.shiny, de: y.x.entrada.nivel, para: y.para, chance: rs[1 + i], tempo: this.horasDeCasa?.(c, y.x.entrada.nivel, y.para) ?? null }))
        .filter((y) => y.chance - hoje > 0.02).sort((a, b) => b.chance - a.chance).slice(0, 3),
    };
  },
  // Suas partidas guardadas, pela diferença entre o nível médio do time dele e o do seu time de hoje
  porNivel(c) {
    const es = (this.time(c) ?? []).filter((x) => x.luta && x.entrada).map((x) => x.entrada.nivel);
    if (!es.length) return null;
    const media = (l) => l.reduce((s, v) => s + v, 0) / l.length;
    const meu = media(es);
    const f = [{ k: 'acima', n: 0, v: 0 }, { k: 'parecido', n: 0, v: 0 }, { k: 'abaixo', n: 0, v: 0 }];
    const deles = [];
    for (const p of this.partidas(c.id)) {
      const ns = (p.time ?? []).map((x) => x.level).filter((v) => v > 0);
      if (ns.length < 3) continue;
      const m = media(ns); deles.push(m);
      const y = f[m > meu * 1.2 ? 0 : m < meu * 0.8 ? 2 : 1];
      y.n++; if (p.venci) y.v++;
    }
    return deles.length >= 10 ? { meu, dele: mediana(deles), faixas: f, total: deles.length } : null;
  },
  // Um Pokémon seu, no nível de hoje, no nível de quem você enfrenta e com 30% a mais
  async nivelDe(c, e) {
    const pool = this.amostra(this.exigeAdversarios(c.id));
    const ref = mediana(pool.map((x) => x.nivel));
    const alvo = Math.round(e.nivel * 1.3);
    // pergunta curta, com os próprios adversários: não espera a conferência automática acabar
    const bs = pool.map((x) => unidades([x]));
    const n = bs.length * 6;
    const [hoje, igual, mais] = (await this.simulador.avaliar([e, { ...e, nivel: ref }, { ...e, nivel: alvo }].map((x) => unidades([x])), n, 11e6, false, true, bs)).map((r) => r.s / n);
    return { nivel: e.nivel, ref, alvo, hoje, igual, mais, tempo: this.horasDeCasa?.(c, e.nivel, alvo) ?? null };
  },

  // Que tipo de Pokémon ganharia mais: põe cada espécie, do porte do seu time, no lugar de quem menos ajuda
  // `folga`: hoje o time já ganha quase sempre; aí o que separa um do outro são os duelos.
  async tipoIdeal(time, casas, pool, bs, sai, usados, prog, { finas = 400, folga = false } = {}) {
    const es = time.map((x) => x.entrada);
    const molde = { uid: null, nivel: mediana(es.map((e) => e.nivel)), potencia: mediana(es.map((e) => e.potencia)), qualidade: mediana(es.map((e) => e.qualidade)), shiny: es.filter((e) => e.shiny).length > es.length / 2, ivs: [20, 20, 20, 20, 20, 20], refino: [0, 0, 0, 0, 0, 0], zmove: null, zInicial: false, fisico: false, aoe: false };
    // só quem dá para encontrar: o que já foi vendido no mercado, ou o que um adversário usa
    const vendidas = new Set((this.vendidas?.() ?? []).flatMap((id) => finais(id)));
    const comuns = especiesComuns();
    const achaveis = comuns.filter((id) => vendidas.has(id));
    const ids = [...new Set([...(achaveis.length >= 60 ? achaveis : comuns), ...usados])];
    const cand = ids.map((especie) => ({ ...molde, especie }));
    const d = await this.duelos(cand, pool, Math.max(1, Math.round(24 / pool.length)));
    prog(0.35);
    const duelo = new Map(cand.map((e, i) => [e.especie, d[i]]));
    const melhores = cand.map((e, i) => [d[i], e]).sort((a, b) => b[0] - a[0]).slice(0, 48).map((x) => x[1]);
    const montar = (e) => (time.length < 5 ? unidades([...es, e], [...casas, LIVRES.find((k) => !casas.includes(k))]) : unidades(es.map((y, j) => (j === sai ? e : y)), casas));
    this.simulador.preparar(unidades(es, casas), bs);
    const valor = (x) => (folga ? 0 : x.s) + 0.3 * duelo.get(x.e.especie); // empate no time: decide quem ganha mais duelos
    const r1 = await this.simulador.avaliar(melhores.map(montar), 96, 41e6, false, true);
    prog(0.7);
    const top = melhores.map((e, i) => ({ e, s: r1[i].s / 96 })).sort((a, b) => valor(b) - valor(a));
    const r2 = await this.simulador.avaliar(top.slice(0, 18).map((x) => montar(x.e)), finas, 42e6, false, true);
    top.slice(0, 18).forEach((x, i) => { x.s = r2[i].s / finas; });
    // os duelos dos finalistas, com mais lutas
    const d2 = await this.duelos(top.slice(0, 18).map((x) => x.e), pool, Math.max(2, Math.round(200 / pool.length)));
    top.slice(0, 18).forEach((x, i) => { duelo.set(x.e.especie, d2[i]); });
    const fim = top.slice(0, 18).sort((a, b) => valor(b) - valor(a));
    // nota do tipo: a média dos três melhores que têm esse tipo
    const tipos = [...new Set(fim.flatMap((x) => especieDe(x.e.especie).t))].map((tipo) => { const l = fim.filter((x) => especieDe(x.e.especie).t.includes(tipo)).slice(0, 3); return { tipo, n: l.length, valor: l.reduce((s, x) => s + valor(x), 0) / l.length, chance: l.reduce((s, x) => s + x.s, 0) / l.length, bate: bateEm(tipo, pool) }; })
      .filter((x) => x.n >= 2).sort((a, b) => b.valor - a.valor).slice(0, 3);
    return {
      molde: { nivel: molde.nivel, potencia: molde.potencia, qualidade: molde.qualidade, shiny: molde.shiny }, sai: time.length < 5 ? null : time[sai].ficha.nome ?? nomeDe(es[sai].especie),
      tipos: tipos.map((x) => ({ tipo: x.tipo, chance: x.chance, bate: [...new Set(x.bate)].slice(0, 5), quantos: x.bate.length, de: pool.length })),
      exemplos: fim.slice(0, 5).sort((a, b) => (folga ? duelo.get(b.e.especie) - duelo.get(a.e.especie) : b.s - a.s)).map((x) => ({ especie: x.e.especie, nome: nomeDe(x.e.especie), tipos: especieDe(x.e.especie).t, chance: x.s, duelo: duelo.get(x.e.especie), passiva: nomeDaPassiva(x.e.especie) })),
      passivas: [...new Set(fim.slice(0, 8).map((x) => nomeDaPassiva(x.e.especie)).filter(Boolean))].slice(0, 3),
    };
  },

  async verRival(c, nick) {
    const g = this.grupoDe(c.id, nick);
    if (!g) throw new Error('Não tenho mais o time desse adversário guardado.');
    const { luta, banco } = this.lutadores(c);
    const chave = ['n2', g.sig, g.entradas.map((e) => e.nivel).join('.'), g.casas[0]?.join('.') ?? '', luta.map((x) => `${x.id}:${x.casa}:${x.entrada.nivel}`).join(), banco.map((x) => x.id).sort().join()].join('|');
    const vistos = (this.de(c.id).vistos ??= {});
    if (vistos[nick]?.chave === chave) return { ...vistos[nick].r, grupo: g };
    await this.quandoDer();
    return this.comVez(c.id, `Estudando ${nick}`, async (prog) => {
      const { bs } = this.bancaDe([{ ...g, copias: 1 }]);
      const casas = luta.map((x) => x.casa);
      const todos = [...luta, ...banco];
      const d = await this.duelos(todos.map((x) => x.entrada), g.entradas, 8);
      todos.forEach((x, i) => { x.duelo = d[i]; });
      const dDele = await this.duelos(g.entradas, luta.map((x) => x.entrada), 8);
      prog(0.08);
      const base = unidades(luta.map((x) => x.entrada), casas);
      this.simulador.preparar(base, bs);
      const un = (x) => unidades(x.m.map((y) => y.entrada), x.k);
      const av = (l, n, ini, placar = false) => this.simulador.avaliar(l.map(un), n, ini, placar, true);
      // 1) quem entra: troca um por um enquanto a chance subir
      let atual = { m: [...luta], k: [...casas] };
      const opcoes = [...banco].sort((a, b) => b.duelo - a.duelo).slice(0, 10);
      for (let volta = 0; volta < 4; volta++) {
        const fora = [...opcoes, ...luta].filter((b) => !atual.m.some((x) => x.id === b.id));
        const l = fora.flatMap((b) => atual.m.map((_, i) => ({ m: atual.m.map((x, j) => (j === i ? b : x)), k: atual.k })));
        if (atual.m.length < 5) for (const b of fora) l.push({ m: [...atual.m, b], k: [...atual.k, LIVRES.find((k) => !atual.k.includes(k))] });
        if (!l.length) break;
        const top = maiores(l, await av(l, 60, 43e6 + volta * 1e5), 6);
        const rs = await av([atual, ...top], 300, 44e6 + volta * 1e5, true);
        let m = 1; for (let i = 2; i < rs.length; i++) if (rs[i].s > rs[m].s) m = i;
        const dif = this.diferenca(rs[0].pl, rs[m].pl);
        prog(0.08 + 0.08 * (volta + 1));
        if (dif.media <= dif.margem) break;
        atual = top[m - 1];
      }
      // 2) onde cada um fica
      const { BP } = carregar();
      for (let volta = 0; volta < 2; volta++) {
        const viz = BP.vizinhos(atual.k).map((k) => ({ m: atual.m, k }));
        let l = maiores(viz, await av(viz, 24, 45e6 + volta * 1e5), 12);
        l = maiores(l, await av(l, 120, 46e6 + volta * 1e5), 3);
        const rs = await av([atual, ...l], 400, 47e6 + volta * 1e5, true);
        let m = 1; for (let i = 2; i < rs.length; i++) if (rs[i].s > rs[m].s) m = i;
        const dif = this.diferenca(rs[0].pl, rs[m].pl);
        prog(0.45 + 0.1 * volta);
        if (dif.media <= dif.margem * 0.6) break;
        atual = l[m - 1];
      }
      const N = 1000;
      const [hoje, com] = await av([{ m: luta, k: casas }, atual], N, 48e6, true);
      const dif = this.diferenca(hoje.pl, com.pl);
      const muda = dif.media - dif.margem > 0.01;
      const f = muda ? atual : { m: luta, k: casas };
      prog(0.55);
      const niveis = await this.estudarNiveis(c, luta, casas, g.entradas, hoje.s / N);
      prog(0.65);
      // 3) o tipo ideal, no lugar de quem vai pior contra ele no time de hoje
      const pior = luta.reduce((m, x, i) => (x.duelo < luta[m].duelo ? i : m), 0);
      const ideal = await this.tipoIdeal(luta, casas, g.entradas, bs, pior, g.entradas.map((e) => especieDe(e.especie).id), (p) => prog(0.65 + 0.35 * p), { folga: hoje.s / N > 0.95 });
      const r = {
        em: Date.now(), niveis, duelosDele: dDele, casasHoje: luta.map((x) => ({ id: x.id, casa: x.casa })), hoje: hoje.s / N, muda, melhor: (muda ? com.s : hoje.s) / N,
        formacao: f.m.map((x, i) => ({ id: x.id, casa: f.k[i], novo: !luta.some((y) => y.id === x.id), duelo: x.duelo })), saem: luta.filter((x) => !f.m.some((y) => y.id === x.id)).map((x) => x.ficha.nome ?? nomeDe(x.entrada.especie)), ideal,
      };
      vistos[nick] = { chave, r };
      const ks = Object.keys(vistos);
      for (const k of ks.sort((a, b) => vistos[a].r.em - vistos[b].r.em).slice(0, Math.max(0, ks.length - 40))) delete vistos[k];
      this.salvar();
      return { ...r, grupo: g };
    });
  },

  // O tipo que mais falta ao seu time contra todos os que você enfrenta
  idealDe(c) {
    const x = this.de(c.id).ideal;
    return x ? { ...x, velho: x.time !== (this.time(c) ?? []).map((y) => `${y.id}:${y.casa}`).join() } : null;
  },
  async verIdeal(c) {
    const { luta } = this.lutadores(c);
    const gs = this.exigeAdversarios(c.id);
    await this.quandoDer();
    return this.comVez(c.id, 'Procurando o tipo ideal para o seu time', async (prog) => {
      const casas = luta.map((x) => x.casa);
      const pool = this.amostra(gs);
      const { bs } = this.bancaDe(gs);
      const base = unidades(luta.map((x) => x.entrada), casas);
      this.simulador.preparar(base, bs);
      const N = Math.max(800, bs.length * 2);
      const sem = luta.length > 1 ? await this.simulador.avaliar(luta.map((_, i) => base.filter((_u, j) => j !== i)), N, 49e6, false, true) : [];
      const [hoje] = await this.simulador.avaliar([base], N, 49e6, false, true);
      const niveis = await this.estudarNiveis(c, luta, casas, gs.flatMap((g) => g.entradas), hoje.s / N, { N: Math.max(N, 300) });
      let sai = 0; sem.forEach((x, i) => { if (x.s > sem[sai].s) sai = i; }); // sem ele o time perde menos
      prog(0.1);
      const usados = [...new Set(gs.flatMap((g) => g.entradas.map((e) => especieDe(e.especie).id)))];
      const ideal = await this.tipoIdeal(luta, casas, pool, bs, sai, usados, (p) => prog(0.1 + 0.9 * p), { finas: N });
      const r = { em: Date.now(), niveis, hoje: hoje.s / N, adversarios: gs.length, time: luta.map((x) => `${x.id}:${x.casa}`).join(), ideal };
      this.de(c.id).ideal = r;
      this.salvar();
      return r;
    });
  },
};

module.exports = { METODOS, especiesComuns, bateEm };
