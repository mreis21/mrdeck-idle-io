// Onde fica a imagem de cada Pokémon no site do próprio jogo (as mesmas que o tracker público dele mostra) e onde estão a cabeça e o
// pescoço no desenho, para a coroa e a medalha. Aqui não há imagem nenhuma: só o endereço e as medidas. O site do ranking pede cada imagem
// ao jogo, como o tracker faz.
const { especieDe } = require('./motor-pvp');
const { abrir } = require('./guarda');
const BASE = require('./figuras-base.json'); // número do desenho → [hash, x, largura, altura, contorno x, y, l, a, meio, topo da cabeça, pescoço]
const ANCORAS = require('./ancoras.json'); // os que têm flor, canhão ou cauda acima da cabeça: [topo, pescoço] dentro do contorno, medidos à mão

const VALE = 3 * 864e5;
const POR_VEZ = 40;
// As formas especiais usam o desenho da espécie comum
const COMUM = { 2001: 9, 2002: 160, 2003: 154, 2004: 3, 2010: 125, 2011: 148, 2012: 91, 2014: 124, 2015: 221, 2017: 232, 2019: 76, 2020: 112, 2021: 6, 2022: 157, 2023: 34, 2026: 94, 2032: 126, 2033: 247, 2034: 208, 2037: 65, 2047: 105, 2048: 248, 2050: 212, 2051: 149, 2053: 219, 2054: 454, 2055: 103 };
const MEGA2 = new Set([9006, 9445, 9448]);
function desenhoDe(id, shiny) {
  const e = especieDe(id)?.id; if (!e) return null; const b = COMUM[e];
  if (b) return (shiny ? 70000 : 60000) + b;
  if (MEGA2.has(e)) return (shiny ? 88000 : 83000) + e - 9000;
  return e >= 3000 && e < 4000 ? (shiny ? 85000 : 80000) + e - 3000 : (shiny ? 70000 : 60000) + e;
}
// A espécie de onde veio uma Mega ou uma forma especial (Brave Charizard e Mega Charizard Y → Charizard)
const comumDe = (id) => { const e = especieDe(id)?.id; return COMUM[e] ?? (MEGA2.has(e) ? e - 9000 : e >= 3000 && e < 4000 ? e - 3000 : e); };
const semShiny = (lt) => (lt >= 70000 && lt < 80000 ? lt - 10000 : lt >= 85000 ? lt - 5000 : lt);
const chave = (id, shiny) => `${especieDe(id)?.id}${shiny ? 's' : ''}`;
// O que a página mediu vira a mesma linha da tabela
function linha(f) {
  const n = [f.x, f.w, f.h, ...(f.box ?? []), f.cx, f.top].map(Number); if (n.length !== 9 || !n.every(Number.isFinite) || !(n[1] > 0 && n[1] <= 256 && n[2] > 0 && n[2] <= 256 && n[5] > 0 && n[6] > 0)) return null;
  const img = /^\/assets\/asset-packs\/outfits\/male\/(\d+)\/outfits-male-\1-00-([0-9a-f]{6,40})\.webp$/.exec(f.img ?? ''); if (!img || Number(f.y) !== 2) return null;
  const [x, w, h, bx, by, bw, bh, cx, top] = n; const a = ANCORAS[semShiny(Number(img[1]))]; const t = a ? by + a[0] : top;
  return [Number(img[1]), img[2], x, w, h, bx, by, bw, bh, cx, t, a ? by + a[1] : Math.round(t + (by + bh - t) * 0.5)];
}
class Figuras {
  constructor({ arquivo, pedir }) { this.guarda = abrir(arquivo, {}); this.pedir = pedir; this.sem = new Map(); }
  // [número do desenho, hash, x, largura, altura, contorno x, y, l, a, meio, topo, pescoço], ou null
  de(id, shiny) { const g = this.guarda.get()[chave(id, shiny)]; if (g) return g.f; const lt = desenhoDe(id, shiny); return BASE[lt] ? [lt, ...BASE[lt]] : null; }
  // Pede à página do jogo os que faltam e os que já podem ter mudado
  async completar(l) {
    const agora = Date.now(); const g = this.guarda.get(); const faltam = [...new Map(l.map((x) => [chave(x.id, x.shiny), x])).entries()].filter(([k, x]) => (g[k] ? agora - g[k].em > VALE : !this.de(x.id, x.shiny)) && agora - (this.sem.get(k) ?? 0) > 6 * 3600e3); let n = 0;
    for (let i = 0; i < faltam.length; i += POR_VEZ) {
      const lote = faltam.slice(i, i + POR_VEZ); const r = await this.pedir(lote.map(([, x]) => ({ id: Number(x.id), shiny: !!x.shiny }))); if (!r) break;
      for (const [k, x] of lote) { const f = r[`${Number(x.id)}${x.shiny ? 's' : ''}`]; const v = f ? linha(f) : null; if (v) { g[k] = { f: v, em: agora }; n++; } else this.sem.set(k, agora); }
    }
    if (n) this.guarda.set(g);
    return n;
  }
}
module.exports = { comumDe, Figuras, desenhoDe, linha };
