// As cinco melhores posições para o time que você tem. Os Pokémons são sempre os mesmos cinco: o que muda é a casa de cada um.
// Procura contra 150 times de treino e dá a nota contra outros 150, que não participaram da procura: assim a primeira não é a que só
// decorou o treino. São umas 180 mil lutas, um a três minutos.
const { unidades, nomeDe, carregar } = require('./motor-pvp');
const Treino = require('./treino');

const MAX = 5; // o jogo guarda cinco
const HORA = 30 * 60e3; // de quanto em quanto tempo ele confere
const NOVAS = 8; // partidas novas que já valem refazer a conta
const CFG = { treino: 150, prova: 150, partidas: 80, primeiras: 96, subidas: 5, largo: 24, meio: 48, fino: 300, voltas: 3, nota: 900 };
const mudou = (a, b) => a.filter((k, i) => k !== b[i]).length;
const FILEIRAS = [6, 14, 22, 26, 30]; // onde cada fileira do tabuleiro acaba
const fileiraDe = (k) => FILEIRAS.findIndex((f) => k < f);
const juntar = (l) => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} e ${l.at(-1)}`);
const nums = (l) => l.map((x) => x.id).sort((a, b) => a - b).join();

const METODOS = {
  formacoesDe(c) {
    const r = this.de(c.id).formacoes;
    if (!r) return null;
    const agora = nums(this.time(c) ?? []);
    return { ...r, outro: !!agora && r.base !== agora };
  },
  async verFormacoes(c, { fundo = false, cfg = CFG } = {}) {
    const luta = this.exigeTime(c); const palpite = !!this.info.get(c.id)?.palpite;
    return this.comVez(c.id, 'Procurando as 5 melhores posições', async (prog) => {
      const { BP, T, U } = carregar();
      const es = luta.map((x) => x.entrada); const hoje = luta.map((x) => x.casa); const as = this.assinatura(c);
      const busca = this.bancaDe(this.treino(luta, cfg.treino, 1)).bs; const prova = this.bancaDe(this.treino(luta, cfg.prova, 2)).bs;
      const base = unidades(es, hoje);
      this.simulador.preparar(base, busca);
      const { espelhar } = require('./pvp');
      const av = async (l, n, ini) => { const rs = await this.simulador.avaliar(l, n, ini); return l.map((k, i) => [rs[i].s / n, k]).sort((a, b) => b[0] - a[0]); };
      // de onde começar: a posição de agora, a natural pelo papel de cada um, as espelhadas e outras sorteadas pelo costume do papel
      const rnd = Treino.sorteio(20261227); const natural = T.posicionar(es.map(() => null), es.map((e) => U.baseStats(e)));
      const de = [hoje, espelhar(hoje), natural, espelhar(natural)].filter((k) => new Set(k).size === k.length);
      while (de.length < cfg.partidas) de.push(Treino.casasPeloPapel(es, rnd));
      const inicio = [];
      for (const [, k] of await av(de, cfg.primeiras, 0)) if (inicio.length < cfg.subidas && inicio.every((x) => mudou(x, k) >= 2)) inicio.push(k);
      prog(0.05);
      const boas = new Map([[hoje.join(), hoje]]); const guardar = (k) => boas.set(k.join(), k);
      for (const [s, comeco] of inicio.entries()) {
        let k = comeco;
        for (let v = 0; v < cfg.voltas; v++) {
          // todas as posições vizinhas (um muda de casa, ou dois trocam), afunilando até as que ganham de verdade
          const ini = (s * 10 + v + 1) * 1e5;
          let l = (await av(BP.vizinhos(k).map((x) => [...x]), cfg.largo, ini)).slice(0, 40).map((x) => x[1]);
          l = (await av(l, cfg.meio, ini + 1e4)).slice(0, 10).map((x) => x[1]);
          const r = await av([k, ...l], cfg.fino, ini + 2e4);
          r.slice(0, 3).forEach((x) => guardar(x[1]));
          prog(0.05 + 0.85 * ((s * cfg.voltas + v + 1) / (inicio.length * cfg.voltas)));
          if (r[0][1] === k) break;
          k = r[0][1];
        }
        guardar(k);
      }
      // a nota, contra os times que ficaram de fora da procura
      this.simulador.preparar(base, prova);
      const notas = await av([...boas.values()], cfg.nota, 9e7);
      const agora = notas.find((x) => x[1].join() === hoje.join())[0];
      const lista = [];
      for (const minimo of [2, 1]) for (const x of notas) if (lista.length < MAX && !lista.includes(x) && lista.every((y) => mudou(y[1], x[1]) >= minimo)) lista.push(x);
      lista.sort((a, b) => b[0] - a[0]);
      const r = {
        em: Date.now(), vistas: this.partidas?.vistas(c.id) ?? 0, reais: this.partidas?.times(c.id).length ?? 0, base: nums(luta), as, palpite, hoje: palpite ? null : agora, lutas: cfg.nota,
        lista: lista.map(([chance, k]) => ({ chance, frase: this.fraseDe(luta, k), time: luta.map((x, i) => ({ id: x.id, nome: x.ficha.nome ?? nomeDe(x.entrada.especie), especie: x.entrada.especie, shiny: !!x.ficha.shiny, nivel: x.entrada.nivel, casa: k[i] })) })),
      };
      this.de(c.id).formacoes = r;
      this.salvar();
      return r;
    }, fundo);
  },
  // O que a posição faz, em poucas palavras: quem segura a frente
  fraseDe(luta, k) {
    const nome = (i) => luta[i].ficha.nome ?? nomeDe(luta[i].entrada.especie);
    const menor = Math.min(...k.map(fileiraDe)); const frente = k.map((q, i) => [q, i]).filter(([q]) => fileiraDe(q) === menor).sort((a, b) => a[0] - b[0]).map(([, i]) => nome(i));
    return frente.length >= luta.length ? 'todos na mesma fileira' : `${juntar([...new Set(frente)].map((x) => { const q = frente.filter((y) => y === x).length; return q > 1 ? `${q} ${x}` : x; }))} na frente`;
  },

  // ---- Sozinho, de 30 em 30 minutos: refaz se o seu time mudou ou se você já jogou outras tantas partidas ----
  // o nível entra em degraus de 5%: subir um pouco não muda a melhor posição
  assinatura(c) { return (this.time(c) ?? []).map((x) => `${x.id}:${Math.floor(Math.log(Math.max(1, x.ficha.level)) / Math.log(1.05))}:${x.ficha.speciesId}:${x.ficha.tmElemental ?? ''}`).sort().join(); },
  horaDe(c, agora = Date.now()) {
    const d = this.de(c.id); const f = d.formacoes; const h = d.hora ?? {};
    const em = Math.max(f?.em ?? 0, h.em ?? 0);
    if (f && this.formacoesDe(c).outro && !this.info.get(c.id)?.palpite && !h.erro) return { ultima: em, proxima: agora, conferida: null, erro: null }; // você pôs outro time no jogo
    return { ultima: em || null, proxima: em ? em + HORA : agora, conferida: h.igual ? h.em : null, erro: h.erro ?? null };
  },
  async rodarHora(c, agora = Date.now()) {
    const d = this.de(c.id); const f = this.formacoesDe(c);
    if ((this.time(c) ?? []).length < 3 || agora < this.horaDe(c, agora).proxima || this.ocupado || this.esperando) return null;
    if (f && f.as === this.assinatura(c) && (this.partidas?.vistas(c.id) ?? 0) - (f.vistas ?? 0) < NOVAS) { d.hora = { em: agora, igual: true }; this.salvar(); this.emit('mudou'); return { igual: true }; }
    try {
      const r = await this.verFormacoes(c, { fundo: true });
      d.hora = { em: Date.now() }; this.salvar();
      return { r, ganho: r.hoje === null ? null : r.lista[0].chance - r.hoje };
    } catch (err) { if (err.cedeu) return { cedeu: true }; d.hora = { em: agora, erro: err.message }; this.salvar(); return { erro: err.message }; }
  },
};

module.exports = { METODOS, CFG, HORA, fileiraDe };
