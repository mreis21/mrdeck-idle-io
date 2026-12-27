// Rodízio do time: quem da conta deveria entrar no lugar de quem, com o nível de hoje e como se todos tivessem o mesmo nível.
const { entrada, unidades, nomeDe } = require('./motor-pvp');
const { horasAte, FOLGA_TREINADOR } = require('./nucleo-xp');
const { nota10 } = require('./pvp-forca');

const MAX_BANCO = 60;
const meio = (l) => { const s = [...l].sort((a, b) => a - b); return s.length ? s[s.length >> 1] : 0; };

const METODOS = {
  rodizioDe(c) {
    const r = this.de(c.id).rodizio;
    return r ? { ...r, velho: r.time !== (this.time(c) ?? []).map((x) => x.id).sort().join() } : null;
  },
  async verRodizio(c, { porHora = null } = {}) {
    const time = this.time(c);
    if (!time) throw new Error('Monte primeiro o time desta conta.');
    const luta = time.filter((x) => x.luta && x.entrada);
    if (!luta.length) throw new Error('Monte primeiro o time desta conta.');
    const gs = this.exigeAdversarios(c.id);
    return this.comVez(c.id, 'Conferindo o rodízio do time', async (prog) => {
      const pool = this.amostra(gs);
      const minimo = Number(this.info.get(c.id)?.regras?.nivelMin) || 150;
      const teto = Number(c.estado.level) > 0 ? Number(c.estado.level) + FOLGA_TREINADOR : Infinity;
      const noTime = new Set(time.map((x) => x.id));
      const todos = (c.estado.pokemons ?? []).filter((p) => !noTime.has(p.id)).map((p) => ({ id: p.id, ficha: p, entrada: entrada(p) })).filter((x) => x.entrada);
      const pode = (x) => x.ficha.level >= minimo && (x.ficha.starter || x.ficha.level <= teto);
      const casas = luta.map((x) => x.casa);

      // 1) com o nível de hoje: o melhor grupo que o jogo deixa usar agora
      const banco = todos.filter(pode).sort((a, b) => b.ficha.level - a.ficha.level).slice(0, MAX_BANCO);
      const ch = await this.duelos([...luta, ...banco].map((x) => x.entrada), pool);
      [...luta, ...banco].forEach((x, i) => { x.duelo = ch[i]; });
      banco.sort((a, b) => b.duelo - a.duelo);
      prog(0.2);
      const hoje = await this.melhorTimeDaConta(c, { luta, banco: banco.slice(0, 12), casas, gs, prog: (v) => prog(0.2 + 0.5 * Math.max(0, (v - 0.6) / 0.4)) });
      prog(0.7);

      // 2) sem contar o nível: todos no nível do meio do time. Quem vence ali é quem vale a pena upar
      const ref = Math.max(minimo, Math.round(meio(luta.map((x) => x.entrada.nivel))));
      const igual = (x) => ({ ...x.entrada, nivel: ref });
      // os de nascimento mais forte primeiro, para não simular milhares
      const forca = (x) => (x.entrada.shiny ? 3 : 1) * [1, 1.05, 1.1, 1.25, 2][x.entrada.potencia - 1] * x.entrada.qualidade ** 0.83;
      const cand = [...todos].sort((a, b) => forca(b) - forca(a) || b.ficha.level - a.ficha.level).slice(0, MAX_BANCO);
      const di = await this.duelos([...luta, ...cand].map(igual), pool, 2);
      const linhas = [...luta, ...cand].map((x, i) => ({ id: x.id, nome: x.ficha.nome ?? nomeDe(x.entrada.especie), especie: x.entrada.especie, shiny: !!x.entrada.shiny, nivel: x.entrada.nivel, duelo: di[i], nota: nota10(di[i]), noTime: noTime.has(x.id), x }));
      prog(0.85);
      const cinco = [...linhas].sort((a, b) => b.duelo - a.duelo);
      const pior = Math.min(...linhas.filter((l) => l.noTime).map((l) => l.duelo));
      const upar = cinco.filter((l) => !l.noTime && l.nivel < ref && l.duelo > pior + 0.04).slice(0, 5);
      // no lugar do mais fraco, já no nível do time: quanto o time ganharia com cada um
      const { bs } = this.bancaDe(gs);
      const base = unidades(luta.map((x) => x.entrada), casas);
      this.simulador.preparar(base, bs);
      const G = Math.max(1000, bs.length * 3);
      const trocas = upar.flatMap((l) => luta.map((sai, i) => ({ l, sai, time: unidades(luta.map((y, j) => (j === i ? { ...l.x.entrada, nivel: ref } : y.entrada)), casas) })));
      const rs = trocas.length ? await this.simulador.avaliar([base, ...trocas.map((t) => t.time)], G, 23e6, true, true) : [];
      const dueloDe = new Map(linhas.map((l) => [l.id, l.duelo]));
      const cheio = rs.length && rs[0].s / G > 0.95; // o time já ganha de quase todos os conhecidos: a diferença aparece nos duelos
      const valem = upar.map((l) => {
        let m = null;
        // empate (time que já ganha quase tudo na conta): troca o mais fraco nos duelos
        trocas.forEach((t, i) => { if (t.l === l && (!m || rs[i + 1].s > m.s || (rs[i + 1].s === m.s && dueloDe.get(t.sai.id) < dueloDe.get(m.sai.id)))) m = { s: rs[i + 1].s, sai: t.sai, d: this.diferenca(rs[0].pl, rs[i + 1].pl) }; });
        const { x, ...r } = l;
        return { ...r, ate: ref, antes: rs[0].s / G, depois: m.s / G, ganho: m.d.media, sai: m.sai.ficha.nome ?? nomeDe(m.sai.entrada.especie), notaSai: nota10(dueloDe.get(m.sai.id)), sobeDuelo: l.duelo - dueloDe.get(m.sai.id), horas: porHora ? horasAte(l.nivel, ref, porHora) : null };
      }).filter((v) => v.ganho > 0.01 || (cheio && v.sobeDuelo > 0.15 && v.ganho > -0.01)).sort((a, b) => b.ganho - a.ganho || b.sobeDuelo - a.sobeDuelo);
      const r = { em: Date.now(), time: time.map((x) => x.id).sort().join(), adversarios: gs.length, banco: banco.length, hoje, ref, upar: valem, ordem: cinco.slice(0, 10).map(({ x, ...l }) => l) };
      this.de(c.id).rodizio = r;
      this.salvar();
      return r;
    });
  },
};

module.exports = { METODOS };
