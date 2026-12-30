// A carta de um Pokémon: nota de 0 a 100, com as partes que somam essa nota, e o que mais aparece nela.
//   até 50  luta: quantos duelos de um contra um ele ganha dos 48 Pokémon que representam o Ranqueado, todos no mesmo nível e
//           sem refino. Aqui já entram a espécie, os tipos, os golpes, a passiva e tudo o que muda os números dele.
//   até 20  IVs: 10 pela altura dos que ele usa (de tudo 1 a tudo 32) e 10 por estarem nos lugares certos (contra os outros jeitos
//           de distribuir os mesmos seis números)
//   até 10  qualidade, até 12 potência, 8 se for shiny.
// O nível e o refino ficam de fora: mudam com o tempo, e a nota diz quanto o Pokémon vale por ele mesmo.
const { entrada, unidades, especieDe, nomeDe, carregar, STATS } = require('./motor-pvp');
const { avaliarIvs } = require('./nucleo-ficha');
const { usoDaFicha } = require('./nucleo-ivs');
const { nomeDaPassiva, passivaDe } = require('./passivas');
const { finais } = require('./pvp-forca');
const { abrir } = require('./guarda');
const CAMPO = require('./campo-notas');

const NIVEL = 2000;
const LUTAS = CAMPO.length * 4;
const POTENCIA = [2, 4, 7, 9, 12];
const ZERO = [0, 0, 0, 0, 0, 0];
const TODOS = (v) => [v, v, v, v, v, v];
const chaveDe = (e) => [especieDe(e.especie).id, e.potencia, e.qualidade, e.shiny ? 1 : 0, e.ivs.join('.'), e.zmove ?? '', e.fisico ? 1 : 0, e.aoe ? 1 : 0, e.source ? 's' : ''].join('|');
const comoFicha = (e) => ({ speciesId: e.especie, level: e.nivel, quality: e.qualidade, potencia: e.potencia, shiny: e.shiny, ivs: Object.fromEntries(STATS.map((k, i) => [k, e.ivs[i]])), tmElemental: e.zmove, tmFisico: e.fisico, zmoveInicial: e.zInicial });
const igualada = (e) => ({ ...e, nivel: NIVEL, refino: ZERO });

function partes(e, luta) {
  const x = igualada(e);
  const { pesos } = usoDaFicha(x); const rende = pesos.reduce((t, w, i) => t + w * (x.ivs[i] - 1), 0) / (31 * pesos.reduce((t, w) => t + w, 0)); // de tudo 1 a tudo 32, contando mais os que ele usa
  const lugar = (avaliarIvs(comoFicha(x))?.pontos ?? 50) / 100;
  return { luta: 50 * luta ** 0.7, ivs: 10 * rende + 10 * lugar, qualidade: 10 * Math.min(1, Math.max(0, e.qualidade - 0.8)), potencia: POTENCIA[e.potencia - 1], shiny: e.shiny ? 8 : 0 };
}
const somar = (p) => Math.min(100, Math.max(1, Math.round(p.luta + p.ivs + p.qualidade + p.potencia + p.shiny)));

class Cartas {
  constructor({ simulador, arquivo }) {
    this.simulador = simulador;
    this.guardadas = abrir(arquivo, {});
    this.vez = Promise.resolve();
    this.pronto = false;
  }
  campo() { return CAMPO.map(([especie, potencia, qualidade, shiny, ivs, z, fisico, aoe]) => ({ uid: null, especie, nivel: NIVEL, potencia, qualidade, shiny: !!shiny, ivs: ivs.split('.').map(Number), refino: ZERO, zmove: z || null, zInicial: false, fisico: !!fisico, aoe: !!aoe })); }

  // Quanto cada um ganha do campo (0 a 1). O que já foi medido fica guardado.
  async lutas(es) {
    const g = this.guardadas.get();
    const faltam = [...new Map(es.filter((e) => g[chaveDe(e)] === undefined).map((e) => [chaveDe(e), e])).entries()];
    if (faltam.length) {
      const minha = this.vez.then(async () => {
        if (!this.pronto) { const bs = this.campo().map((e) => unidades([e])); this.simulador.preparar(bs[0], bs); this.pronto = true; }
        for (let i = 0; i < faltam.length; i += 12) {
          const lote = faltam.slice(i, i + 12);
          const rs = await this.simulador.avaliar(lote.map(([, e]) => unidades([igualada(e)])), LUTAS, 31e6, false, true);
          const m = this.guardadas.get();
          lote.forEach(([k], j) => { m[k] = Math.round((rs[j].s / LUTAS) * 1000) / 1000; });
          const ks = Object.keys(m);
          for (const k of ks.slice(0, Math.max(0, ks.length - 6000))) delete m[k];
          this.guardadas.set(m);
        }
      });
      this.vez = minha.catch(() => {});
      await minha;
    }
    const m = this.guardadas.get();
    return es.map((e) => m[chaveDe(e)] ?? 0);
  }

  // Só a nota (para as listas): fichas do jogo -> [nota ou null]
  async notas(fichas) {
    const es = fichas.map(entrada);
    const w = await this.lutas(es.filter(Boolean));
    let i = 0;
    return es.map((e) => (e ? somar(partes(e, w[i++])) : null));
  }

  // As cartas completas. l: [{ entrada, ...o que mais a tela precisar }]
  async fazer(l) {
    const ok = l.filter((x) => x.entrada);
    const evos = ok.map((x) => finais(x.entrada.especie).filter((id) => id !== especieDe(x.entrada.especie).id).map((especie) => ({ ...x.entrada, especie })));
    const semP = ok.map((x) => (passivaDe(x.entrada.especie) ? { ...x.entrada, source: 'custom', passiva: null } : null));
    const todas = [...ok.map((x) => x.entrada), ...evos.flat(), ...semP.filter(Boolean)];
    const w = await this.lutas(todas);
    let k = ok.length;
    const daEvo = evos.map((es) => es.map((e) => ({ e, w: w[k++] })));
    const daSem = semP.map((e) => (e ? w[k++] : null));
    return ok.map((x, i) => {
      const { entrada: e, ...resto } = x;
      const esp = especieDe(e.especie);
      const p = partes(e, w[i]);
      const iv = avaliarIvs(comoFicha(e));
      const vira = daEvo[i].map((y) => ({ especie: y.e.especie, nome: nomeDe(y.e.especie), nota: somar(partes(y.e, y.w)) })).sort((a, b) => b.nota - a.nota)[0] ?? null;
      return {
        nome: esp.n, ...resto, especie: e.especie, tipos: esp.t, nivel: e.nivel, potencia: e.potencia, qualidade: e.qualidade, shiny: e.shiny, zmove: e.zmove, zFisico: !!e.fisico, zInicial: !!e.zInicial, aoe: e.aoe,
        ivs: Object.fromEntries(STATS.map((s, j) => [s, e.ivs[j]])), total: e.ivs.reduce((s, v) => s + v, 0),
        lugar: iv?.cores ?? {}, usa: iv ? { ataque: iv.ataque, parte: iv.parteAtaque, vira: iv.vira } : null,
        ideal: iv?.ideal ?? null, certos: iv?.pontos ?? null, ataque: iv?.ataque ?? null,
        passiva: nomeDaPassiva(e.especie), passivaVale: daSem[i] === null ? null : Math.round(p.luta - partes(e, daSem[i]).luta), vence: w[i],
        nota: somar(p), partes: Object.fromEntries(Object.entries(p).map(([a, b]) => [a, Math.round(b * 10) / 10])), vira,
      };
    });
  }
}

module.exports = { Cartas, partes, somar, chaveDe, LUTAS };
