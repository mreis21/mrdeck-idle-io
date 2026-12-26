// Força de 1 a 10, melhor time da conta, comparação de dois Pokémon e reforços à venda.
// A nota sai de lutas simuladas contra os Pokémon que os SEUS adversários usam: 5,5 = ganha metade dos duelos; 10 = ganha todos.
const { entrada, unidades, especieDe, nomeDe, carregar } = require('./motor-pvp');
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
  // De quem vêm os adversários: desta conta, ou da que mais jogou se esta ainda não tem partidas
  fonteDe(id) {
    if (this.comTime(id).length >= 8) return id;
    const outra = Object.keys(this.dados).map(Number).sort((a, b) => this.comTime(b).length - this.comTime(a).length)[0];
    return outra && this.comTime(outra).length > this.comTime(id).length ? outra : id;
  },
  exigeAdversarios(id) {
    const gs = this.comTime(this.fonteDe(id)).slice(0, 120);
    if (gs.length < 3) throw new Error('Ainda não conheço times adversários para comparar. Jogue algumas partidas no Ranqueado e tente de novo.');
    return gs;
  },
  // Pokémon dos adversários, sem repetir, espalhados por todos os times conhecidos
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

  // Nota de cada Pokémon e do time, o que mais ajudaria e o melhor time com o que há na conta
  async medirForca(c, { porHora = null } = {}) {
    const time = this.time(c);
    if (!time) throw new Error('Ainda não li o PvP desta conta. Espere alguns segundos com ela conectada.');
    const luta = time.filter((x) => x.luta && x.entrada);
    if (!luta.length) throw new Error('Esta conta não tem um time de PvP com Pokémon dentro dela.');
    const gs = this.exigeAdversarios(c.id);
    return this.comVez(c.id, 'Medindo a força do seu time', async (prog) => {
      const pool = this.amostra(gs);
      const minimo = Number(this.info.get(c.id)?.regras?.nivelMin) || 150;
      const noTime = new Set(time.map((x) => x.id));
      const teto = Number(c.estado.level) > 0 ? Number(c.estado.level) + FOLGA_TREINADOR : Infinity; // acima disso o jogo não deixa usar
      const bruto = (c.estado.pokemons ?? []).filter((p) => !noTime.has(p.id) && p.level >= minimo && (p.starter || p.level <= teto)).map((p) => ({ id: p.id, ficha: p, entrada: entrada(p) })).filter((x) => x.entrada);
      const banco = bruto.sort((a, b) => b.ficha.level - a.ficha.level).slice(0, 40);
      const todos = [...luta, ...banco];
      const ch = await this.duelos(todos.map((x) => x.entrada), pool);
      todos.forEach((x, i) => { x.duelo = ch[i]; });
      banco.sort((a, b) => b.duelo - a.duelo);
      prog(0.15);

      const casas = luta.map((x) => x.casa);
      const es = luta.map((x) => x.entrada);
      const { bs } = this.bancaDe(gs);
      const base = unidades(es, casas);
      const N = Math.max(1200, bs.length * 4);
      const av = (l, n = N, ini = 12e6, placar = true) => this.simulador.avaliar(l, n, ini, placar, true);
      this.simulador.preparar(base, bs);
      const [hoje] = await av([base]);
      const chance = hoje.s / N;
      // quanto cada um faz falta: o time sem ele
      const sem = luta.length > 1 ? await av(luta.map((_, i) => base.filter((_u, j) => j !== i))) : [];
      sem.forEach((r, i) => { luta[i].falta = Math.max(0, this.diferenca(r.pl, hoje.pl).media); });
      prog(0.3);

      const melhorias = await this.verMelhorias(c, { luta, casas, hoje, pool, av, base, bs, N, porHora });
      prog(0.6);
      this.simulador.preparar(base, bs);
      const melhorTime = await this.melhorTimeDaConta(c, { luta, banco: banco.slice(0, 12), casas, gs, prog });
      const r = {
        em: Date.now(), fonte: this.fonteDe(c.id), time: time.map((x) => x.id).sort().join(), adversarios: gs.length, chance, nota: nota10(chance), incompleto: luta.length < 5,
        pokemons: todos.map((x) => ({ id: x.id, especie: x.entrada.especie, nome: x.ficha.nome ?? nomeDe(x.entrada.especie), nivel: x.entrada.nivel, potencia: x.entrada.potencia, shiny: x.entrada.shiny, nota: nota10(x.duelo), duelo: x.duelo, noTime: noTime.has(x.id), falta: x.falta ?? null })).sort((a, b) => Number(b.noTime) - Number(a.noTime) || b.duelo - a.duelo).slice(0, 25),
        melhorias, melhorTime,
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

  // O melhor grupo de até cinco com o que há na conta: troca um por um enquanto melhorar, depois acerta as casas e confere em outros times
  async melhorTimeDaConta(c, { luta, banco, casas, gs, prog }) {
    if (!banco.length) return null;
    const separa = gs.length >= 24;
    const busca = separa ? gs.filter((_, i) => i % 3 !== 2) : gs;
    const prova = separa ? gs.filter((_, i) => i % 3 === 2) : gs;
    const usar = (g) => { const { bs } = this.bancaDe(g); this.simulador.preparar(unidades(luta.map((x) => x.entrada), casas), bs); return bs.length; };
    let n = usar(busca);
    const av = (l, q, ini, placar = false) => this.simulador.avaliar(l.map((x) => unidades(x.m.map((y) => y.entrada), x.k)), q, ini, placar, true);
    let atual = { m: [...luta], k: [...casas] };
    for (let volta = 0; volta < 6; volta++) {
      const fora = banco.filter((b) => !atual.m.some((x) => x.id === b.id)).concat(luta.filter((b) => !atual.m.some((x) => x.id === b.id)));
      const l = fora.flatMap((b) => atual.m.map((sai, i) => ({ sobe: b.duelo - sai.duelo, m: atual.m.map((x, j) => (j === i ? b : x)), k: atual.k })));
      if (atual.m.length < 5) for (const b of fora) l.push({ sobe: b.duelo, m: [...atual.m, b], k: [...atual.k, LIVRES.find((k) => !atual.k.includes(k))] });
      if (!l.length) break;
      const p = await av(l, 240, 13e6 + volta * 1e5);
      const top = l.map((x, i) => [p[i].s, x]).sort((a, b) => b[0] - a[0] || b[1].sobe - a[1].sobe).slice(0, 8).map((x) => x[1]);
      const q = Math.max(1200, n * 3);
      const rs = await av([atual, ...top], q, 14e6 + volta * 1e5, true);
      let m = 1; for (let i = 2; i < rs.length; i++) if (rs[i].s > rs[m].s) m = i;
      const d = this.diferenca(rs[0].pl, rs[m].pl);
      prog(0.6 + 0.04 * (volta + 1));
      if (d.media > d.margem) { atual = top[m - 1]; continue; }
      // já ganha de quase todos os times conhecidos: entre trocas que empatam, fica a que põe um Pokémon bem mais forte nos duelos
      const empate = top.map((x, i) => [x, rs[i + 1].s]).filter(([x, v]) => x.sobe > 0.1 && v >= rs[0].s * 0.995).sort((a, b) => b[0].sobe - a[0].sobe)[0];
      if (!empate) break;
      atual = empate[0];
    }
    const mudou = atual.m.some((x) => !luta.some((y) => y.id === x.id));
    if (!mudou) return { igual: true };
    const { BP } = carregar();
    this.simulador.preparar(unidades(atual.m.map((x) => x.entrada), atual.k), this.bancaDe(busca).bs);
    const porCasa = (l, q, ini, placar) => this.simulador.avaliar(l.map((x) => [...x]), q, ini, placar);
    const partidas = [atual.k, ...this.variadas(atual.m.map((x) => x.entrada), atual.k)];
    const r0 = await porCasa(partidas, 160, 15e6, false);
    const inicio = [atual.k, partidas[r0.map((r, i) => [r.s, i]).sort((a, b) => b[0] - a[0])[0][1]]];
    const achadas = [];
    for (const [i, de] of inicio.entries()) { achadas.push(await this.subir(de, porCasa, BP.vizinhos, 16e6 + i * 1e6, 3)); prog(0.84 + 0.06 * (i + 1)); }
    n = usar(prova);
    const q = Math.max(2000, n * 8);
    const rs = await av([{ m: luta, k: casas }, { ...atual }, ...achadas.map((k) => ({ m: atual.m, k }))], q, 19e6, true);
    let m = 1; for (let i = 2; i < rs.length; i++) if (rs[i].s > rs[m].s) m = i;
    const d = this.diferenca(rs[0].pl, rs[m].pl);
    if (d.media <= d.margem) return { igual: true };
    const k = m === 1 ? atual.k : achadas[m - 2];
    return {
      antes: rs[0].s / q, depois: rs[m].s / q, notaAntes: nota10(rs[0].s / q), notaDepois: nota10(rs[m].s / q), margem: d.margem, provas: prova.length,
      time: atual.m.map((x, i) => ({ id: x.id, nome: x.ficha.nome ?? nomeDe(x.entrada.especie), especie: x.entrada.especie, shiny: !!x.ficha.shiny, nivel: x.entrada.nivel, casa: k[i], nota: nota10(x.duelo), novo: !luta.some((y) => y.id === x.id) })),
      saem: luta.filter((x) => !atual.m.some((y) => y.id === x.id)).map((x) => ({ id: x.id, nome: x.ficha.nome ?? nomeDe(x.entrada.especie) })),
    };
  },
  forcaDe(c) {
    const f = this.de(c.id).forca;
    if (!f) return null;
    return { ...f, velha: f.time !== (this.time(c) ?? []).map((x) => x.id).sort().join() };
  },

  // Dois Pokémon frente a frente: duelo direto, nota de cada um contra os adversários e o que cada um faria no seu time
  async compararPvp(c, a, b) {
    const ea = entrada(a); const eb = entrada(b);
    if (!ea || !eb) throw new Error('Não conheço um desses Pokémon ainda.');
    return this.comVez(c?.id ?? 0, 'Comparando os dois', async (prog) => {
      const ub = unidades([eb]);
      this.simulador.preparar(ub, [ub]);
      const [d] = await this.simulador.avaliar([unidades([ea])], 400, 21e6, false, true);
      prog(0.2);
      const r = { duelo: d.s / 400, notas: null, noTime: null };
      const gs = c ? this.comTime(this.fonteDe(c.id)).slice(0, 60) : [];
      if (gs.length < 3) return r;
      const ns = await this.duelos([ea, eb], this.amostra(gs), 6);
      r.notas = ns.map(nota10);
      prog(0.45);
      const luta = this.time(c)?.filter((x) => x.luta && x.entrada) ?? [];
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

  // Entre várias ofertas, quais mais melhorariam o time. cands: [{ id, versoes: [entrada…] }]; mais de uma versão = formas em que ele pode virar
  async reforcos(c, cands) {
    const luta = this.time(c)?.filter((x) => x.luta && x.entrada);
    if (!luta?.length) throw new Error('Preciso primeiro ler seu time de PvP nesta conta.');
    const gs = this.exigeAdversarios(c.id);
    return this.comVez(c.id, `Testando ${cands.length} ofertas no seu time`, async (prog) => {
      const casas = luta.map((x) => x.casa);
      const pool = this.amostra(gs);
      // 1) duelos rápidos em todas as versões; fica a melhor versão de cada oferta
      const todas = cands.flatMap((o) => o.versoes.map((e) => ({ o, e })));
      const meus = await this.duelos(luta.map((x) => x.entrada), pool);
      const ds = todas.length ? await this.duelos(todas.map((x) => x.e), pool, 2) : [];
      prog(0.2);
      const melhor = new Map();
      todas.forEach((x, i) => { const m = melhor.get(x.o.id); if (!m || ds[i] > m.d) melhor.set(x.o.id, { ...x, d: ds[i] }); });
      const grupos = [[], []];
      for (const x of [...melhor.values()].sort((a, b) => b.d - a.d)) grupos[x.o.potencial ? 1 : 0].push(x);
      const segue = [...grupos[0].slice(0, 14), ...grupos[1].slice(0, 14)];
      // 2) no time, no lugar de cada um
      const { bs } = this.bancaDe(gs);
      const base = unidades(luta.map((x) => x.entrada), casas);
      this.simulador.preparar(base, bs);
      const montar = (e) => {
        const l = luta.map((x, i) => ({ sai: x, time: unidades(luta.map((y, j) => (j === i ? e : y.entrada)), casas) }));
        if (luta.length < 5) l.push({ sai: null, time: unidades([...luta.map((x) => x.entrada), e], [...casas, LIVRES.find((k) => !casas.includes(k))]) });
        return l;
      };
      const meio = [];
      for (const [i, x] of segue.entries()) {
        const l = montar(x.e);
        const rs = await this.simulador.avaliar(l.map((y) => y.time), 200, 3e6, false, true);
        let m = 0; rs.forEach((r, k) => { if (r.s > rs[m].s) m = k; });
        meio.push({ ...x, ...l[m], s: rs[m].s });
        prog(0.2 + 0.5 * ((i + 1) / segue.length));
      }
      const finais2 = [0, 1].flatMap((q) => meio.filter((x) => Number(!!x.o.potencial) === q).sort((a, b) => b.s - a.s).slice(0, 8));
      const G = Math.max(1200, bs.length * 4);
      const rs = await this.simulador.avaliar([base, ...finais2.map((x) => x.time)], G, 9e6, true, true);
      return {
        atual: rs[0].s / G, notaTime: nota10(rs[0].s / G), testadas: cands.length, meus: luta.map((x, i) => ({ nome: x.ficha.nome, nota: nota10(meus[i]) })),
        melhores: finais2.map((x, i) => ({ oferta: x.o.id, potencial: !!x.o.potencial, vira: x.e, nota: nota10(x.d), sai: x.sai?.ficha.nome ?? null, chance: rs[i + 1].s / G, notaTime: nota10(rs[i + 1].s / G), ...this.diferenca(rs[0].pl, rs[i + 1].pl) }))
          .filter((x) => x.media - x.margem > 0.005).sort((a, b) => b.media - a.media),
      };
    });
  },
};

module.exports = { METODOS, finais, projetar, nota10 };
