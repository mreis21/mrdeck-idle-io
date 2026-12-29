// Quanto tempo leva para upar. A curva é a do jogo (Pokepédia, "Níveis e XP"); o ritmo é medido na própria conta.
const xpTotal = (L) => (L <= 1 ? 0 : Math.round((50 / 3) * (L ** 3 - 6 * L ** 2 + 17 * L - 12)));
// Parte do XP que cada casa passa para o Pokémon que está nela (tabela RARIDADES_CASA do jogo)
const CASAS = [{ id: 'comum', nome: 'Comum', parte: 0.25 }, { id: 'incomum', nome: 'Incomum', parte: 0.4 }, { id: 'rara', nome: 'Rara', parte: 0.75 }, { id: 'mitica', nome: 'Mítica ou Lendária', parte: 1 }];
const FOLGA_TREINADOR = 5; // o jogo só deixa usar Pokémons até 5 níveis acima do treinador
const HORA = 3600e3;

const horasAte = (de, ate, porHora) => (!(porHora > 0) ? null : Math.max(0, xpTotal(ate) - xpTotal(de)) / porHora);
// Até que nível dá para chegar em tantas horas
function nivelEm(de, horas, porHora) {
  if (!(porHora > 0) || !(horas > 0)) return de;
  const alvo = xpTotal(de) + porHora * horas;
  let a = de; let b = de + 1;
  while (xpTotal(b) <= alvo && b < 200000) { a = b; b *= 2; }
  while (b - a > 1) { const m = Math.floor((a + b) / 2); if (xpTotal(m) <= alvo) a = m; else b = m; }
  return Math.floor(a);
}

// O XP total de um Pokémon: o jogo pode mandar o total ou só o que já juntou no nível de agora
function totalDe(p) {
  const l = Number(p.level); const x = Number(p.xp);
  if (!(l >= 1)) return null;
  const base = xpTotal(l);
  if (!Number.isFinite(x) || p.xp === null || p.xp === undefined) return base;
  if (x >= base && x < xpTotal(l + 1) * 1.001) return x;
  return x >= 0 && x <= xpTotal(l + 1) - base ? base + x : base;
}

// Mede quanto XP por hora cada Pokémon da conta está ganhando de verdade
class Ritmo {
  constructor(agora = () => Date.now()) { this.agora = agora; this.m = new Map(); }
  ver(conta, pokemons) {
    const t = this.agora();
    const m = this.m.get(conta) ?? this.m.set(conta, new Map()).get(conta);
    for (const p of pokemons ?? []) {
      const x = totalDe(p);
      if (x === null) continue;
      const l = m.get(p.id);
      if (!l) { m.set(p.id, [[t, x]]); continue; }
      const u = l[l.length - 1];
      if (x < u[1]) { m.set(p.id, [[t, x]]); continue; } // perdeu XP: começa de novo
      if (t - u[0] >= 60e3) { l.push([t, x]); while (l.length > 2 && t - l[0][0] > 6 * HORA) l.shift(); }
    }
  }
  // { porHora, nivel } de quem está ganhando XP, do mais rápido para o mais lento. Precisa de 10 minutos de medida.
  de(conta) {
    const out = [];
    for (const [id, l] of this.m.get(conta) ?? []) {
      const [t0, x0] = l[0]; const [t1, x1] = l[l.length - 1];
      if (t1 - t0 >= 600e3 && x1 > x0) out.push({ id, porHora: ((x1 - x0) / (t1 - t0)) * HORA });
    }
    return out.sort((a, b) => b.porHora - a.porHora);
  }
}

module.exports = { xpTotal, horasAte, nivelEm, totalDe, Ritmo, CASAS, FOLGA_TREINADOR };
