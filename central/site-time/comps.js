// O guia de comps do site: monta os adversários de cada elo com o que o tracker mostra, põe as comps para lutar contra eles e mede chance,
// posição, quem segura o time e quem dá trabalho. Todo mundo entra no mesmo nível e com a mesma ficha, para comparar só a escolha dos cinco.
// Roda no Node (a primeira edição do guia) e num processo à parte do MRdeck, que refaz as notas com o que ele acabou de ler.
(function (root) {
  'use strict';
  const S = root.SimTime; const { U, T, M } = S;
  // nível de treinador mais comum em cada elo, medido na tabela pública do Ranqueado (31/12/2026)
  const ELOS = [
    { k: 'bronze', nome: 'Bronze', L: 500, de: 0, ate: 299 }, { k: 'prata', nome: 'Prata', L: 650, de: 300, ate: 599 }, { k: 'ouro', nome: 'Ouro', L: 850, de: 600, ate: 899 }, { k: 'platina', nome: 'Platina', L: 1000, de: 900, ate: 1199 },
    { k: 'diamante', nome: 'Diamante', L: 2000, de: 1200, ate: 4799 }, { k: 'mestre', nome: 'Mestre', L: 5500, de: 4800, ate: 5199 }, { k: 'topo', nome: 'Topo', L: 11000, de: 5200, ate: 1e9 },
  ];
  const sorteio = (semente) => { let s = Math.imul(semente + 1, 2654435761) >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; };
  const IV = [22, 22, 22, 22, 22, 22]; const tipoZ = (e) => { const t = S.especie(e).t; return t[0] === 'NORMAL' && t[1] ? t[1] : t[0]; };
  const ficha = (e, L, z = tipoZ(e)) => ({ e, n: L, p: 5, q: 1.35, i: IV, z, f: S.ladoDe(e) });
  const ehMega = (e) => /^Mega /.test(S.especie(e)?.n ?? ''); const lendario = (e) => (root.SIM_FORCA?.[S.especie(e)?.id]?.[2] ?? 1) > 1;
  const HABITO = { // onde cada papel costuma ficar, casa a casa, da primeira fileira para trás (times que publicam a formação)
    tank: [4, 19, 25, 28, 9, 1, 0, 2, 2, 2, 7, 2, 0, 0, 0, 0, 0, 3, 0, 1, 1, 0, 2, 0, 0, 0, 2, 0, 1, 0], fighter: [13, 36, 56, 43, 22, 5, 1, 4, 11, 14, 12, 7, 1, 0, 2, 1, 4, 3, 5, 2, 3, 0, 3, 1, 2, 2, 2, 1, 1, 7],
    dps: [1, 6, 9, 7, 2, 3, 1, 1, 0, 2, 6, 1, 3, 0, 0, 2, 2, 3, 2, 1, 0, 0, 0, 0, 2, 0, 2, 0, 0, 1], ranged: [6, 10, 11, 12, 5, 2, 4, 7, 13, 53, 30, 13, 9, 5, 5, 3, 17, 59, 35, 11, 6, 4, 12, 29, 10, 13, 4, 13, 6, 3],
  };
  const papel = (e) => T.papel(S.especie(e).b);
  function casasHabito(l, rnd) { const u = new Set(); return l.map((e) => { const w = HABITO[papel(e)] ?? HABITO.fighter; let t = 0; for (let i = 0; i < 30; i++) if (!u.has(i)) t += w[i] + 0.2; let r = rnd() * t; for (let i = 0; i < 30; i++) { if (u.has(i)) continue; r -= w[i] + 0.2; if (r <= 0) { u.add(i); return i; } } const c = [...Array(30).keys()].find((i) => !u.has(i)); u.add(c); return c; }); }
  const unidades = (l, casas, L, z = null) => l.map((e, i) => U.toUnit(S.entrada(ficha(e, L, z?.[i] ?? undefined)), casas[i]));
  const naturais = (l) => S.casasDe(l.map((e) => ({ e })));

  // ---- Os adversários de um elo: times de verdade daquela faixa e times sorteados pelo quanto cada Pokémon é usado nela ----
  // uso: [[especie, partidas, vitórias em mil]]; reais: [[especies]]
  function campo({ uso = [], reais = [], L, quantos = 80, semente = 1, mega = null }) {
    const rnd = sorteio(semente); const serve = (e) => S.especie(e) && (mega === null || ehMega(e) === mega || !mega); const l = [];
    const bons = reais.filter((t) => t.length >= 4 && t.every(serve)); const vez = [...bons]; for (let i = vez.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [vez[i], vez[j]] = [vez[j], vez[i]]; }
    const deVerdade = vez.slice(0, uso.length ? Math.round(quantos * 0.6) : quantos); for (const t of deVerdade) l.push(t.slice(0, 5));
    const u = uso.filter(([e]) => serve(e)); const total = u.reduce((s, x) => s + x[1], 0);
    while (u.length >= 8 && l.length < quantos) { const t = []; while (t.length < 5) { let r = rnd() * total; const x = u.find((y) => (r -= y[1]) <= 0) ?? u[0]; if (!t.includes(x[0])) t.push(x[0]); } l.push(t); }
    return l.map((t) => ({ t, u: unidades(t, casasHabito(t, rnd), L) }));
  }
  // De 0 a 1: quantas lutas o time ganha. Cada luta usa um adversário e um sorteio só dela, metade de cada lado do tabuleiro.
  let feitas = 0; // quantas lutas já foram feitas, para o guia contar
  function chance(u, b, n, ini = 0) { let s = 0; feitas += n; for (let j = 0; j < n; j++) { const k = ini + j; const a = b[k % b.length].u; const troca = (k + Math.floor(k / b.length)) % 2 === 1; const r = troca ? M.lutar(a, u, k * 13 + 1) : M.lutar(u, a, k * 13 + 1); s += r.empate ? 0.5 : r.venceuA !== troca ? 1 : 0; } return s / n; }

  // ---- A posição: parte da natural e troca casas enquanto o time ganhar mais ----
  function posicoes(l, b, L, { passos = 60, n = 160, semente = 1, z = null, de = null } = {}) {
    const rnd = sorteio(semente); let m = de ?? naturais(l); let v = chance(unidades(l, m, L, z), b, n); const v0 = v;
    for (let p = 0; p < passos; p++) {
      const k = [...m]; const i = Math.floor(rnd() * l.length); const c = rnd() < 0.5 ? Math.floor(rnd() * 30) : perto(k[i], rnd); const j = k.indexOf(c); if (j === i) continue; if (j >= 0) k[j] = k[i]; k[i] = c;
      const u = unidades(l, k, L, z); if (chance(u, b, n / 4) < v - 0.08) continue; const w = chance(u, b, n); if (w > v) { v = w; m = k; }
    }
    return { casas: m, chance: v, antes: v0 };
  }
  const perto = (c, rnd) => { const a = T.CASAS[c]; const l = T.CASAS.map((x, i) => [i, Math.abs(x.cx - a.cx) + Math.abs(x.fileira - a.fileira)]).filter(([i, d]) => i !== c && d <= 2); return l[Math.floor(rnd() * l.length)][0]; };

  // ---- A busca: começa com cinco fortes e troca um por vez pelo que ganhar mais ----
  function buscar(b, L, { pool, fixos = [], evitar = [], passos = 220, n = 120, semente = 1, peso = 22 } = {}) {
    const rnd = sorteio(semente); const w = pool.map((e) => Math.exp((root.SIM_FORCA[S.especie(e).id]?.[0] ?? -60) / peso)); const tw = w.reduce((s, x) => s + x, 0);
    const um = () => { let r = rnd() * tw; for (let i = 0; i < pool.length; i++) if ((r -= w[i]) <= 0) return pool[i]; return pool[0]; };
    const nova = (t) => evitar.every((a) => a.filter((e) => t.includes(e)).length <= 2);
    let t = [...fixos]; let c = 0; do { t = [...fixos]; while (t.length < 5) { const e = um(); if (!t.includes(e)) t.push(e); } } while (!nova(t) && ++c < 400);
    let v = chance(unidades(t, naturais(t), L), b, n);
    for (let p = 0; p < passos; p++) { const i = fixos.length + Math.floor(rnd() * (5 - fixos.length)); const e = um(); if (t.includes(e)) continue; const k = t.map((x, j) => (j === i ? e : x)); if (!nova(k)) continue; const u = unidades(k, naturais(k), L); if (chance(u, b, n / 4) < v - 0.1) continue; const x = chance(u, b, n); if (x > v) { v = x; t = k; } }
    return { t, v };
  }

  // ---- O que cada um faz no time ----
  function papeis(l, casas, b, L, n = 160, z = null) {
    const u = unidades(l, casas, L, z); const r = l.map(() => ({ dano: 0, levou: 0, abates: 0, cai: 0 })); const contra = new Map(); let ganhou = 0; feitas += n;
    for (let k = 0; k < n; k++) {
      const a = b[k % b.length]; const f = M.lutar(u, a.u, k * 17 + 5); const v = f.empate ? 0.5 : f.venceuA ? 1 : 0; ganhou += v;
      for (const x of f.unidades) if (x.lado === 0) { const y = r[x.slot]; y.dano += x.est.dano; y.levou += x.est.recebido; y.abates += x.est.abates; y.cai += x.vivo ? 0 : 1; }
      for (const e of new Set(a.t)) { const y = contra.get(e) ?? [0, 0]; y[0]++; y[1] += v; contra.set(e, y); }
    }
    const td = r.reduce((s, x) => s + x.dano, 0) || 1; const tl = r.reduce((s, x) => s + x.levou, 0) || 1;
    return { chance: ganhou / n, l: r.map((x) => ({ dano: x.dano / td, levou: x.levou / tl, abates: x.abates / n, cai: x.cai / n })), contra: [...contra].map(([e, [q, v]]) => ({ e, n: q, v: v / q })) };
  }
  // Quanto o time perde sem o Z-Move de cada um: quem deve ganhar o Z-Move primeiro
  function ordemDoZ(l, casas, b, L, n = 160) { const cheio = l.map((e) => ficha(e, L)); const de = (sem) => cheio.map((x, i) => U.toUnit(S.entrada(i === sem ? { ...x, z: null } : x), casas[i])); const c = chance(de(-1), b, n); return l.map((_, i) => c - chance(de(i), b, n)); }
  // Quem entra no lugar de quem com menos perda
  function trocas(l, casas, b, L, pool, { n = 160, quantos = 3, semente = 1, testar = 10 } = {}) {
    const rnd = sorteio(semente); const forca = (e) => root.SIM_FORCA[S.especie(e).id]?.[0] ?? -60;
    return l.map((e, i) => { const ps = U.passiveOf(e); const t0 = S.especie(e).t; const c = pool.filter((x) => !l.includes(x)).map((x) => [x, forca(x) + (ps && U.passiveOf(x) === ps ? 14 : 0) + (S.especie(x).t.some((t) => t0.includes(t)) ? 8 : 0) + (papel(x) === papel(e) ? 6 : 0) + rnd()]).sort((a, z) => z[1] - a[1]).slice(0, testar).map(([x]) => x);
      return c.map((x) => [x, chance(unidades(l.map((y, j) => (j === i ? x : y)), casas, L), b, n)]).sort((a, z) => z[1] - a[1]).slice(0, quantos); });
  }
  // Comp contra comp: [i][j] = quanto a comp i ganha da j
  function duelo(a, za, b, zb, L, n) { return chance(unidades(a, za, L), [{ u: unidades(b, zb, L) }], n); }

  const MULT_NIVEL = [0.5, 0.7, 0.85, 1, 1.2, 1.45, 1.75, 2.1]; const logit = (p) => { const q = Math.min(0.99, Math.max(0.01, p)); return Math.log(q / (1 - q)); };
  // A folga: quanto mais nível os adversários podem ter até a luta ficar meio a meio. campoDe(m) dá os adversários com m vezes o nível do elo.
  function folga(l, casas, L, campoDe, n = 160, ini = 500) {
    const u = unidades(l, casas, L); const v = {}; const de = (i) => (v[i] ??= chance(u, campoDe(MULT_NIVEL[i]), n, ini)); let i = 3; const igual = de(3);
    if (igual >= 0.5) { while (i < MULT_NIVEL.length - 1 && de(i) >= 0.5) i++; if (de(i) >= 0.5) return { f: Math.round(100 * (MULT_NIVEL[i] * 1.05 - 1)), w: Math.round(100 * igual) }; } else { while (i > 0 && de(i) < 0.5) i--; if (de(i) < 0.5) return { f: Math.round(100 * (MULT_NIVEL[i] * 0.95 - 1)), w: Math.round(100 * igual) }; i++; }
    const a = logit(de(i - 1)); const b = logit(de(i)); const p = a === b ? 0.5 : a / (a - b); const x = Math.log(MULT_NIVEL[i - 1]); return { f: Math.round(100 * (Math.exp(x + p * (Math.log(MULT_NIVEL[i]) - x)) - 1)), w: Math.round(100 * igual) };
  }
  // Quanto uma espécie rende no meio de quatro comuns do elo, em dois times diferentes
  const COMPANHIA = [[6, 9, 248, 460], [3, 445, 94, 392]]; const NO_TOPO = [[3006, 3009, 3248, 3445], [3149, 3154, 3376, 3260]];
  function rende(e, L, campoDe, n = 160, topo = false) { let s = 0; for (const [i, c] of (topo ? NO_TOPO : COMPANHIA).entries()) { const l = [...c.filter((x) => x !== e).slice(0, 4), e]; while (l.length < 5) l.unshift(topo ? 3282 : 149); const u = unidades(l, naturais(l), L); s += logit((chance(u, campoDe(1), n, 100 + i * 1000) + chance(u, campoDe(1.2), n, 5000 + i * 1000)) / 2); } return Math.round(100 * s / COMPANHIA.length); }
  // Um nome curto pelo que a comp tem de mais marcante
  const TIPO_PT = { FIRE: 'Fogo', WATER: 'Água', GRASS: 'Planta', ELECTRIC: 'Elétrico', NORMAL: 'Normal', ICE: 'Gelo', FIGHTING: 'Lutador', POISON: 'Veneno', GROUND: 'Terra', FLYING: 'Voador', PSYCHIC: 'Psíquico', BUG: 'Inseto', ROCK: 'Pedra', GHOST: 'Fantasma', DRAGON: 'Dragão', DARK: 'Sombrio', STEEL: 'Aço', FAIRY: 'Fada' };
  const MARCANTE = [['rain_dance', 'Chuva'], ['intimidate', 'Intimidate'], ['rock_smash', 'Rock Smash'], ['freeze', 'Freeze'], ['leech_seed', 'Leech Seed'], ['burn', 'Burn'], ['poison', 'Poison'], ['rocky_helmet', 'Rocky Helmet']];
  function nomear(l, dano = null) {
    const n = (e) => S.especie(e).n; const estrela = l.map((e, i) => [e, dano?.[i] ?? 0]).sort((a, b) => b[1] - a[1]).map(([e]) => n(e)); const t = S.especie(l[0]).t.find((x) => l.every((e) => S.especie(e).t.includes(x))); if (t) return `Só ${TIPO_PT[t]}`;
    const ps = l.map((e) => U.passiveOf(e)); const m = MARCANTE.find(([p]) => ps.includes(p)); return ps.filter(Boolean).length >= 3 && m ? `${m[1]} com ${estrela[0]}` : `${estrela[0]} e ${estrela[1]}`;
  }
  root.SimComps = { ELOS, casasHabito, lutas: () => feitas, folga, rende, nomear, campo, chance, unidades, naturais, posicoes, buscar, papeis, ordemDoZ, trocas, duelo, ficha, papel, ehMega, lendario, tipoZ, sorteio };
})(typeof self !== 'undefined' ? self : globalThis);
