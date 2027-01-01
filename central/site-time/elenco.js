// Os times do servidor, do nível mais alto para o mais baixo: junta, para cada teto de nível, os Pokémons que existem de verdade e mede até que
// nível cada time vence. Os adversários são times que apareceram em partidas do Ranqueado, em ordem de nível: a "escada".
// Roda no Node (a primeira edição) e no processo à parte do MRdeck, que refaz tudo uma vez por dia.
(function (root) {
  'use strict';
  const S = root.SimTime; const K = root.SimComps; const { U, M } = S; const MEIO = [20, 20, 20, 20, 20, 20];
  const TETOS = [15000, 12000, 10000, 8000, 6500, 5000, 4000, 3000, 2500, 2000, 1500, 1000, 700, 500];
  const medio = (l) => Math.exp(l.reduce((s, x) => s + Math.log(Math.max(1, x[1])), 0) / l.length);
  const baseDe = (() => { const m = new Map(); const n = new Map([...U.SPECIES.values()].map((e) => [e.n, e.id])); return (e) => { if (!m.has(e)) { const k = /^Mega (.+?)(?: [XYZ])?$/.exec(S.especie(e)?.n ?? '')?.[1]; m.set(e, k ? n.get(k) ?? e : S.especie(e)?.id ?? e); } return m.get(e); }; })();

  // ---- A escada: times de verdade do nível mais baixo ao mais alto ----
  // times: [[ [especie, nivel, shiny, hp?] x5 , tipos de Z-Move vistos? ]]
  function escada(times, { quantos = 60 } = {}) {
    const l = times.filter((t) => t.l.length === 5 && t.l.every(([e]) => S.especie(e))).map((t) => ({ ...t, m: medio(t.l) })).sort((a, b) => a.m - b.m);
    // a ficha de quem caiu sai do HP; a dos outros é sorteada entre as que o HP já mostrou, de um nível parecido
    const fichas = [[], []]; for (const t of l) for (const [e, n, s, hp] of t.l) if (hp > 0) { const f = S.peloHp({ e, n, s }, hp); if (f) fichas[s ? 1 : 0].push([Math.log(n), f.p, f.q]); }
    for (const f of fichas) f.sort((a, b) => a[0] - b[0]); const degraus = new Map();
    const comZ = (m) => (m >= 6000 ? 5 : m >= 3000 ? 3 : 2);
    function ficha([e, n, s, hp], rnd) {
      const k = hp > 0 ? S.peloHp({ e, n, s }, hp) : null; if (k) return { p: k.p, q: k.q, i: k.i }; const f = fichas[s ? 1 : 0]; if (f.length < 20) return s ? { p: 1, q: 1.35, i: MEIO } : { p: rnd() < 0.75 ? 5 : 2, q: 1.28, i: MEIO };
      const alvo = Math.log(n); let a = 0; let b = f.length; while (a < b) { const c = (a + b) >> 1; if (f[c][0] < alvo) a = c + 1; else b = c; } const de = Math.max(0, Math.min(f.length - 30, a - 15)); const x = f[de + Math.floor(rnd() * Math.min(30, f.length))]; return { p: x[1], q: x[2], i: MEIO };
    }
    // os adversários de um nível: os times de verdade mais perto dele, ajustados para ele
    function degrau(nivel) {
      const g = Math.round(nivel); if (degraus.has(g)) return degraus.get(g); const perto = [...l].sort((a, b) => Math.abs(Math.log(a.m / g)) - Math.abs(Math.log(b.m / g))).slice(0, quantos); const r = perto.map((t, i) => {
        const rnd = K.sorteio(i * 977 + g); for (let j = 0; j < 4; j++) rnd(); const f = g / t.m; const nz = comZ(g); const ordem = t.l.map((x, j) => [x[1] * (x[2] ? 1.9 : 1), j]).sort((a, b) => b[0] - a[0]).slice(0, nz).map((x) => x[1]);
        const fs = t.l.map((x, j) => { const y = [x[0], Math.max(1, Math.round(x[1] * f)), x[2], x[3] && Math.abs(f - 1) < 0.02 ? x[3] : 0]; const k = ficha(x[3] ? x : y, rnd); return { e: y[0], n: y[1], s: y[2] ? 1 : 0, ...k, z: ordem.includes(j) ? K.tipoZ(y[0]) : null, f: S.ladoDe(y[0]) }; });
        return { t: t.l.map((x) => x[0]), u: S.unidades(fs, K.casasHabito(t.l.map((x) => x[0]), rnd)) };
      }); degraus.set(g, r); if (degraus.size > 40) degraus.delete(degraus.keys().next().value); return r;
    }
    return { degrau, menor: l[0]?.m ?? 0, maior: l.at(-1)?.m ?? 0, quantos: l.length };
  }
  // Até que nível o time vence: sobe e desce a escada até achar onde a luta fica meio a meio
  const logit = (p) => { const q = Math.min(0.985, Math.max(0.015, p)); return Math.log(q / (1 - q)); };
  const PASSO = 1.18; const grade = Array.from({ length: 30 }, (_, i) => Math.round(200 * PASSO ** i));
  function ate(u, esc, n = 400, { ini = 500, de = 3000 } = {}) {
    const v = {}; let lutas = 0; const em = (i) => { if (v[i] === undefined) { v[i] = K.chance(u, esc.degrau(grade[i]), n, ini); lutas += n; } return v[i]; }; let i = Math.max(0, Math.min(grade.length - 1, Math.round(Math.log(de / 200) / Math.log(PASSO))));
    if (em(i) >= 0.5) { while (i < grade.length - 1 && em(i) >= 0.5) i++; if (em(i) >= 0.5) return { x: grade[i], lutas }; } else { while (i > 0 && em(i) < 0.5) i--; if (em(i) < 0.5) return { x: grade[0], lutas }; i++; }
    // a reta entre os degraus vizinhos, com os quatro mais próximos pesando
    const pts = [i - 2, i - 1, i, i + 1].filter((k) => k >= 0 && k < grade.length).map((k) => [Math.log(grade[k]), logit(em(k))]).filter(([, y]) => Math.abs(y) < 3.5); const a = [Math.log(grade[i - 1]), logit(v[i - 1])]; const b = [Math.log(grade[i]), logit(v[i])]; let x = a[1] === b[1] ? (a[0] + b[0]) / 2 : a[0] + (a[1] / (a[1] - b[1])) * (b[0] - a[0]);
    if (pts.length >= 3) { const mx = pts.reduce((s, p) => s + p[0], 0) / pts.length; const my = pts.reduce((s, p) => s + p[1], 0) / pts.length; const inc = pts.reduce((s, p) => s + (p[0] - mx) * (p[1] - my), 0) / pts.reduce((s, p) => s + (p[0] - mx) ** 2, 0); if (inc < -0.5) x = (x + Math.min(b[0] + 0.1, Math.max(a[0] - 0.1, mx - my / inc))) / 2; }
    return { x: Math.round(Math.exp(x)), lutas };
  }

  // ---- Quem existe no servidor ----
  // col: colunas do ranking (dados.json e todos.json). Fica o que a luta usa: espécie, nível, potência, shiny, qualidade, IVs e Z-Move.
  function elenco(cols) {
    const r = []; const vistos = new Set(); for (const c of cols) for (let i = 0; i < c.e.length; i++) { const e = c.e[i]; const iv = c.i[i]; const q = c.q[i]; if (!iv || !q || !c.n[i] || !S.especie(e) || K.lendario(e)) continue; const k = `${S.especie(e).id}|${iv.join(".")}|${q}`; if (vistos.has(k)) continue; vistos.add(k); r.push({ k, e: S.especie(e).id, n: c.n[i], p: c.p[i] || 1, s: c.s[i] ? 1 : 0, q, i: iv, zt: c.z[i] || 0, d: c.d?.[i] || '', a: c.a?.[i] || 0 }); }
    for (const x of r) { x.b = baseDe(x.e); x.x = { e: x.e, n: x.n, p: x.p, s: x.s, q: x.q, i: x.i, z: x.zt ? S.especie(x.e).t[0] : null, f: x.zt === 1 }; x.f = S.forcaDe(x.x); } return r.filter((x) => x.f !== null);
  }
  const unidades = (t, casas = null) => S.unidades(t.map((y) => y.x), casas ?? S.casasDe(t.map((y) => ({ e: y.e }))));
  // Os que valem testar num teto de nível: os mais fortes, os melhores de cada passiva e o melhor de cada espécie
  function bons(todos, teto, { fortes = 70, porPassiva = 5, especies = 45 } = {}) {
    const l = todos.filter((x) => x.n <= teto + 5).sort((a, b) => b.f - a.f); const r = new Set(l.slice(0, fortes)); const ps = new Map(); const es = new Set();
    for (const x of l) { const p = U.passiveOf(x.e); if (p) { const k = ps.get(p) ?? 0; if (k < porPassiva) { ps.set(p, k + 1); r.add(x); } } if (es.size < especies && !es.has(x.b)) { es.add(x.b); r.add(x); } } return [...r];
  }
  const distintos = (t) => new Set(t.map((x) => x.b)).size === t.length;
  // A busca: cinco fortes de espécies diferentes, trocando um por vez pelo que ganhar mais. Os adversários sobem de nível até a luta apertar.
  function buscar(pool, esc, { de = null, evitar = [], passos = 120, n = 100, semente = 1, nivel, iguais = 2 } = {}) {
    const rnd = K.sorteio(semente); const topo = Math.max(...pool.map((x) => x.f)); const peso = pool.map((x) => Math.exp((x.f - topo) / 0.28) + (U.passiveOf(x.e) ? 0.05 : 0.004)); const tw = peso.reduce((s, v) => s + v, 0); const um = () => { let r = rnd() * tw; for (let i = 0; i < pool.length; i++) if ((r -= peso[i]) <= 0) return pool[i]; return pool[0]; };
    const serve = (t) => distintos(t) && evitar.every((a) => t.filter((x) => a.includes(x.b)).length <= iguais); let t = de && de.length === 5 && serve(de) ? de : null; for (let c = 0; !t && c < 3000; c++) { const k = []; for (let g = 0; k.length < 5 && g < 200; g++) { const x = um(); if (!k.some((y) => y.b === x.b)) k.push(x); } if (k.length === 5 && serve(k)) t = k; } if (!t) return null;
    let g = nivel; let lutas = 0; const mede = (k, m) => { lutas += m; return K.chance(unidades(k), esc.degrau(g), m); }; let v = mede(t, n); const aperta = () => { for (let c = 0; c < 12 && v > 0.72; c++) { g = Math.round(g * 1.15); v = mede(t, n); } for (let c = 0; c < 12 && v < 0.3; c++) { g = Math.round(g / 1.15); v = mede(t, n); } }; aperta();
    for (let p = 0; p < passos; p++) { const i = Math.floor(rnd() * 5); const x = um(); if (t.includes(x)) continue; const k = t.map((y, j) => (j === i ? x : y)); if (!serve(k)) continue; if (mede(k, n / 4) < v - 0.1) continue; const w = mede(k, n); if (w > v) { v = w; t = k; if (v > 0.8) aperta(); } }
    return { t, nivel: g, lutas };
  }
  // A posição que mais ganha, conferida em outras lutas: se não render de verdade, fica a natural
  function posicionar(t, esc, nivel, { passos = 36, n = 100, semente = 1, confere = 400 } = {}) {
    const b = esc.degrau(nivel); const nat = S.casasDe(t.map((y) => ({ e: y.e }))); let lutas = 0; const em = (c, m, ini) => { lutas += m; return K.chance(unidades(t, c), b, m, ini); }; const m = S.posicao(t.map((y) => y.x), b, { passos, n, semente }); lutas += passos * n * 0.6; const a = em(nat, confere, 20000); const z = em(m, confere, 20000); return z > a + 0.015 ? { c: m, lutas, ganho: z - a } : { c: nat, lutas, ganho: 0 };
  }
  // Os times que mais aparecem perto desse nível, montados com o melhor de cada espécie que existe até o teto
  function populares(times, todos, teto, quantos = 4) {
    const perto = times.map((t) => ({ t, m: medio(t.l) })).sort((a, b) => Math.abs(Math.log(a.m / (teto * 0.8))) - Math.abs(Math.log(b.m / (teto * 0.8)))).slice(0, 400).map((x) => [...new Set(x.t.l.map(([e]) => S.especie(e)?.id).filter(Boolean))]).filter((t) => t.length === 5); const uso = new Map(); for (const t of perto) for (const e of t) uso.set(e, (uso.get(e) ?? 0) + 1);
    const melhor = new Map(); for (const x of todos) if (x.n <= teto + 5 && (!melhor.has(x.e) || x.f > melhor.get(x.e).f)) melhor.set(x.e, x); const r = []; const ordem = [...new Map(perto.map((t) => [[...t].sort((a, b) => a - b).join('.'), t])).values()].map((t) => [t, t.reduce((s, e) => s + uso.get(e), 0) + 40 * perto.filter((y) => y.every((e) => t.includes(e))).length]).sort((a, b) => b[1] - a[1]);
    for (const [t] of ordem) { if (r.length >= quantos) break; const k = t.map((e) => melhor.get(e)); if (k.some((x) => !x) || !distintos(k) || r.some((y) => y.filter((x) => t.includes(x.e)).length > 3)) continue; r.push(k); } return r;
  }
  // Um time que o tracker mostrou. A ficha vem do ranking, quando aquele Pokémon do treinador é conhecido; senão, do HP de quem caiu.
  function deVerdade(l, z = 0, nick = '', todos = []) {
    const dele = nick ? todos.filter((x) => x.d && x.d.toLowerCase() === nick.toLowerCase()) : []; const sabidos = l.map(([e, n, s]) => dele.filter((x) => x.e === S.especie(e)?.id && x.s === (s ? 1 : 0) && Math.abs(Math.log(x.n / n)) < 0.25).sort((a, b) => Math.abs(a.n - n) - Math.abs(b.n - n))[0] ?? null);
    const fs = l.map(([e, n, s, hp], i) => { const c = sabidos[i]; if (c) return { ...c.x, n }; const k = hp > 0 ? S.peloHp({ e, n, s }, hp) : null; return { e, n, s: s ? 1 : 0, p: k?.p ?? (s ? 1 : 5), q: k?.q ?? 1.3, i: k?.i ?? MEIO, z: null, f: S.ladoDe(e) }; }); const m = medio(l); const nz = Math.max(z, m >= 6000 ? 5 : m >= 3000 ? 3 : 2) - fs.filter((x) => x.z).length;
    fs.map((x, i) => [x.z ? -1 : x.n * (x.s ? 1.9 : 1), i]).sort((a, b) => b[0] - a[0]).slice(0, Math.max(0, nz)).forEach(([v, i]) => { if (v >= 0) { fs[i].z = K.tipoZ(fs[i].e); fs[i].f = S.ladoDe(fs[i].e); } }); return { u: S.unidades(fs, S.casasDe(fs)), sabidos: sabidos.filter(Boolean) };
  }
  // O que o site mostra de cada um: espécie, nível, potência, shiny, qualidade, IVs, lado do Z-Move, treinador e anúncio
  const linhas = (t) => t.map((x) => [x.e, x.n, x.p, x.s, x.q, x.i, x.zt, x.d, x.a || 0]);
  root.SimElenco = { deVerdade, linhas, TETOS, escada, ate, elenco, bons, buscar, posicionar, populares, unidades, medio, baseDe, distintos };
})(typeof self !== 'undefined' ? self : globalThis);
