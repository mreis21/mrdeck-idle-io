// As formações para salvar no jogo e usar no Rodízio de formações dele (PvP → Rodízio, só VIP): até cinco, da mais forte para a mais fraca.
// Cada uma muda de verdade alguma coisa em relação às outras: um Pokémon diferente, ou o mesmo time em outras casas.
const { unidades, nomeDe, carregar } = require('./motor-pvp');
const { nota10 } = require('./pvp-forca');

const MAX = 5; // o jogo guarda cinco
const NOME_MAX = 30;
const PERTO = 0.025; // até uns dois pontos abaixo da melhor ainda vale a pena rodar
const topo = (l, rs, n) => l.map((x, i) => [rs[i].s, x]).sort((a, b) => b[0] - a[0]).slice(0, n).map((x) => x[1]);
const mudou = (a, b) => a.filter((x) => b.find((y) => y.id === x.id)?.casa !== x.casa).length;

const METODOS = {
  formacoesDe(c) {
    const r = this.de(c.id).formacoes;
    if (!r) return null;
    const tem = new Set((c.estado?.pokemons ?? []).map((p) => p.id));
    return { ...r, velha: r.lista.some((f) => f.time.some((x) => !tem.has(x.id))) };
  },
  async verFormacoes(c) {
    const { luta, banco } = this.lutadores(c);
    const gs = this.exigeAdversarios(c.id);
    await this.quandoDer();
    return this.comVez(c.id, 'Montando as formações do Rodízio', async (prog) => {
      const { BP } = carregar();
      const pool = this.amostra(gs);
      const todos = [...luta, ...banco];
      const ch = await this.duelos(todos.map((x) => x.entrada), pool);
      todos.forEach((x, i) => { x.duelo = ch[i]; });
      banco.sort((a, b) => b.duelo - a.duelo);
      prog(0.1);
      const casas = luta.map((x) => x.casa);
      const melhor = await this.melhorTimeDaConta(c, { luta, banco: banco.slice(0, 12), casas, gs, prog: (v) => prog(0.1 + 0.4 * Math.max(0, (v - 0.6) / 0.4)) });
      const porId = new Map(todos.map((x) => [x.id, x]));
      const primeiro = melhor?.time ? { m: melhor.time.map((x) => porId.get(x.id)), k: melhor.time.map((x) => x.casa) } : { m: luta, k: casas };

      const separa = gs.length >= 24;
      const busca = separa ? gs.filter((_, i) => i % 3 !== 2) : gs;
      const prova = separa ? gs.filter((_, i) => i % 3 === 2) : gs;
      const usar = (m, k, g) => { const b = this.bancaDe(g); this.simulador.preparar(unidades(m.map((x) => x.entrada), k), b.bs); return b; };
      const porCasa = (l, n, ini, placar) => this.simulador.avaliar(l.map((x) => [...x]), n, ini, placar);
      // a melhor posição de um grupo, saindo de vários lugares do tabuleiro
      const posicoes = async (m, k, quantas, semente) => {
        usar(m, k, busca);
        const de = [k, ...this.variadas(m.map((x) => x.entrada), k)];
        const inicio = topo(de, await porCasa(de, 120, semente, false), quantas);
        const out = [];
        for (const [i, x] of inicio.entries()) out.push(await this.subir(x, porCasa, BP.vizinhos, semente + (i + 1) * 1e6, 3));
        return out;
      };
      const cands = [primeiro, ...(primeiro.m === luta ? [] : [{ m: luta, k: casas }])];
      for (const k of await posicoes(primeiro.m, primeiro.k, 3, 61e6)) cands.push({ m: primeiro.m, k });
      prog(0.65);
      // o mesmo time com um a menos, trocado pelo melhor de fora: as três trocas que menos perdem
      const fora = todos.filter((x) => !primeiro.m.includes(x)).sort((a, b) => b.duelo - a.duelo).slice(0, 6);
      const trocas = fora.flatMap((b) => primeiro.m.map((_, i) => ({ m: primeiro.m.map((x, j) => (j === i ? b : x)), k: primeiro.k })));
      if (trocas.length) {
        const n = usar(primeiro.m, primeiro.k, busca).bs.length;
        const rs = await this.simulador.avaliar(trocas.map((x) => unidades(x.m.map((y) => y.entrada), x.k)), Math.max(300, n * 2), 66e6, false, true);
        for (const [i, x] of topo(trocas, rs, 3).entries()) { const [k] = await posicoes(x.m, x.k, 1, 70e6 + i * 5e6); cands.push({ m: x.m, k }); prog(0.7 + 0.07 * (i + 1)); }
      }
      // a nota final é contra times que não participaram da busca
      const b = usar(primeiro.m, primeiro.k, prova);
      const N = Math.max(1500, b.bs.length * 8);
      const rs = await this.simulador.avaliar(cands.map((x) => unidades(x.m.map((y) => y.entrada), x.k)), N, 90e6, true, true);
      const ordem = cands.map((x, i) => ({ s: rs[i].s / N, pl: rs[i].pl, time: x.m.map((y, j) => ({ id: y.id, nome: y.ficha.nome ?? nomeDe(y.entrada.especie), especie: y.entrada.especie, shiny: !!y.ficha.shiny, nivel: y.entrada.nivel, casa: x.k[j] })) })).sort((x, y) => y.s - x.s);
      const lista = [];
      for (const f of ordem) if (lista.length < MAX && lista.every((g) => f.time.some((x) => !g.time.some((y) => y.id === x.id)) || mudou(f.time, g.time) >= 2)) lista.push(f);
      const contra = (f) => { const m = prova.map(() => [0, 0]); f.pl.forEach((v, i) => { const x = m[b.dono[i % b.bs.length]]; x[0] += v; x[1]++; }); return m.map(([s, n]) => (n ? s / n : 0)); };
      const base = contra(lista[0]);
      const r = { em: Date.now(), adversarios: gs.length, provas: prova.length, lista: lista.map((f, i) => {
        const d = i ? this.diferenca(lista[0].pl, f.pl) : { media: 0, margem: 0 };
        const cc = contra(f);
        const bom = i ? prova.map((g, j) => ({ nick: g.nick, sobe: cc[j] - base[j], chance: cc[j] })).filter((x) => x.sobe > 0.15).sort((x, y) => y.sobe - x.sobe).slice(0, 3) : [];
        const novos = i ? f.time.filter((x) => !lista[0].time.some((y) => y.id === x.id)) : [];
        return { nome: (i === 0 ? 'MR 1 Principal' : novos.length ? `MR ${i + 1} com ${novos[0].nome}` : `MR ${i + 1} Outra posição`).slice(0, NOME_MAX), chance: f.s, nota: nota10(f.s), perde: Math.max(0, -d.media), margem: d.margem, bom, novos: novos.map((x) => x.nome), time: f.time };
      }) };
      const perto = r.lista.filter((f) => f.perde <= PERTO).length;
      // o adversário muda a cada partida, então rodar não aumenta a chance: só esconde a sua posição de quem você enfrenta sempre
      r.modo = perto >= 2 ? { id: 'winrate', nome: 'Winrate', usar: perto } : { id: 'nenhum', nome: 'Desligado', usar: 1 };
      this.de(c.id).formacoes = r;
      this.salvar();
      return r;
    });
  },
};

module.exports = { METODOS };
