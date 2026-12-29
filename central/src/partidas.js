// As partidas do Ranqueado das suas contas, lidas no tracker público do jogo. Servem para treinar o seu time contra os times que ele
// enfrenta de verdade. Guarda só espécie, nível e quem ganhou: nenhum nick de adversário.
const { abrir } = require('./guarda');
const { especieDe, nomeDe } = require('./motor-pvp');

const MAX = 160; // por conta
const IDADE = 7 * 24 * 3600e3;
// O tracker mostra o nível de batalha, que é achatado acima do 150: 150 × (nível / 150)^0,45
const nivelReal = (b) => (b <= 150 ? b : Math.round(150 * (b / 150) ** (1 / 0.45)));
const time = (l) => (Array.isArray(l) ? l : []).slice(0, 5).map((x) => [Number(x?.id), nivelReal(Number(x?.nivel) || 0), x?.shiny ? 1 : 0]).filter(([id, n]) => n > 0 && especieDe(id));

class Partidas {
  constructor(arquivo) { this.g = abrir(arquivo, {}); }
  de(id) { return this.g.get()[id] ?? { vistas: 0, em: null, l: [] }; }
  // linhas do tracker: [{ em, venci, ele: { pks } }]
  receber(id, linhas, agora = Date.now()) {
    const c = this.de(id); const m = new Map(c.l.map((x) => [x.em, x])); let n = 0;
    for (const x of Array.isArray(linhas) ? linhas : []) {
      const em = Date.parse(x?.em); if (!em || m.has(em) || agora - em > IDADE) continue;
      const t = time(x.ele?.pks); if (t.length < 3) continue;
      m.set(em, { em, v: x.venci === true ? 1 : 0, t }); n++;
    }
    const l = [...m.values()].filter((x) => agora - x.em <= IDADE).sort((a, b) => b.em - a.em).slice(0, MAX);
    this.g.mudar((d) => { d[id] = { vistas: c.vistas + n, em: agora, l }; });
    return n;
  }
  times(id) { return this.de(id).l.map((x) => x.t); }
  vistas(id) { return this.de(id).vistas; }
  // Quem mais aparece do outro lado e contra quem você mais perde
  resumo(id) {
    const c = this.de(id); if (!c.l.length) return null;
    const m = new Map();
    for (const x of c.l) for (const e of new Set(x.t.map((y) => y[0]))) { const y = m.get(e) ?? { especie: e, nome: nomeDe(e), vezes: 0, v: 0 }; y.vezes++; y.v += x.v; m.set(e, y); }
    const l = [...m.values()].map((x) => ({ especie: x.especie, nome: x.nome, vezes: x.vezes, vence: x.v / x.vezes })); const v = c.l.reduce((s, x) => s + x.v, 0);
    return { em: c.em, total: c.l.length, vitorias: v, desde: c.l.at(-1).em, comuns: [...l].sort((a, b) => b.vezes - a.vezes).slice(0, 8), duros: l.filter((x) => x.vezes >= 4 && x.vence < v / c.l.length).sort((a, b) => a.vence - b.vence).slice(0, 6) };
  }
}
module.exports = { Partidas, nivelReal };
