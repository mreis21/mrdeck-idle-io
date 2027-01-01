// O roteiro do simulador: o que perguntar às lutas e em que ordem. Não mexe na tela, então roda igual no site e nos testes.
// pool.pede(op, dados) devolve uma promessa; pool.todos(op, dados) manda para todos os trabalhadores; pool.n é quantos são.
(function (root) {
  'use strict';
  const logit = (p) => { const q = Math.min(0.99, Math.max(0.01, p)); return Math.log(q / (1 - q)); };
  const FAIXAS = [0, 150, 400, 1000, 2500, 6000, 15000, 50000, Infinity];
  const trocar = (meu, i, x) => (i >= meu.length ? [...meu, x] : meu.map((y, j) => (j === i ? x : y))); // um lugar além do fim é uma vaga

  // ---- Lê o que o tracker do jogo mostra de um treinador ----
  const nivelReal = (b) => (b <= 150 ? b : Math.round(150 * (b / 150) ** (1 / 0.45)));
  const hpInteiro = (k) => (k.caiu && k.recebido > 0 ? Math.max(0, Number(k.recebido) - (Number(k.curaRecebida) || 0)) : 0);
  function lerTracker(texto) {
    const t = String(texto ?? ''); const a = t.indexOf('{'); const b = t.lastIndexOf('}'); if (a < 0 || b <= a) return null; let j; try { j = JSON.parse(t.slice(a, b + 1)); } catch { return null; }
    if (!j?.jogador?.nick || !Array.isArray(j.partidas)) return null;
    const lado = (l, golpes) => {
      const r = (Array.isArray(l) ? l : []).slice(0, 5).map((k) => ({ e: Number(k.id), b: Number(k.nivel) || 1, n: nivelReal(Number(k.nivel) || 1), s: k.shiny ? 1 : 0, hp: hpInteiro(k), t: [], sabeZ: true })).filter((k) => k.e > 0);
      for (const g of golpes ?? []) { const m = /^(Z-Move|TM) ([A-Z]+)$/.exec(g?.nome ?? ''); if (m) r.z = [...(r.z ?? []), [m[2], m[1] === 'TM']]; } return r;
    };
    const ps = j.partidas.slice(0, 40).map((p) => ({ v: p.venci === true ? 1 : 0, em: Date.parse(p.em) || 0, eu: lado(p.eu?.pks, p.eu?.golpes), ele: lado(p.ele?.pks, p.ele?.golpes), pks: p.eu?.pks ?? [] })).filter((p) => p.eu.length && p.ele.length);
    if (!ps.length) return { nick: String(j.jogador.nick).slice(0, 30), nivel: Number(j.jogador.nivel) || 0, vazio: true };
    const chave = (l) => l.map((k) => `${k.e}${k.s ? 's' : ''}`).sort().join(); const agora = chave(ps[0].eu); const iguais = ps.filter((p) => chave(p.eu) === agora);
    const time = ps[0].eu.map((k, i) => {
      const vezes = iguais.flatMap((p) => p.eu.map((y, q) => ({ y, bruto: p.pks[q] })).filter(({ y }) => y.e === k.e && y.s === k.s && Math.abs(y.b - k.b) < 25)); const comHp = vezes.find(({ y }) => y.hp > 0);
      const soma = (c) => vezes.reduce((s, x) => s + (Number(x.bruto?.[c]) || 0), 0); const n = Math.max(1, vezes.length);
      return { e: k.e, n: k.n, s: k.s, hp: comHp ? Math.round(comHp.y.hp * (k.b / comHp.y.b)) : 0, conta: { dano: soma('dano') / n, abates: soma('abates') / n, caiu: soma('caiu') / n, partidas: vezes.length } };
    });
    const zs = [...new Map(iguais.flatMap((p) => p.eu.z ?? []).map((z) => [z[0], z])).values()];
    const r = j.rank ?? {}; const t2 = (l) => (Array.isArray(l) ? l : []).filter((x) => x.partidas >= 30).slice(0, 6).map((x) => ({ e: Number(x.id), v: x.winrate, n: x.partidas }));
    return { nick: String(j.jogador.nick).slice(0, 30), nivel: Number(j.jogador.nivel) || 0, time, zs, reais: ps.map((p) => p.ele), venceu: ps.reduce((s, p) => s + p.v, 0), partidas: ps.length, comEste: iguais.length, em: ps[0].em,
      rank: r.partidas ? { pontos: r.pontos, pos: r.posicao, elo: String(r.rotulo ?? ''), v: r.vitorias, n: r.partidas } : null, perde: t2(j.counters), ganha: t2(j.vitimas) };
  }
  // Cada partida com os dois times: espécie, nível, shiny e o HP inteiro de quem caiu, mais os tipos de Z-Move vistos
  function partidasDe(texto) {
    let j; try { j = typeof texto === 'string' ? JSON.parse(texto) : texto; } catch { return []; } if (!Array.isArray(j?.partidas)) return [];
    const lado = (x) => ({ l: (Array.isArray(x?.pks) ? x.pks : []).slice(0, 5).map((k) => [Number(k.id) || 0, nivelReal(Number(k.nivel) || 1), k.shiny ? 1 : 0, Math.round(hpInteiro(k))]).filter((k) => k[0] > 0), z: [...new Set((x?.golpes ?? []).map((g) => /^(?:Z-Move|TM) ([A-Z]+)$/.exec(g?.nome ?? '')?.[1]).filter(Boolean))].length });
    return j.partidas.slice(0, 40).map((p) => ({ em: Date.parse(p.em) || 0, pontos: Number(p.oponente?.pontos) || 0, v: p.venci === true ? 1 : 0, a: lado(p.eu), b: lado(p.ele) })).filter((p) => p.em && p.a.l.length && p.b.l.length);
  }
  // Dá os Z-Moves vistos nas partidas a quem pode ter: um Pokémon daquele tipo, o de nível mais alto primeiro
  function darZ(l, zs, tiposDe) { for (const [tipo, ini] of zs ?? []) { const k = l.filter((x) => !x.z && tiposDe(x.e)?.includes(tipo)).sort((a, b) => b.n - a.n)[0]; if (k) { k.z = tipo; k.ini = ini; } } return l; }

  // ---- A base: quanto o time ganha hoje, quem faz falta e contra quem ele sofre ----
  async function analisar(pool, { meu, reais = [], venceu = 0, partidas = 0, rank = null, de = null }) {
    // o alvo é o que ele ganha de verdade; poucas partidas pesam menos do que a temporada
    const temporada = rank?.n >= 30 ? rank.v / rank.n : 0.5; const alvo = Math.min(0.9, Math.max(0.1, (venceu + temporada * 25) / (partidas + 25)));
    // de: a análise do time de verdade, quando este é só um teste de troca (os adversários continuam os mesmos)
    const k = de?.k ?? await pool.pede('calibrar', { meu, reais, alvo }); if (!de) await pool.todos('banco', { meu, reais, k });
    const N = 480; const partes = 4; const lutar = async (t, n, ini) => (await Promise.all(Array.from({ length: partes }, (_, i) => pool.pede('lutas', { l: [{ t, n: n / partes, ini: ini + (i * n) / partes }] })))).reduce((s, r) => s + r[0], 0) / n;
    const [chance, tipos, contra, ...sem] = await Promise.all([lutar(meu, N, 0), pool.pede('tipos', { t: meu }), pool.pede('contra', { t: meu, n: 320 }), ...(meu.length > 1 ? meu.map((_, i) => lutar(meu.filter((_y, j) => j !== i), 240, 0)) : [])]);
    return { chance, alvo, k, tipos, contra: contra.l, falta: meu.map((_, i) => (sem.length ? Math.max(0, chance - sem[i]) : 0)) };
  }

  // Escolhe quem testar: os mais fortes de cada faixa de preço, sem encher a lista com a mesma espécie
  function escolher(l, quantos, forca, custo) {
    const r = []; const porFaixa = FAIXAS.slice(1).map(() => []); for (const c of [...l].sort((a, b) => forca(b) - forca(a))) { const v = custo(c); porFaixa[FAIXAS.findIndex((x, i) => v < FAIXAS[i + 1])]?.push(c); }
    const usadas = porFaixa.filter((x) => x.length); const cada = Math.ceil(quantos / Math.max(1, usadas.length)); for (const f of usadas) { const conta = {}; let n = 0; for (const c of f) { if (n >= cada) break; const k = c.final ?? c.x.e; if ((conta[k] = (conta[k] ?? 0) + 1) > 3) continue; r.push(c); n++; } } return r;
  }

  // ---- As trocas ----
  // cands: [{ k, x, custo, meu, teto }]: x no formato do motor, custo em gemas (Infinity = fora do RMT). teto: o maior nível que o treinador pode usar.
  async function trocas(pool, base, meu, cands, { teto, quantos = 36, treinar = 21, so = null, vivo = () => true, parcial = () => {}, memoria = new Map() }) {
    const [minhas, forcas] = await Promise.all([pool.pede('triar', { l: meu, teto }), pool.pede('triar', { l: cands.map((c) => c.x), teto })]);
    if (!vivo()) return null; const fraca = Math.min(...minhas.map((m) => m[0] ?? m[1])); const l = cands.map((c, i) => ({ ...c, f: forcas[i][0], alto: forcas[i][1], final: forcas[i][2], evolui: !!forcas[i][3] })).filter((c) => c.alto !== null);
    const custo = (c) => c.custo; const pode = l.filter((c) => c.f !== null && c.f > fraca - 0.12 && c.x.n <= teto + 260);
    const prontos = escolher(pode, quantos, (c) => c.f, custo); const ja = new Set(prontos.map((c) => c.k));
    // quem é de nível baixo ou ainda evolui: vale pelo que será no nível do treinador
    const verdes = escolher(l.filter((c) => !ja.has(c.k) && (c.evolui || c.x.n < teto * 0.92) && c.alto > fraca + 0.05), treinar, (c) => c.alto, custo);
    // os lugares mais prováveis: quem faz menos falta e quem tem a mesma passiva
    // (com menos de cinco, a vaga; com `so`, sempre aquele lugar)
    const ordem = so !== null ? [so] : meu.length < 5 ? [meu.length] : meu.map((_, i) => i).sort((a, b) => base.falta[a] - base.falta[b]); const lugares = (x) => ordem.length === 1 ? ordem : [...new Set([ordem[0], ...meu.map((y, i) => (x.ps && y.ps === x.ps ? i : -1)).filter((i) => i >= 0), ordem[1]].filter((i) => i !== undefined))].slice(0, 3);
    const chance = async (t, n, ini, chave) => { const k = `${chave}|${n}|${ini}`; if (memoria.has(k)) return memoria.get(k); const v = (await pool.pede('lutas', { l: [{ t, n, ini }] }))[0] / n; memoria.set(k, v); return v; };
    const total = prontos.length + verdes.length; let feitos = 0; const conta = () => parcial({ feito: ++feitos / (total * 1.6) });
    const testar = async (c, x) => { // primeiro os lugares prováveis, com poucas lutas; depois todos os lugares, se ele prometer
      let m = null; for (const i of lugares(c.x)) { if (!vivo()) return null; const v = await chance(trocar(meu, i, x), 40, 1000, `${c.k}:${x.n}:${i}`); if (!m || v > m.v) m = { v, i }; } conta(); return { ...c, y: x, ...m };
    };
    const hoje40 = await chance(meu, 40, 1000, 'eu');
    const [r1, r2] = await Promise.all([Promise.all(prontos.map((c) => testar(c, c.x))), Promise.all(verdes.map((c) => testar(c, { ...c.x, e: c.final, n: Math.max(teto, c.x.n), ps: c.psFinal?.(c.final) ?? c.x.ps })))]);
    if (!vivo()) return null;
    const N = 240; const hoje = await chance(meu, N, 5000, 'eu'); let extra = 0;
    const firme = async (c) => { // confirma com outras lutas, que não participaram da escolha
      const tenta = ordem.slice(0, 4); const outros = await Promise.all(meu.map((_, i) => (i === c.i ? c.v : tenta.includes(i) ? chance(trocar(meu, i, c.y), 40, 1000, `${c.k}:${c.y.n}:${i}`) : 0))); const i = outros.reduce((q, v, j) => (v > outros[q] + 0.03 ? j : q), c.i);
      const v = await chance(trocar(meu, i, c.y), N, 5000, `${c.k}:${c.y.n}:${i}`); parcial({ feito: Math.min(0.98, (total + ++extra) / (total * 1.6)) }); return { ...c, i, v, ganho: v - hoje };
    };
    const melhoresPorFaixa = (r, q) => { const por = FAIXAS.slice(1).map(() => []); for (const c of r.filter((c) => c.v > hoje40 - 0.02).sort((a, b) => b.v - a.v)) por[FAIXAS.findIndex((x, i) => c.custo < FAIXAS[i + 1])]?.push(c); const usadas = por.filter((x) => x.length); return usadas.flatMap((x) => x.slice(0, Math.ceil(q / Math.max(1, usadas.length)))); };
    const [p, t] = await Promise.all([Promise.all(melhoresPorFaixa(r1, 15).map(firme)), Promise.all(melhoresPorFaixa(r2, 10).map(firme))]);
    if (!vivo()) return null;
    // em que nível ele passa o de hoje: a chance em quatro níveis, com as mesmas lutas, e a curva entre eles
    const entra = async (c) => {
      const alto = c.y.n; const pts = await Promise.all([1, 0.68, 0.45].map((k) => Math.max(5, Math.round(alto * k))).map(async (n) => [Math.log(n), logit(await chance(trocar(meu, c.i, { ...c.y, n }), 120, 5000, `${c.k}:${n}:${c.i}`))]));
      const mx = pts.reduce((s, q) => s + q[0], 0) / 3; const my = pts.reduce((s, q) => s + q[1], 0) / 3; const inc = Math.max(0.35, pts.reduce((s, q) => s + (q[0] - mx) * (q[1] - my), 0) / pts.reduce((s, q) => s + (q[0] - mx) ** 2, 0)); const h = logit(await chance(meu, 120, 5000, 'eu') + 0.01);
      return { ...c, entra: Math.min(alto, Math.max(c.x.n, Math.ceil(Math.exp(mx + (h - my) / inc) / 10) * 10)) };
    };
    const treino = (await Promise.all(t.filter((c) => c.ganho > 0.02).map(entra))).sort((a, b) => b.ganho - a.ganho); parcial({ feito: 1 });
    return vivo() ? { hoje, prontos: p.filter((c) => c.ganho > 0.012).sort((a, b) => b.ganho - a.ganho), treino } : null;
  }

  // Quanto o time ganharia com cada um dos seus no maior nível que você pode usar
  async function upar(pool, meu, teto) {
    const l = meu.map((x, i) => ({ x, i })).filter(({ x }) => x.n < teto * 0.94); if (!l.length) return [];
    const [h, ...v] = await Promise.all([meu, ...l.map(({ x, i }) => trocar(meu, i, { ...x, n: teto }))].map((t) => pool.pede('lutas', { l: [{ t, n: 240, ini: 5000 }] }))); return l.map(({ i }, j) => ({ i, v: v[j][0] / 240, ganho: (v[j][0] - h[0]) / 240 })).filter((c) => c.ganho > 0.012).sort((a, b) => b.ganho - a.ganho);
  }

  // ---- Com o que você quer gastar: as trocas que rendem mais juntas ----
  async function combinar(pool, meu, l, gemas, { hoje, vivo = () => true, memoria = new Map() }) {
    const chance = async (tr, n, ini) => { const k = `${tr.map((c) => `${c.k}:${c.i}`).sort().join('+')}|${n}|${ini}`; if (memoria.has(k)) return memoria.get(k); const v = (await pool.pede('lutas', { l: [{ t: tr.reduce((t, c) => trocar(t, c.i, c.y), meu), n, ini }] }))[0] / n; memoria.set(k, v); return v; };
    const serve = l.filter((c) => c.custo <= gemas).slice(0, 14); if (!serve.length) return null; let melhor = { tr: [serve[0]], v: serve[0].v };
    for (let volta = 0; volta < 3; volta++) {
      if (!vivo()) return null; const livre = gemas - melhor.tr.reduce((s, c) => s + c.custo, 0); const ocup = new Set(melhor.tr.map((c) => c.i));
      const ops = volta === 0 // na primeira volta, todos os pares que cabem no valor
        ? serve.flatMap((a, x) => serve.slice(x + 1).filter((b) => a.i !== b.i && a.k !== b.k && a.custo + b.custo <= gemas).map((b) => [a, b])).sort((a, b) => b[0].v + b[1].v - a[0].v - a[1].v).slice(0, 14)
        : serve.filter((c) => c.custo <= livre && !ocup.has(c.i) && !melhor.tr.some((y) => y.k === c.k)).slice(0, 8).map((c) => [...melhor.tr, c]);
      if (!ops.length) break; const vs = await Promise.all(ops.map((o) => chance(o, 80, 1000))); const m = vs.reduce((q, v, i) => (v > vs[q] ? i : q), 0); const v = await chance(ops[m], 240, 5000); if (v < melhor.v + 0.015) break; melhor = { tr: ops[m], v };
    }
    const time = melhor.tr.reduce((t, c) => trocar(t, c.i, c.y), meu); return vivo() ? { ...melhor, time, casas: await pool.pede('casas', { t: time }), custo: melhor.tr.reduce((s, c) => s + c.custo, 0), ganho: melhor.v - hoje } : null;
  }

  // ---- Onde pôr cada um: cada trabalhador procura por um caminho, e a melhor é conferida em lutas que não participaram da busca ----
  async function posicionar(pool, t, { vivo = () => true, de = null, passos = 40 } = {}) {
    const natural = await pool.pede('casas', { t }); const achadas = await Promise.all(Array.from({ length: Math.max(2, pool.n) }, (_, i) => pool.pede('posicao', { t, de: i === 0 && de ? de : natural, passos, semente: i + 1 }))); if (!vivo()) return null;
    const ops = [...new Map([natural, ...(de ? [de] : []), ...achadas].map((c) => [c.join(), c])).values()]; const N = 320; const vs = await Promise.all(ops.map((casas) => pool.pede('nasCasas', { t, casas, n: N, ini: 20000 }))); if (!vivo()) return null;
    const m = vs.reduce((q, v, i) => (v > vs[q] ? i : q), 0); return { casas: ops[m], v: vs[m] / N, antes: vs[0] / N, natural };
  }

  // ---- Vale a pena trocar este por outro, para upar ----
  async function hunts(pool, atual, cands, { teto, vivo = () => true, parcial = () => {} }) {
    const n = Math.max(1, Math.min(teto, Math.max(atual.n, teto * 0.7))); const [[minha], [f0], fs] = await Promise.all([pool.pede('hunts', { l: [atual], n }), pool.pede('triarHunt', { l: [atual], teto }), pool.pede('triarHunt', { l: cands.map((c) => c.x), teto })]);
    if (!vivo()) return null; const l = cands.map((c, i) => ({ ...c, f: fs[i][0], alto: fs[i][1], final: fs[i][2], evolui: !!fs[i][3] })).filter((c) => c.alto !== null); const meu = f0[0] ?? f0[1];
    const prontos = escolher(l.filter((c) => c.f !== null && c.f > meu * 0.95 && c.x.n <= teto + 260), 32, (c) => c.f, (c) => c.custo); const ja = new Set(prontos.map((c) => c.k)); const verdes = escolher(l.filter((c) => !ja.has(c.k) && (c.evolui || c.x.n < teto * 0.92) && c.alto > meu * 1.15), 20, (c) => c.alto, (c) => c.custo);
    let feito = 0; const total = prontos.length + verdes.length; const nota = (h) => 0.7 * (h.boas / minha.boas) + 0.3 * (h.geral / minha.geral);
    const um = async (c, y) => { if (!vivo()) return null; const [h] = await pool.pede('hunts', { l: [y], n }); parcial({ feito: ++feito / total }); return { ...c, y, h, vezes: h.boas / minha.boas, geral: h.geral / minha.geral, rend: nota(h) }; };
    const [p, t] = await Promise.all([Promise.all(prontos.map((c) => um(c, c.x))), Promise.all(verdes.map((c) => um(c, { ...c.x, e: c.final, n: Math.max(teto, c.x.n) })))]); if (!vivo()) return null;
    // o nível em que ele passa o de hoje: o rendimento cresce perto do quadrado do nível; confere com a conta de verdade e ajusta uma vez
    const entra = async (c) => { let g = c.y.n / Math.sqrt(Math.max(1.02, c.rend)); for (let v = 0; v < 2; v++) { const [h] = await pool.pede('hunts', { l: [{ ...c.y, n: Math.max(1, Math.round(g)) }], n }); g /= Math.max(0.6, nota(h)) ** 0.7; } return { ...c, entra: Math.min(c.y.n, Math.max(c.x.n, Math.ceil(g / 10) * 10)) }; };
    return { minha, prontos: p.filter((c) => c.rend > 1.06).sort((a, b) => b.rend - a.rend), treino: (await Promise.all(t.filter((c) => c.rend > 1.12).sort((a, b) => b.rend - a.rend).slice(0, 14).map(entra))) };
  }
  root.SimPlano = { lerTracker, partidasDe, darZ, analisar, trocas, upar, combinar, posicionar, hunts, nivelReal };
})(typeof self !== 'undefined' ? self : globalThis);
