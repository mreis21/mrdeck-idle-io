// As contas do simulador de time do site: monta os adversários, calcula a chance de ganhar, deduz a força de cada um pelo HP que o tracker
// mostra e mede quanto um Pokémon rende na hunt. Roda num Web Worker do navegador e também no Node, para os testes.
(function (root) {
  'use strict';
  const { SimUnits: U, PokeIdleTabuleiro: T, PokeIdleMotor: M } = root;
  const POT = [1, 1.05, 1.1, 1.25, 2]; const ZERO = [0, 0, 0, 0, 0, 0]; const MEIO = [16, 16, 16, 16, 16, 16]; const HP = 18; // no tabuleiro, HP = stat x 12 x 1,5
  const sorteio = (semente) => { let s = semente >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; };
  const especie = (e) => U.SPECIES.get(U.currentId(Number(e))) ?? null;
  // o tracker mostra o nível de batalha, achatado acima do 150
  const nivelReal = (b) => (b <= 150 ? b : Math.round(150 * (b / 150) ** (1 / 0.45)));

  // Entrada do motor. x: { e, n, p, s, q, i, z (tipo do Z-Move), f (físico), ini (Z-Move do inicial) }
  const entrada = (x) => ({ especie: x.e, nivel: Math.max(1, Math.round(x.n)), shiny: !!x.s, potencia: x.p || 1, qualidade: x.q || 1.3, ivs: x.i || MEIO, refino: x.r || ZERO, zmove: x.z || null, zInicial: !!x.ini, fisico: x.z && (x.f === undefined || x.f === null) ? ladoDe(x.e) : !!x.f, aoe: false });
  const hpDe = (x) => { const s = U.statsOf(entrada(x), U.battleLevel(Math.round(x.n))); return s ? s.hp * HP : 0; };
  // O lado por onde o Pokémon bate mais com o Z-Move
  const ladoDe = (e) => { const b = especie(e)?.b; return !!b && b[1] >= b[3]; };

  // ---- A força pelo HP: o tracker não mostra IV, qualidade nem potência, mas mostra o HP inteiro de quem caiu ----
  const INICIAIS = new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 3003, 3006, 3009]); // todo inicial é P2, qualidade 1,6 e IV 27 (08/12/2026)
  function peloHp(x, hp) {
    if (!(hp > 0)) return null; const de = (p, q, i) => hpDe({ ...x, p, q, i });
    if (!x.s && [...INICIAIS].some((k) => k === x.e) && Math.abs(de(2, 1.6, [27, 27, 27, 27, 27, 27]) / hp - 1) < 0.012) return { p: 2, q: 1.6, i: [27, 27, 27, 27, 27, 27], inicial: true };
    // pesa todas as combinações de potência, qualidade e IV de HP que dão esse HP, pelo quanto cada uma aparece no Ranqueado
    const k = hp / de(1, 1, MEIO); const b = especie(x.e).b[0]; const peso = [0, 0, 0, 0, 0]; const q = [0, 0, 0, 0, 0]; const iv = [0, 0, 0, 0, 0]; let perto = null;
    for (let p = 0; p < 5; p++) for (let v = 1; v <= 32; v++) {
      const ql = ((k * (b + 32)) / ((b + 2 * v) * POT[p])) ** (1 / 0.95); if (ql < 0.8 || ql > 1.8) { const f = ql < 0.8 ? 0.8 - ql : ql - 1.8; if (!perto || f < perto[0]) perto = [f, p, ql < 0.8 ? 0.8 : 1.8, v]; continue; }
      const w = COMUM[x.s ? 1 : 0][p] * Math.exp(-(((ql - 1.22) / 0.17) ** 2) / 2); peso[p] += w; q[p] += w * ql; iv[p] += w * v;
    }
    const p = peso.reduce((m, v, i) => (v > peso[m] ? i : m), 0); if (!peso[p]) return { p: perto[1] + 1, q: perto[2], i: MEIO.map((v, j) => (j ? v : perto[3])) };
    return { p: p + 1, q: Math.round((q[p] / peso[p]) * 1000) / 1000, i: MEIO.map((v, j) => (j ? v : Math.round(iv[p] / peso[p]))) };
  }
  const COMUM = [[0.1, 0.1, 0.1, 0.1, 0.6], [0.8, 0.1, 0.06, 0.03, 0.01]]; // P1 a P5: comum e shiny

  // ---- Os adversários ----
  // Onde cada papel costuma começar no tabuleiro, casa a casa, da primeira fileira para trás
  const CASAS = {
    tank: [4, 19, 25, 28, 9, 1, 0, 2, 2, 2, 7, 2, 0, 0, 0, 0, 0, 3, 0, 1, 1, 0, 2, 0, 0, 0, 2, 0, 1, 0], fighter: [13, 36, 56, 43, 22, 5, 1, 4, 11, 14, 12, 7, 1, 0, 2, 1, 4, 3, 5, 2, 3, 0, 3, 1, 2, 2, 2, 1, 1, 7],
    dps: [1, 6, 9, 7, 2, 3, 1, 1, 0, 2, 6, 1, 3, 0, 0, 2, 2, 3, 2, 1, 0, 0, 0, 0, 2, 0, 2, 0, 0, 1], ranged: [6, 10, 11, 12, 5, 2, 4, 7, 13, 53, 30, 13, 9, 5, 5, 3, 17, 59, 35, 11, 6, 4, 12, 29, 10, 13, 4, 13, 6, 3],
  };
  function casasPeloPapel(l, rnd) {
    const usadas = new Set();
    return l.map((x) => {
      const w = CASAS[T.papel(especie(x.e).b)] ?? CASAS.fighter; let t = 0; for (let i = 0; i < 30; i++) if (!usadas.has(i)) t += w[i] + 0.2;
      let r = rnd() * t; for (let i = 0; i < 30; i++) { if (usadas.has(i)) continue; r -= w[i] + 0.2; if (r <= 0) { usadas.add(i); return i; } }
      const c = [...Array(30).keys()].find((i) => !usadas.has(i)); usadas.add(c); return c;
    });
  }
  const casasDe = (l) => T.posicionar(l.map(() => null), l.map((x) => especie(x.e).b));
  const unidades = (l, casas = casasDe(l)) => l.map((x, i) => ({ ...U.toUnit(entrada(x), casas[i]), zInicial: !!x.ini }));
  const media = (l) => l.reduce((s, v) => s + v, 0) / Math.max(1, l.length); const mediana = (l) => { const o = [...l].sort((a, b) => a - b); return o[o.length >> 1]; };
  // O que falta na ficha de um adversário vem de um Pokémon parecido entre os comuns do Ranqueado
  function completar(x, rnd) {
    const k = x.hp ? peloHp(x, x.hp) : null; const iguais = root.SIM_CAMPO.pool.filter((y) => y[0] === x.e); const m = iguais.length ? iguais[Math.floor(rnd() * iguais.length)] : null;
    const base = m ? { p: x.s && !m[3] ? 1 : m[1], q: m[2], i: m[4], ...(x.sabeZ ? {} : { z: m[5] || null, f: !!m[6] }) } : { p: x.s ? 1 : 5, q: 1.25, i: MEIO };
    return { ...base, ...(k ? { p: k.p, q: k.q, i: k.i } : {}), ...(x.z ? { z: x.z, f: ladoDe(x.e), ini: !!x.ini } : x.sabeZ ? { z: null } : {}), e: x.e, n: x.n, s: x.s };
  }
  // reais: times das últimas partidas (do tracker); sem eles, times que jogadores enfrentaram de verdade, no nível do seu
  function banco({ meu, reais = [], vezes = 4, semente = 1 }) {
    const r = []; const nivel = media(meu.map((x) => x.n)); let times = reais;
    if (reais.length < 8) { const todos = root.SIM_CAMPO.times; const alvo = mediana(todos.map((t) => media(t.map((x) => x[1])))); const k = (nivel * 1.05) / alvo; const passo = todos.length / 40; times = Array.from({ length: 40 }, (_, i) => todos[Math.floor(i * passo)].map(([e, n, s]) => ({ e, n: Math.max(1, Math.round(n * k)), s }))); vezes = 2; }
    for (let v = 0; v < vezes; v++) times.forEach((t, i) => { const rnd = sorteio((semente * 7919 + v * 1013 + i * 31 + 1) * 2654435761); for (let j = 0; j < 5; j++) rnd(); const l = t.filter((x) => especie(x.e)).map((x) => completar(x, rnd)); if (l.length) r.push({ i, l, u: unidades(l, casasPeloPapel(l, rnd)) }); });
    return r;
  }
  const escalar = (b, k) => b.map((x) => ({ ...x, u: x.u.map((u) => ({ ...u, stats: Object.fromEntries(Object.entries(u.stats).map(([a, v]) => [a, v * k])) })) }));

  // Quantas de `n` lutas o time ganha (empate vale meia). Cada luta usa um adversário do banco e uma semente só dela.
  function placar(u, b, n, ini = 0) {
    let s = 0; for (let j = 0; j < n; j++) { const k = ini + j; const a = b[k % b.length]; const troca = k % 2 === 1; const r = troca ? M.lutar(a.u, u, k * 13 + 1) : M.lutar(u, a.u, k * 13 + 1); s += r.empate ? 0.5 : r.venceuA !== troca ? 1 : 0; } return s;
  }
  // Ajusta a força dos adversários até o time de hoje ganhar o que ele ganha de verdade
  function calibrar(u, b, alvo) {
    let lo = Math.log(0.05); let hi = Math.log(20); let k = 1; const n = Math.max(80, b.length);
    for (let i = 0; i < 11; i++) { const m = i === 0 ? 0 : (lo + hi) / 2; k = Math.exp(m); if (placar(u, escalar(b, k), i < 5 ? n / 2 : n) / (i < 5 ? n / 2 : n) > alvo) lo = m; else hi = m; if (hi - lo < 0.012) break; }
    return Math.exp((lo + hi) / 2);
  }
  // A melhor posição: parte da natural (ou da que já é boa) e troca casas enquanto ganhar mais, sempre nas mesmas lutas
  function posicao(t, b, { de = null, passos = 40, n = 96, semente = 1 } = {}) {
    const rnd = sorteio(Math.imul(semente + 3, 2654435761)); const perto = (c) => { const a = T.CASAS[c]; const l = T.CASAS.map((x, i) => [i, Math.abs(x.cx - a.cx) + Math.abs(x.fileira - a.fileira)]).filter(([i, d]) => i !== c && d <= 2); return l[Math.floor(rnd() * l.length)][0]; };
    let m = de ?? casasDe(t); let v = placar(unidades(t, m), b, n, 9000) / n;
    for (let p = 0; p < passos; p++) { const k = [...m]; const i = Math.floor(rnd() * t.length); const c = rnd() < 0.45 ? Math.floor(rnd() * 30) : perto(k[i]); const j = k.indexOf(c); if (j === i) continue; if (j >= 0) k[j] = k[i]; k[i] = c; const u = unidades(t, k); if (placar(u, b, n / 4, 9000) / (n / 4) < v - 0.1) continue; const w = placar(u, b, n, 9000) / n; if (w > v) { v = w; m = k; } }
    return m;
  }
  // Contra quais Pokémons o time mais ganha e mais perde nessas lutas
  function contraQuem(u, b, n) {
    const m = new Map(); let total = 0;
    for (let k = 0; k < n; k++) { const a = b[k % b.length]; const troca = k % 2 === 1; const r = troca ? M.lutar(a.u, u, k * 17 + 5) : M.lutar(u, a.u, k * 17 + 5); const v = r.empate ? 0.5 : r.venceuA !== troca ? 1 : 0; total += v; for (const e of new Set(a.l.map((x) => x.e))) { const y = m.get(e) ?? [0, 0, new Set()]; y[0]++; y[1] += v; y[2].add(a.i); m.set(e, y); } }
    return { chance: total / n, l: [...m].map(([e, [q, v, t]]) => ({ e, n: q, times: t.size, v: v / q })) };
  }

  // ---- Força aproximada, para escolher quem vale a pena testar nas lutas ----
  const forcaDe = (x) => {
    const e = especie(x.e); const E = root.SIM_FORCA?.[e?.id]; if (!e || !E) return null; const l = U.battleLevel(Math.round(x.n)); const s = U.statsOf(entrada(x), l); if (!s) return null;
    const at = e.b[1] >= e.b[3] ? Math.max(s.atk, s.spAtk * 0.8) : Math.max(s.spAtk, s.atk * 0.8);
    return E[0] / 100 + 0.45 * Math.log(at / (e.b[1] >= e.b[3] ? e.b[1] : e.b[3])) + 0.33 * Math.log(s.hp / e.b[0]) + 0.11 * Math.log(s.def / e.b[2]) + 0.11 * Math.log(s.spDef / e.b[4]) + 0.45 * Math.log((2 * l) / 5 + 2) - (x.z ? 0 : 0.12);
  };
  const forcaDeHunt = (x) => { const e = especie(x.e); const E = root.SIM_FORCA?.[e?.id]; if (!E) return null; const f = e.b[1] >= e.b[3] ? 1 : 3; const i = x.i || MEIO; return (E[1] / 100) * POT[(x.p || 1) - 1] * (x.s ? 3 : 1) * (E[2] || 1) * ((e.b[f] + 2 * i[f]) / (e.b[f] + 32)) * ((x.q || 1.3) / 1.4) ** 0.8 * (x.n / 1000) ** 2 * (x.z ? 1.3 : 1); };

  // ---- Tipos ----
  const TIPOS = ['NORMAL', 'FIRE', 'WATER', 'GRASS', 'ELECTRIC', 'ICE', 'FIGHTING', 'POISON', 'GROUND', 'FLYING', 'PSYCHIC', 'BUG', 'ROCK', 'GHOST', 'DRAGON', 'DARK', 'STEEL', 'FAIRY'];
  const AMP = { '-2': 1 / 6, '-1': 1 / 3, 0: 1, 1: 2.5, 2: 5.5 };
  const vezes = (g, tipos) => (tipos.some((t) => M.IMUNE[g]?.includes(t)) ? 0 : AMP[Math.max(-2, Math.min(2, tipos.reduce((s, t) => s + (M.SE[g]?.includes(t) ? 1 : 0) - (M.NVE[g]?.includes(t) ? 1 : 0), 0)))]);
  function tiposDoTime(l) {
    const es = l.map((x) => especie(x.e)); const golpes = es.map((e, i) => [...new Set([...(e.m ?? []).filter((m) => m[3] >= 70).map((m) => m[1]), ...(l[i].z ? [l[i].z] : [])])]);
    return TIPOS.map((t) => ({ t, fracos: es.map((e, i) => (vezes(t, e.t) > 1 ? i : -1)).filter((i) => i >= 0), resiste: es.map((e, i) => (vezes(t, e.t) < 1 ? i : -1)).filter((i) => i >= 0), bate: golpes.map((g, i) => (g.some((k) => vezes(k, [t]) > 1) ? i : -1)).filter((i) => i >= 0) }));
  }

  // ---- Hunt: abates por hora contra os selvagens da região do seu nível, com vida, recarga e caminhada ----
  const EXPO = [0.95, 0.8, 0.8, 0.8, 0.8, 0.95]; const REGIOES = [[1, 151, 1], [152, 251, 200], [252, 386, 500], [387, 493, 1000], [494, 649, 5000], [650, 721, 10000], [722, 809, 25000], [810, 905, 40000], [906, 1025, 75000]];
  const nasceu = (b, i, L, q, m) => b.slice(0, 6).map((v, j) => ((v + 2 * i[j]) * L) / 100 * q ** EXPO[j] * m);
  let alvosDe = null;
  function alvos(L) {
    const r = REGIOES.filter((x) => x[2] <= L).at(-1); if (alvosDe?.r === r) return alvosDe.l;
    const l = [...U.SPECIES.values()].filter((e) => e.id >= r[0] && e.id <= r[1] && !(root.SIM_FORCA?.[e.id]?.[2] > 1) && (e.m ?? []).some((m) => m[3] >= 600)); alvosDe = { r, l }; return l;
  }
  function hunt(x, Lm, alvo, anda = 1500) {
    const e = especie(x.e); const iv = x.i || MEIO; const m = POT[(x.p || 1) - 1] * (x.s ? 3 : 1) * (root.SIM_FORCA?.[e.id]?.[2] || 1); const s = nasceu(e.b, iv, x.n, x.q || 1.3, m); const w = nasceu(alvo.b, MEIO, Lm, 1.15, 1); const hp = w[0] * 60;
    const d = 1 - (Math.min(7, e.b[5] <= 120 ? e.b[5] / 20 : 6 + (e.b[5] - 120) / 40) * iv[5]) / 32 / 100; const base = ((2 * x.n) / 5 + 2) / 50 * 0.925;
    const golpe = (tp, cat, p, cd) => ({ v: base * p * (e.t.includes(tp) ? 1.5 : 1) * vezes(tp, alvo.t) * (cat !== 1 ? s[1] / w[2] : s[3] / w[4]), cd: cd * d, em: 0 });
    const l = (e.m ?? []).map((g) => golpe(g[1], g[2], g[3], g[4])).filter((g) => g.v > 0); if (x.z) { const g = golpe(x.z, s[1] >= s[3] ? 0 : 1, x.ini ? 1400 : 2800, 60000); if (g.v > 0) l.push(g); } l.sort((a, b) => b.v - a.v);
    const t1 = vezes(e.t[0], alvo.t) > 0 ? e.t[0] : e.t[1]; const inv = t1 ? base * 30 * 1.5 * vezes(t1, alvo.t) * s[1] / w[2] : 0; const pas = Math.max(400, 900 - 10 * iv[5]); const cdi = 2000 - 10 * iv[5];
    let t = 0; let ip = 0; let k = 0; const FIM = 900000;
    while (t < FIM && k < 400) { let v = hp; while (v > 0 && t < FIM) { const g = l.find((y) => y.em <= t); if (g) { v -= g.v; g.em = t + g.cd; t += pas; } else if (t >= ip && inv > 0) { v -= inv; ip = t + cdi; t += pas; } else { let n = inv > 0 ? ip : Infinity; for (const y of l) if (y.em < n) n = y.em; t = Math.max(t + 1, n); } } if (v <= 0) k++; t += anda; }
    // quanto ele aguenta apanhando de um selvagem
    const bw = ((2 * Lm) / 5 + 2) / 50 * 0.925 * 1.8; const gs = (alvo.m ?? []).map((g) => ({ v: bw * g[3] * (alvo.t.includes(g[1]) ? 1.5 : 1) * vezes(g[1], e.t) * (g[2] !== 1 ? w[1] / s[2] : w[3] / s[4]), cd: g[4], em: 0 })).sort((a, b) => b.v - a.v); let tt = 0; let dn = 0;
    while (tt < 60000) { const g = gs.find((y) => y.em <= tt); if (g) { dn += g.v; g.em = tt + g.cd; } else dn += bw * 45 * w[1] / s[2]; tt += 1400; }
    return { kh: k / (t / 3.6e6), seg: (s[0] * 12) / (dn / 60) };
  }
  // geral: a média de todas as hunts; boas: a quarta parte em que ele rende mais
  function huntGeral(x, L) {
    const Lm = Math.max(5, L * 0.94); const r = alvos(L).map((a) => ({ e: a.id, ...hunt(x, Lm, a) })).sort((a, b) => b.kh - a.kh); const n = r.length; const q = Math.max(1, Math.floor(n / 4)); const boas = r.slice(0, q);
    return { geral: n / r.reduce((s, y) => s + 1 / Math.max(y.kh, 0.5), 0), boas: media(boas.map((y) => y.kh)), aguenta: mediana(r.map((y) => y.seg)), aguentaBoas: mediana(boas.map((y) => y.seg)), onde: r.slice(0, 4).map((y) => y.e) };
  }

  // As formas finais de quem ainda evolui (sem as Megas)
  function finais(e, vistos = new Set()) { const y = especie(e); if (!y || vistos.has(y.id)) return []; vistos.add(y.id); const l = (y.evo ?? []).map(especie).filter((k) => k && !/^Mega /.test(k.n)); return l.length ? [...new Set(l.flatMap((k) => finais(k.id, vistos)))] : [y.id]; }

  // ---- O que a página pode pedir ao trabalhador ----
  function ops() {
    let B = null;
    return {
      // o HP inteiro de cada um vira potência, qualidade e IVs prováveis
      fichas: ({ l }) => l.map((x) => ({ ...x, ...(x.hp && !x.certo ? peloHp(x, x.hp) : {}) })),
      calibrar: ({ meu, reais, alvo }) => { const b = banco({ meu, reais }); return calibrar(unidades(meu), b, alvo); },
      banco: ({ meu, reais, k }) => { B = escalar(banco({ meu, reais }), k); return B.length; },
      lutas: ({ l }) => l.map(({ t, n, ini }) => placar(unidades(t), B, n, ini)),
      contra: ({ t, n }) => contraQuem(unidades(t), B, n),
      tipos: ({ t }) => tiposDoTime(t),
      casas: ({ t }) => casasDe(t),
      papeis: ({ t }) => t.map((x) => T.papel(especie(x.e).b)),
      posicao: ({ t, de, passos, semente }) => posicao(t, B, { de, passos, semente }),
      nasCasas: ({ t, casas, n, ini }) => placar(unidades(t, casas), B, n, ini),
      // força de cada candidato, como está e (para quem é de nível baixo ou ainda evolui) já evoluído no nível `teto`
      triar: ({ l, teto }) => l.map((x) => { const f = finais(x.e); const evolui = f.length > 1 || f[0] !== especie(x.e)?.id; let m = null; for (const e of f) { const y = { ...x, e, n: Math.max(teto, x.n), ...(x.z ? { f: ladoDe(e) } : {}) }; const v = forcaDe(y); if (v !== null && (!m || v > m[0])) m = [v, e]; } return [evolui ? null : forcaDe(x), m?.[0] ?? null, m?.[1] ?? x.e, evolui ? 1 : 0]; }),
      hunts: ({ l, n }) => l.map((x) => huntGeral(x, n)),
      triarHunt: ({ l, teto }) => l.map((x) => { const f = finais(x.e); const evolui = f.length > 1 || f[0] !== especie(x.e)?.id; let m = null; for (const e of f) { const v = forcaDeHunt({ ...x, e, n: Math.max(teto, x.n) }); if (v !== null && (!m || v > m[0])) m = [v, e]; } return [evolui ? null : forcaDeHunt(x), m?.[0] ?? null, m?.[1] ?? x.e, evolui ? 1 : 0]; }),
    };
  }

  root.SimTime = { ops, finais, U, T, M, especie, entrada, hpDe, peloHp, nivelReal, banco, escalar, placar, calibrar, contraQuem, posicao, unidades, casasDe, forcaDe, forcaDeHunt, tiposDoTime, huntGeral, alvos, vezes, ladoDe, media };
})(typeof self !== 'undefined' ? self : globalThis);
