// O simulador de time e o "Vale a pena?". As lutas rodam no navegador de quem abre (pasta sim/); o time vem do nick, da página pública do
// tracker que a pessoa cola, ou montado à mão. Nada do que se cola aqui sai do navegador.
'use strict';
const VERSAO_SIM = '440';
const nomeE = (e) => ESP[e]?.[0] ?? D.nomes[e]?.[0] ?? `#${e}`; const tiposE = (e) => (ESP[e] ? ESP[e][1].map((i) => TIPO_N[i]) : D.nomes[e]?.[1] ?? ['NORMAL']);
const passivaE = (e) => PASSIVAS[(ESP[e]?.[2] || 0) - 1] ?? null; const finaisE = (e) => ESP[e]?.[3] ?? [e];
const pctg = (v) => `${Math.round(100 * v)}%`; const maisQue = (v) => (v >= 2 ? `${dec(v, 1)} vezes os` : `${Math.round(100 * Math.abs(v - 1))}% ${v >= 1 ? 'mais' : 'menos'}`); const pontosDe = (v) => `${v > 0 ? '+' : ''}${Math.round(100 * v)}%`;
const deE = (x) => ({ e: x.e, s: x.s, nome: nomeE(x.e), tipos: tiposE(x.e) });
const cambio = () => valorComum({ a: [1, 1] });

// ---- Os trabalhadores: até quatro, criados só quando alguém usa ----
let POOL_SIM = null; let DONO = ''; // de quem são os adversários que estão nos trabalhadores agora
function poolSim() {
  if (POOL_SIM) return POOL_SIM; const n = Math.min(4, Math.max(1, (navigator.hardwareConcurrency || 2) - 1)); const espera = new Map(); let id = 0;
  const ws = Array.from({ length: n }, () => { const w = { w: new Worker(`sim/trabalho.js?v=${VERSAO_SIM}`), fila: 0 }; w.w.onmessage = ({ data }) => { if (data.pronto) return; const p = espera.get(data.id); espera.delete(data.id); w.fila--; if (data.erro) p?.[1](new Error(data.erro)); else p?.[0](data.r); }; w.w.onerror = (e) => { e.preventDefault(); for (const [, no] of espera.values()) no(new Error('O simulador não abriu neste navegador.')); espera.clear(); POOL_SIM = null; }; return w; });
  const manda = (w, op, d) => new Promise((ok, no) => { espera.set(++id, [ok, no]); w.fila++; w.w.postMessage({ id, op, d }); });
  return (POOL_SIM = { n, pede: (op, d) => manda(ws.reduce((a, b) => (b.fila < a.fila ? b : a)), op, d), todos: (op, d) => Promise.all(ws.map((w) => manda(w, op, d))) });
}

// ---- O que a pessoa quer buscar (vale para as duas páginas e fica guardado) ----
const BUSCA0 = { raro: '', ps: '', tipo: '', gemas: 2500, fonte: 'rmt' };
let FB = { ...BUSCA0 }; try { FB = { ...BUSCA0, ...JSON.parse(lerGuardado(localStorage, 'mrdeck-busca') ?? '{}') }; } catch { /* guardado estragado */ }
const VALORES = [300, 1000, 2500, 6000, 15000];
const paraMotor = (r) => { const t = D.nomes[r.e]?.[1] ?? tiposE(r.e); return { e: r.e, n: r.n, p: r.p || 1, s: r.s ? 1 : 0, q: r.q, i: r.i, z: r.z ? t[0] : null, f: r.z === 1, ps: ESP[r.e]?.[2] || 0 }; };
const emGemas = (r) => (r.a ? (r.a[0] ? r.a[1] : r.a[1] / cambio()) : r.v ? (r.v[0] ? r.v[1] : r.v[1] / cambio()) : null);
const chaveK = (r) => `${r.e}|${r.i.join('.')}|${r.q}`;
function candidatos(nick, fora) {
  const l = []; const eu = limpa(nick); const teto = FB.gemas || Infinity;
  for (const r of L) {
    if (!r.i || !r.q || !ESP[r.e] || fora.has(r)) continue; const seu = !!eu && !!r.d && limpa(r.d) === eu; if (!seu && (FB.fonte === 'rmt') !== !!r.a) continue;
    if ((FB.raro === 'p5' || FB.raro === 'p5shiny') && !(r.p >= 5)) continue; if ((FB.raro === 'shiny' || FB.raro === 'p5shiny') && !r.s) continue;
    const custo = seu ? 0 : emGemas(r); if (custo === null ? teto < Infinity : custo > teto) continue; const fim = finaisE(r.e);
    if (FB.ps && !fim.some((e) => (FB.ps === 'sim' ? ESP[e]?.[2] : ESP[e]?.[2] === Number(FB.ps)))) continue; if (FB.tipo && !fim.some((e) => tiposE(e).includes(FB.tipo))) continue;
    l.push({ k: chaveK(r), x: paraMotor(r), custo: custo ?? 1e7, seu, r, psFinal: (e) => ESP[e]?.[2] || 0 });
  }
  return l;
}
function caixaBusca(mudou) {
  const muda1 = (o) => { FB = { ...FB, ...o }; guardar(localStorage, 'mrdeck-busca', JSON.stringify(FB)); mudou(); };
  const grupo1 = (rotulo, k, ops) => h('fieldset.grupo', null, h('legend', null, rotulo), ops.map(([v, t]) => h('button', { type: 'button', 'aria-pressed': String(FB[k] === v), onclick: () => muda1({ [k]: v }) }, t)));
  const campo = h('input', { type: 'text', inputmode: 'text', placeholder: 'outro valor', 'aria-label': 'Quantas gemas você quer gastar', autocomplete: 'off', value: FB.gemas && !VALORES.includes(FB.gemas) ? I(FB.gemas) : '' });
  return h('section.querer', { 'aria-label': 'O que você procura' }, h('h2', null, 'O que você procura?'),
    h('form.gemasq', { onsubmit: (e) => { e.preventDefault(); const v = lerNumero(campo.value); if (v) muda1({ gemas: v }); } }, h('span', null, 'Gastar até'), h('div.atalhos', { role: 'group', 'aria-label': 'Quanto gastar' }, VALORES.map((v) => h('button', { type: 'button', 'aria-pressed': String(FB.gemas === v), onclick: () => muda1({ gemas: v }) }, `${curto(v)} gemas`)), h('button', { type: 'button', 'aria-pressed': String(!FB.gemas), onclick: () => muda1({ gemas: 0 }) }, 'sem limite')), campo, h('button', null, 'Usar')),
    h('div.f3', null, grupo1('Raridade', 'raro', [['', 'Qualquer'], ['p5', 'P5'], ['shiny', 'Shiny'], ['p5shiny', 'P5 shiny']]), grupo1('Onde procurar', 'fonte', [['rmt', 'No RMT'], ['fora', 'Com outros jogadores']]),
      h('label.escolha', null, 'Passiva ', h('select', { onchange: (e) => muda1({ ps: e.target.value }) }, [['', 'qualquer'], ['sim', 'só com passiva'], ...PASSIVAS.map((p, i) => [String(i + 1), p[1]])].map(([v, t]) => h('option', { value: v, ...(FB.ps === v ? { selected: true } : {}) }, t)))),
      h('label.escolha', null, 'Tipo ', h('select', { onchange: (e) => muda1({ tipo: e.target.value }) }, [['', 'todos'], ...Object.entries(TIPOS).map(([t, [n]]) => [t, n])].map(([v, t]) => h('option', { value: v, ...(FB.tipo === v ? { selected: true } : {}) }, t))))));
}

// ---- A ficha de um Pokémon, para montar à mão ou corrigir ----
let NOMES_E = null; const idsPorNome = () => { if (!NOMES_E) { NOMES_E = new Map(); for (const [id, [n]] of Object.entries(ESP)) if (!NOMES_E.has(limpa(n))) NOMES_E.set(limpa(n), Number(id)); } return NOMES_E; };
const listaNomes = () => h('datalist', { id: 'todos-nomes' }, [...idsPorNome().values()].map((id) => h('option', { value: nomeE(id) })));
function camposDe(x) { // devolve os campos e uma função que lê o que foi escrito
  const nome = h('input', { type: 'text', list: 'todos-nomes', autocomplete: 'off', value: x ? nomeE(x.e) : '', placeholder: 'Sunflora' }); const nivel = h('input', { type: 'text', inputmode: 'numeric', autocomplete: 'off', value: x?.n ? I(x.n) : '', placeholder: '3.190' });
  const pot = h('select', null, [1, 2, 3, 4, 5].map((v) => h('option', { value: v, ...((x?.p ?? 5) === v ? { selected: true } : {}) }, `P${v}`))); const shiny = h('input', { type: 'checkbox', ...(x?.s ? { checked: true } : {}) });
  const z = h('select', null, [['', 'não tem'], ...Object.entries(TIPOS).map(([t, [n]]) => [t, n])].map(([v, t]) => h('option', { value: v, ...((x?.z ?? '') === v ? { selected: true } : {}) }, t))); const q = h('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off', value: x?.q ? dec(x.q, 3) : '', placeholder: '1,300' });
  const ivs = IVS.map(([c, n], j) => h('label', null, c, h('input', { type: 'text', inputmode: 'numeric', autocomplete: 'off', 'aria-label': `IV de ${n}`, value: x?.i ? String(x.i[j]) : '', placeholder: '16' }))); let certo = !!x?.certo; let r = x?.r; let f = x?.f; let ini = x?.ini;
  const colar1 = h('textarea', { rows: 2, placeholder: 'Copie a ficha no jogo e cole aqui: ela preenche tudo.', 'aria-label': 'Ficha copiada do jogo', oninput: () => {
    if (colar1.value.length < 20) return; let t; try { t = LER_FICHA.lerFicha(colar1.value); } catch (e) { avisar(e.message); return; } const e = t.especie && ESP[t.especie] ? t.especie : idsPorNome().get(limpa(t.nome)); if (!e) { avisar('Não conheço esse Pokémon ainda.'); return; }
    nome.value = nomeE(e); nivel.value = I(t.nivel); if (t.potencia) pot.value = String(t.potencia); shiny.checked = !!t.shiny; z.value = t.zTipo ?? ''; if (t.qualidade) q.value = dec(t.qualidade, 3); if (t.ivs) { ['hp', 'atk', 'def', 'spAtk', 'spDef', 'speed'].forEach((k, j) => { ivs[j].querySelector('input').value = String(t.ivs[k]); }); certo = true; } r = t.refinos ? ['hp', 'atk', 'def', 'spAtk', 'spDef', 'speed'].map((k) => t.refinos[k] || 0) : null; f = !!t.zFisico; ini = !!t.zInicial; colar1.value = ''; avisar(`Ficha do ${nomeE(e)} lida.`);
  } });
  const el = h('div.campos', null, colar1, h('div.linhac', null, h('label.largo', null, 'Pokémon', nome), h('label', null, 'Nível', nivel), h('label', null, 'Potência', pot), h('label.marca1', null, shiny, 'Shiny')),
    h('details', { ...(x?.certo ? { open: true } : {}) }, h('summary', null, 'Qualidade, IVs e Z-Move'), h('div.linhac', null, h('label', null, 'Qualidade', q), h('label', null, 'Z-Move', z)), h('div.linhac.seis', null, ivs)), listaNomes());
  const ler = () => {
    const e = idsPorNome().get(limpa(nome.value)); if (!e) { avisar(nome.value.trim() ? `Não achei ${nome.value.trim()}. Escolha um nome da lista.` : 'Escolha o Pokémon.'); nome.focus(); return null; } const n = Number(nivel.value.replace(/\D/g, '')); if (!(n >= 1 && n <= 2e5)) { avisar('Escreva o nível dele.'); nivel.focus(); return null; }
    const iv = ivs.map((l) => Number(l.querySelector('input').value)); const temIv = iv.some((v) => v >= 1); const ql = Number(q.value.replace(',', '.')); const mesmo = x && x.e === e && x.certo; const s = shiny.checked ? 1 : 0;
    return { e, n, p: Number(pot.value), s, q: ql >= 0.8 && ql <= 1.8 ? ql : 1.3, i: temIv ? iv.map((v) => (v >= 1 && v <= 32 ? Math.round(v) : 16)) : [16, 16, 16, 16, 16, 16], z: z.value || null, f: z.value ? f ?? undefined : false, ini: z.value ? !!ini : false, r: r ?? null, ps: ESP[e]?.[2] || 0, certo: certo || (mesmo && temIv), sabido: true };
  };
  return { el, ler };
}
function editar(i) {
  const d = $('#dlg'); deOnde = document.activeElement; const x = SM.meu[i]; const c = camposDe(x); const salvar = (e) => { e.preventDefault(); const y = c.ler(); if (!y) return; d.close(); trocarNoTime(i, y); };
  d.replaceChildren(h('form.editar', { onsubmit: salvar }, h('button.fechar', { type: 'button', 'aria-label': 'Fechar', onclick: () => d.close() }, '×'), h('h1', { id: 'tit' }, x ? nomeE(x.e) : 'Colocar no time'), x && !x.certo && x.hp ? h('p', null, 'O tracker não mostra IV nem qualidade. A força dele saiu do HP que apareceu nas partidas; com a ficha do jogo a conta fica exata.') : null, c.el,
    h('p.botoes', null, h('button.cheio', null, x ? 'Salvar' : 'Colocar'), x ? h('button', { type: 'button', onclick: () => { d.close(); trocarNoTime(i, null); } }, 'Tirar do time') : null)));
  d.setAttribute('aria-labelledby', 'tit'); if (!d.open) d.showModal();
}

// ---- O estado do simulador ----
const VAZIO = () => ({ nick: '', nivel: 0, meu: [null, null, null, null, null], t: null, de: '', em: 0, base: null, original: null, erro: '', fase: '', pct: 0, res: null, upar: null, plano: null, aba: 'agora', ordem: 'melhora', quantos: 8, pedir: '', giro: 0, mem: new Map(), pos: null, casas: null });
let SM = VAZIO(); const doTime = () => SM.meu.filter(Boolean); const tetoDe = () => Math.max(1, (SM.nivel || Math.max(0, ...doTime().map((x) => x.n))) + 5);
const enxuto = (x) => { if (!x) return null; const { ref, ...y } = x; return y; };
function guardarTime() { if (!doTime().length) return; let g = {}; try { g = JSON.parse(lerGuardado(localStorage, 'mrdeck-times') ?? '{}'); } catch { /* recomeça */ } const k = limpa(SM.nick) || '-'; g[k] = { em: Date.now(), nick: SM.nick, nivel: SM.nivel, de: SM.de, lido: SM.em, meu: SM.meu.map(enxuto), t: SM.t }; const l = Object.entries(g).sort((a, b) => b[1].em - a[1].em).slice(0, 5); guardar(localStorage, 'mrdeck-times', JSON.stringify(Object.fromEntries(l))); guardar(localStorage, 'mrdeck-time', k); }
const guardado = (nick) => { try { return JSON.parse(lerGuardado(localStorage, 'mrdeck-times') ?? '{}')[limpa(nick) || '-'] ?? null; } catch { return null; } };
const naPagina = () => location.hash.startsWith('#time'); const redesenhaSim = () => { if (naPagina()) { const y = scrollY; desenhar(); scrollTo(0, y); } };
function abrirTime(nick, nivel, meu, { t = null, de, em = Date.now() }) { SM = { ...VAZIO(), aba: SM.aba, ordem: SM.ordem, giro: SM.giro + 1, nick, nivel, meu: [0, 1, 2, 3, 4].map((i) => meu[i] ?? null), t, de, em }; guardarTime(); medir(); }
function trocarNoTime(i, x) { SM.casas = null; SM.meu = SM.meu.map((y, j) => (j === i ? x : y)); if (!SM.de) SM.de = 'mao'; SM.original = null; SM.base = null; SM.mem = new Map(); guardarTime(); medir(); }
// Experimentar uma troca: os adversários continuam os do time de verdade
function experimentar(c, i) { SM.original ??= { meu: SM.meu, base: SM.base }; SM.casas = null; const vaga = SM.meu.findIndex((x) => !x); const j = i >= doTime().length ? vaga : SM.meu.indexOf(doTime()[i]); SM.meu = SM.meu.map((y, k) => (k === j ? { ...c.y, novo: true, ref: c.r } : y)); SM.mem = new Map(); medir(SM.original.base); $('.simu')?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }
function voltarAoMeu() { const o = SM.original; SM.meu = o.meu; SM.base = o.base; SM.original = null; SM.mem = new Map(); SM.res = null; SM.pos = null; redesenhaSim(); buscarTrocas(); }

async function medir(de = null) {
  if (VP.meta === 'pvp') VP.giro++; if (de && DONO !== 'time') de = null;
  const g = ++SM.giro; SM.erro = ''; SM.res = null; SM.plano = null; SM.upar = null; SM.pos = null; const meu = doTime(); if (!meu.length) { SM.base = null; SM.fase = ''; redesenhaSim(); return; } SM.fase = 'Medindo o time em lutas simuladas…'; if (!de) SM.base = null; redesenhaSim();
  try { const b = await SimPlano.analisar(poolSim(), { meu: meu.map(enxuto), reais: SM.t?.reais ?? [], venceu: SM.t?.venceu, partidas: SM.t?.partidas, rank: SM.t?.rank, de }); if (g !== SM.giro) return; if (!de) DONO = 'time'; SM.base = b; SM.fase = ''; redesenhaSim(); buscarTrocas(); } catch (e) { if (g === SM.giro) { SM.fase = ''; SM.erro = e.message; redesenhaSim(); } }
}
async function buscarTrocas() {
  if (!SM.base) return; const g = ++SM.giro; SM.res = null; SM.plano = null; SM.pct = 0; SM.quantos = 8; pintarTrocas(); if (!TODOS && D.todos) { setTimeout(() => { if (g === SM.giro) buscarTrocas(); }, 600); return; } // espera a lista inteira do RMT chegar
  const meu = doTime(); const chaves = new Set(meu.filter((x) => x.i && x.certo).map((x) => `${x.i.join('.')}`)); const eu = limpa(SM.nick); const fora = new Set(L.filter((r) => (r.i && chaves.has(r.i.join('.')) && meu.some((x) => x.e === r.e)) || (eu && r.d && limpa(r.d) === eu && meu.some((x) => x.e === r.e && !!x.s === !!r.s)))); const teto = tetoDe(); const vivo = () => g === SM.giro; const pool = poolSim();
  try {
    if (DONO !== 'time') { await pool.todos('banco', { meu: (SM.original?.meu ?? SM.meu).filter(Boolean).map(enxuto), reais: SM.t?.reais ?? [], k: SM.base.k }); DONO = 'time'; SM.mem = new Map(); if (!vivo()) return; }
    const cs = candidatos(SM.nick, fora); SM.vistos = cs.length; const [res, up] = await Promise.all([SimPlano.trocas(pool, SM.base, meu.map(enxuto), cs, { teto, vivo, memoria: SM.mem, parcial: ({ feito }) => { if (!vivo()) return; SM.pct = Math.max(SM.pct, feito); const b = $('#sm-pct'); if (b) b.style.width = pctg(SM.pct); } }), meu.length === 5 ? SimPlano.upar(pool, meu.map(enxuto), teto) : []]);
    if (!res || !vivo()) return; SM.res = repartir(res, teto); SM.upar = up; pintarTrocas(); await planejar(g); posicionarTudo(g);
  } catch (e) { if (vivo()) { SM.erro = e.message; pintarTrocas(); } }
}
async function planejar(g) { const l = SM.aba === 'agora' ? SM.res.prontos : SM.res.treino; SM.plano = null; if (l.length < 2 || doTime().length < 5) return; const p = await SimPlano.combinar(poolSim(), doTime().map(enxuto), l, FB.gemas || Infinity, { hoje: SM.res.hoje, vivo: () => g === SM.giro, memoria: SM.mem }).catch(() => null); if (p && g === SM.giro) { SM.plano = p.tr.length > 1 ? p : null; pintarTrocas(); } }
// Onde pôr cada um: a melhor posição do time de hoje e, depois, a do time com as trocas
async function posicionarTudo(g) {
  const vivo = () => g === SM.giro; const meu = doTime(); if (meu.length < 2) return;
  try {
    if (!SM.pos) { const p = await SimPlano.posicionar(poolSim(), meu.map(enxuto), { vivo, de: SM.casas?.length === meu.length ? SM.casas : null }); if (!p || !vivo()) return; SM.pos = { ...p, papeis: await poolSim().pede('papeis', { t: meu }) }; const el = $('#sm-pos'); if (el) el.replaceChildren(...[posicaoTela()].flat(9).filter(Boolean)); }
    const pl = SM.plano; if (pl && !pl.certa) { const q = await SimPlano.posicionar(poolSim(), pl.time.map(enxuto), { vivo, de: SM.pos.casas.length === pl.time.length ? SM.pos.casas : null }); if (q && vivo() && SM.plano === pl) { SM.plano = { ...pl, casas: q.casas, certa: true, ganho: Math.max(pl.ganho, pl.ganho + q.v - q.antes) }; pintarTrocas(); } }
  } catch (e) { console.error(e); }
}

// ---- De onde vem o time ----
const enderecoTracker = (nick) => `https://pokeidle.io/tracker/api/jogador?nick=${encodeURIComponent(nick)}`;
// O que o site sabe de um Pokémon do time: a ficha inteira, se ele é P5, shiny ou esteve à venda
function comFicha(x, nick) { const l = porDono.get(limpa(nick)) ?? []; const r = l.filter((y) => y.i && y.q && y.e === x.e && !!y.s === !!x.s && y.n <= x.n * 1.03).sort((a, b) => b.n - a.n)[0]; return r ? { ...paraMotor(r), n: x.n, z: x.z ?? (r.z ? tiposE(r.e)[0] : null), hp: 0, conta: x.conta, certo: true } : x; }
async function doTexto(texto) {
  const t = SimPlano.lerTracker(texto); if (!t) { avisar(/not.?found|nao.?encontrad|erro/i.test(String(texto).slice(0, 200)) ? 'O tracker não achou esse nick.' : 'Esse texto não é a página do tracker. Copie a página inteira e cole de novo.'); return false; }
  if (t.vazio) { avisar(`${t.nick} não tem partidas recentes no Ranqueado. Monte o time à mão.`); SM.nick = t.nick; SM.nivel = t.nivel; SM.pedir = ''; redesenhaSim(); return false; }
  SM.fase = 'Lendo o time…'; SM.pedir = ''; redesenhaSim(); const time = SimPlano.darZ(t.time.map((x) => ({ ...x, e: x.e >= 13000 && ESP[x.e - 13000] ? x.e - 13000 : x.e, z: null })).filter((x) => ESP[x.e]), t.zs, tiposE);
  try { const l = await poolSim().pede('fichas', { l: time.map((x) => comFicha(x, t.nick)) }); const { time: _t, ...resto } = t; history.replaceState(null, '', `#time/${encodeURIComponent(t.nick)}`); abrirTime(t.nick, t.nivel, l.map((x) => ({ ...x, ps: ESP[x.e]?.[2] || 0, f: x.z ? x.f ?? undefined : false })), { t: resto, de: 'tracker', em: t.em }); return true; } catch (e) { SM.fase = ''; SM.erro = e.message; redesenhaSim(); return false; }
}
// O time de quem o MRdeck já leu no tracker abre direto, sem copiar e colar
async function doLido(x) {
  SM.fase = 'Lendo o time…'; SM.pedir = ''; redesenhaSim(); const [pontos, pos, elo, v, n] = x.k ?? []; const trio = (l) => { const r = []; for (let i = 2; i + 2 < l.length; i += 3) r.push({ e: l[i], n: l[i + 1], s: l[i + 2] }); return r; }; const lista = (l) => (l ?? []).map(([e, w, q]) => ({ e, v: w / 1000, n: q }));
  const t = { nick: x.n, nivel: x.l, reais: x.r.map(trio), venceu: x.v, partidas: x.p, comEste: x.c, em: x.em, rank: x.k ? { pontos, pos, elo, v, n } : null, perde: lista(x.x), ganha: lista(x.g) };
  const time = SimPlano.darZ(x.t.map(([e, n1, s, hp]) => ({ e: e >= 13000 && ESP[e - 13000] ? e - 13000 : e, n: n1, s, hp, z: null, sabeZ: true })).filter((y) => ESP[y.e]), x.z.map(([k, i]) => [k, !!i]), tiposE);
  try { const l = await poolSim().pede('fichas', { l: time.map((y) => comFicha(y, x.n)) }); history.replaceState(null, '', `#time/${encodeURIComponent(x.n)}`); abrirTime(x.n, x.l, l.map((y) => ({ ...y, ps: ESP[y.e]?.[2] || 0, f: y.z ? y.f ?? undefined : false })), { t, de: 'tracker', em: x.em }); SM.lido = x.lido; } catch (e) { SM.fase = ''; SM.erro = e.message; redesenhaSim(); }
}
async function pedirNick(q) {
  const nick = String(q ?? '').trim().replace(/^@/, ''); const link = /\/tracker\/j\/([^/?#\s]+)/i.exec(nick); const n = link ? decodeURIComponent(link[1]) : nick; if (!n || n.length > 30) { avisar('Escreva o nick do treinador.'); return; }
  const g = guardado(n); const giro = SM.giro; const lido = (await abrirTimes()).get(limpa(n)); if (giro !== SM.giro) return; if (lido && lido.lido > (g?.de === 'tracker' ? g.lido ?? 0 : 0)) { doLido(lido); return; } if (g?.de === 'tracker') { SM = { ...VAZIO(), giro: SM.giro + 1, aba: SM.aba, ordem: SM.ordem, nick: g.nick, nivel: g.nivel, meu: g.meu, t: g.t, de: g.de, em: g.lido }; history.replaceState(null, '', `#time/${encodeURIComponent(g.nick)}`); medir(); return; }
  const certo = acharExato(n); const l = (certo ? porDono.get(limpa(certo)) : []).filter((r) => r.i && r.q && ESP[r.e]); const nome = certo ?? n;
  if (l.length >= 5) { const forte = (r) => r.n ** 0.65 * (r.s ? 3 : 1) ** 0.9 * POT[(r.p || 1) - 1] ** 0.9; const cinco = [...l].sort((a, b) => forte(b) - forte(a)).slice(0, 5); abrirTime(nome, Math.max(...l.map((r) => r.n)), cinco.map((r) => ({ ...paraMotor(r), certo: true })), { de: 'site' }); SM.pedir = nome; } else { SM = { ...VAZIO(), giro: SM.giro + 1, aba: SM.aba, ordem: SM.ordem, nick: nome, pedir: nome }; }
  history.replaceState(null, '', `#time/${encodeURIComponent(SM.nick)}`); redesenhaSim();
}
const acharExato = (n) => porDono.get(limpa(n))?.[0].d ?? null;
function trazer(nick) {
  const campo = h('textarea', { rows: 2, placeholder: 'Ou cole aqui dentro', 'aria-label': 'Texto copiado do tracker', oninput: async () => { if (campo.value.length > 60 && await doTexto(campo.value)) campo.value = ''; } });
  const colar1 = async () => { let t = ''; try { t = await navigator.clipboard.readText(); } catch { campo.focus(); avisar('O navegador não deixou ler a cópia. Cole no campo ao lado.'); return; } doTexto(t); };
  const passos = [h('ol', null, h('li', null, h('a.cheio', { href: enderecoTracker(nick), target: '_blank', rel: 'noopener' }, `Abrir ${nick} no tracker`)), h('li', null, h('b', null, 'Copie a página toda'), h('span', null, 'É um texto comprido, está certo assim. No computador, Ctrl+A e Ctrl+C. No celular, segure no texto, Selecionar tudo, Copiar.')), h('li', null, h('button.cheio', { type: 'button', onclick: colar1 }, 'Colar o time'), campo)),
    h('p.fraco', null, 'O jogo não deixa outro site ler o tracker sozinho, por isso o copiar e colar. O texto é lido no seu navegador e não vai para lugar nenhum. Depois da primeira vez, o time fica guardado aqui.')];
  if (SM.de === 'site') return h('details.trazer', null, h('summary', null, `Este não é o time de PvP de ${nick}? Traga o time certo`), h('p', null, 'Montei com os cinco mais fortes que o site conhece dele. O time que ele usa no Ranqueado, com as partidas, vem do tracker do jogo:'), passos);
  return h('section.trazer', null, h('h2', null, `Trazer o time de ${nick}`), h('p', null, 'O time que ele usa no Ranqueado está no tracker do jogo, que é público. São três toques:'), passos);
}

// ---- A tela do simulador ----
const chipPs = (e) => { const p = passivaE(e); return p ? h('span.ps', { title: p[3], style: `--cor:${TIPOS[p[2]][1]}` }, p[1]) : null; };
const marcas = (x) => [h('span.pp', { class: `p${x.p}` }, `P${x.p}`), x.s ? h('span.sh', null, 'Shiny') : null, x.z ? h('span.sz', null, 'Z-Move') : null];
function cabeca() {
  const campo = h('input', { type: 'search', placeholder: 'Nick do treinador', 'aria-label': 'Nick do treinador', autocomplete: 'off', value: SM.nick, id: 'nick-time' }); const time = doTime(); const b = SM.base; const maior = Math.max(0.01, ...(b?.falta ?? [0])); const alvo = matchMedia('(max-width: 640px)').matches ? 58 : 104;
  const lugar = (x, i) => { if (!x) return h('button.lugar.livre', { type: 'button', onclick: () => editar(i), 'aria-label': `Lugar ${i + 1}, livre: colocar um Pokémon` }, h('span.mais1', { 'aria-hidden': 'true' }, '+'), h('b', null, 'Colocar')); const j = time.indexOf(x);
    return h('button.lugar', { type: 'button', class: x.novo ? 'novo' : '', onclick: () => editar(i), 'aria-label': `${nomeE(x.e)}, nível ${I(x.n)}: ver ou corrigir` }, h('span.sobre', null, boneco(deE(x), alvo)), h('b', null, nomeE(x.e)), h('small', null, `Nv ${I(x.n)}`), h('span.mk', null, marcas(x)), chipPs(x.e) ?? h('span.ps.sem', null, 'sem passiva'), b && time.length > 1 ? h('span.falta', { title: `Sem ele, as vitórias caem ${Math.round(100 * b.falta[j])}%` }, h('i', { style: `width:${Math.max(4, (100 * b.falta[j]) / maior)}%` })) : null); };
  return h('section.arena.simu', { style: `--cor:${TIPOS[time[0] ? tiposE(time[0].e)[0] : 'WATER'][1]}` }, h('div.piso', { 'aria-hidden': 'true' }), h('div.dentro', null,
    h('div.fala', null, h('h1', null, 'Simulador de time'), h('p', null, 'Escreva o nick. O site mostra os pontos fortes e fracos do time, a melhor posição no tabuleiro e as trocas que mais ajudam.'), h('form.busca', { onsubmit: (e) => { e.preventDefault(); pedirNick(campo.value); } }, campo, h('button.cheio', null, 'Buscar time')),
      time.length || SM.nick ? h('p.lido', null, SM.original ? [h('b', null, 'Testando uma troca. '), h('button.link', { type: 'button', onclick: voltarAoMeu }, 'Voltar ao time de antes')] : SM.de === 'tracker' ? [`Time de ${SM.nick}, da partida ${quando(SM.em)}. `, h('button.link', { type: 'button', onclick: () => { SM.pedir = SM.nick; redesenhaSim(); $('.trazer')?.scrollIntoView(); } }, 'Atualizar')] : SM.de === 'mao' ? 'Time montado à mão. ' : null, SM.original ? null : [' ', h('button.link', { type: 'button', onclick: () => { SM = { ...VAZIO(), giro: SM.giro + 1 }; guardar(localStorage, 'mrdeck-time', null); history.replaceState(null, '', '#time'); desenhar(); } }, 'Limpar e começar outro')]) : h('p.lido', null, 'Ou monte à mão: toque nos lugares do campo.')),
    h('div.banca', null, SM.meu.map(lugar))));
}
const chanceGrande = (v, rotulo, sub) => h('div', null, h('b', null, v), h('span', null, rotulo), sub ? h('small', null, sub) : null);
function numeros() {
  const b = SM.base; if (!b) return null; const t = SM.t; const r = t?.rank;
  return h('section.numeros', { 'aria-label': 'Números do time' }, chanceGrande(pctg(b.chance), 'de vitórias na simulação', SM.original ? `eram ${pctg(SM.original.base.chance)} antes da troca` : t?.reais.length >= 8 ? `contra os ${t.reais.length} times que ele acabou de enfrentar` : 'contra times do Ranqueado desse nível'), t?.partidas ? chanceGrande(`${t.venceu} de ${t.partidas}`, 'últimas partidas ganhas') : null,
    r ? chanceGrande(`${I(r.pos)}º`, `no Ranqueado da semana`, `${r.elo}, ${I(r.pontos)} pontos, ${pctg(r.v / r.n)} de vitórias`) : null, h('label.nivelt', null, 'Nível do treinador', h('input', { type: 'text', inputmode: 'numeric', value: SM.nivel ? I(SM.nivel) : '', placeholder: 'ex.: 3.200', onchange: (e) => { SM.nivel = Number(e.target.value.replace(/\D/g, '')) || 0; guardarTime(); buscarTrocas(); } }), h('small', null, 'um Pokémon só entra até 5 níveis acima dele')));
}
const carinhas = (l) => h('span.caras', null, l.map(([e, v]) => h('span', { title: `${nomeE(e)}: ${pctg(v)} de vitórias` }, boneco(deE({ e }), 38), h('small', null, nomeE(e)))));
function fortesEFracos() {
  const b = SM.base; if (!b) return null; const time = doTime(); const nome = (i) => nomeE(time[i].e); const nomes = (l) => juntar([...new Set(l.map(nome))]); const tn = (t) => tipoChip(t); const bons = []; const ruins = []; const item = (l, ...x) => l.push(h('li', null, x));
  const o = time.map((_, i) => i).sort((a, c) => b.falta[c] - b.falta[a]); const ps = time.map((x) => ESP[x.e]?.[2] || 0); const com = ps.filter(Boolean); const rep = [...new Set(com.filter((p, i) => com.indexOf(p) !== i))].map((p) => PASSIVAS[p - 1]);
  if (time.length > 1) { item(bons, h('b', null, nome(o[0])), ' é o mais importante do time.'); item(ruins, h('b', null, nome(o.at(-1))), ' é quem menos ajuda. Comece a troca por ele.'); }
  if (com.length === time.length && !rep.length && time.length > 1) item(bons, 'Todos têm passiva, e nenhuma se repete.'); else if (com.length < time.length) item(ruins, com.length ? `Só ${com.length} de ${time.length} ${com.length > 1 ? 'têm' : 'tem'} passiva. Falta em ${nomes(time.map((_, i) => i).filter((i) => !ps[i]))}.` : 'Ninguém tem passiva.');
  for (const p of rep) item(ruins, h('b', null, p[1]), ` está repetida${p[0] === 'rain_dance' ? ': a segunda não soma.' : ': no mesmo alvo ela não soma, só renova.'}`);
  const seguro = b.tipos.filter((t) => t.resiste.length >= 3 && t.fracos.length <= 1).sort((x, y) => y.resiste.length - x.resiste.length).slice(0, 4); if (seguro.length) item(bons, 'Aguenta bem golpes de ', seguro.map((t) => tn(t.t)), '.');
  const perigo = b.tipos.filter((t) => t.fracos.length >= 2 && t.fracos.length > t.resiste.length).sort((x, y) => y.fracos.length - y.resiste.length - x.fracos.length + x.resiste.length).slice(0, 3); for (const t of perigo) item(ruins, tn(t.t), ` machuca ${t.fracos.length === time.length ? 'o time todo' : `${t.fracos.length} dos ${time.length}`}: ${nomes(t.fracos)}.`);
  const muito = b.tipos.filter((t) => t.bate.length >= 3).sort((x, y) => y.bate.length - x.bate.length).slice(0, 4); if (muito.length) item(bons, 'Bate forte em ', muito.map((t) => tn(t.t)), '.'); const nada = b.tipos.filter((t) => !t.bate.length).slice(0, 4); if (nada.length && time.length === 5) item(ruins, 'Ninguém bate forte em ', nada.map((t) => tn(t.t)), '.');
  const baixo = time.map((x, i) => [x.n, i]).filter(([n]) => n < tetoDe() * 0.62).map(([, i]) => i); if (baixo.length && time.length > 1) item(ruins, `${nomes(baixo)} ${baixo.length > 1 ? 'estão' : 'está'} bem abaixo do nível do treinador.`);
  const vs = b.contra.filter((x) => (SM.t ? x.times >= 2 : x.n >= 12)); const mal = vs.filter((x) => x.v < b.chance - 0.1).sort((x, y) => x.v - y.v).slice(0, 5).map((x) => [x.e, x.v]); const bem = vs.filter((x) => x.v > b.chance + 0.1).sort((x, y) => y.v - x.v).slice(0, 5).map((x) => [x.e, x.v]);
  const hist = (l, frase) => (l?.length ? h('p.hist', null, h('span', null, frase), carinhas(l.slice(0, 5).map((x) => [x.e, x.v]))) : null);
  return h('section.fef', null, h('div.bom', null, h('h2', null, 'Pontos fortes'), h('ul', null, bons), hist(bem.map(([e, v]) => ({ e, v })), 'Na simulação, ganha mais de times com'), hist(SM.t?.ganha, `No histórico de ${SM.nick}, ganha mais de`)), h('div.mau', null, h('h2', null, 'Pontos fracos'), h('ul', null, ruins), hist(mal.map(([e, v]) => ({ e, v })), 'Na simulação, sofre contra times com'), hist(SM.t?.perde, `No histórico de ${SM.nick}, perde mais para`)));
}

// ---- As linhas de troca: quem sai de um lado, quem entra do outro ----
const precoTroca = (c) => (c.seu ? h('b.otimo', null, 'Já é seu') : c.r.a ? din(c.r.a[0], c.r.a[1]) : c.r.v ? [h('small', null, 'fora do RMT, vale perto de '), din(c.r.v[0], redondo(c.r.v[1]))] : h('small', null, 'fora do RMT'));
const sobrePreco = (c) => { const n = c.r.a ? negocio(c.r) : null; return n === null ? null : n < 0.85 ? h('small.otimo', null, `${Math.round((1 - n) * 100)}% abaixo do preço normal`) : n > 1.2 ? h('small.baixo', null, `${Math.round((n - 1) * 100)}% acima do preço normal`) : h('small', null, 'preço normal'); };
const CUSTO_BOM = (c, g) => g / (Math.max(0, c.custo) + 250) ** 0.45;
// Quem está acima do que o treinador pode usar ainda não entra: vai para a outra aba, junto com os de treinar
function repartir(r, teto) { const depois = r.prontos.filter((c) => c.x.n > teto).map((c) => ({ ...c, espera: true, entra: c.x.n })); return { ...r, prontos: r.prontos.filter((c) => c.x.n <= teto), treino: [...r.treino, ...depois] }; }
const faltam = (c) => (c.espera ? c.x.n - tetoDe1() : c.entra - c.x.n);
function linhaTroca(c, { sai, treino, selo, ganho, botao }) {
  const x = c.r; const entra = { e: c.y.e, s: c.y.s }; const virou = c.final !== c.x.e; const cor = TIPOS[tiposE(c.y.e)[0]][1];
  return h('li.troca', { style: `--cor:${cor}` }, h('div.duelo', null, h('div.quemsai', null, sai ? [boneco(deE(sai), 52), h('small', null, 'sai ', nomeE(sai.e))] : h('small', null, 'entra na vaga')), h('span.seta', { 'aria-hidden': 'true' }), h('button.quementra', { type: 'button', onclick: () => abrir(x), 'aria-label': `Ver a ficha de ${x.nome}` }, boneco(deE(entra), 84))),
    h('div.dados', null, selo ? h('span.fita', null, selo) : null, h('h3', null, virou ? `${nomeE(c.x.e)} que vira ${nomeE(c.y.e)}` : nomeE(c.y.e)), h('p.mk', null, marcas(c.x), tiposE(c.y.e).map(tipoChip), chipPs(c.y.e)), h('p', null, `Nível ${I(c.x.n)}, de `, x.d ? h('a', { href: `#treinador/${encodeURIComponent(x.d)}` }, x.d) : 'dono não mostrado'), h('p.pr', null, precoTroca(c), ' ', c.seu ? null : sobrePreco(c)),
      c.espera ? h('p.entrada', null, h('b', null, `Só entra com o seu treinador no nível ${I(c.x.n - 5)}`), `, faltam ${I(faltam(c))}.`) : treino ? h('p.entrada', null, h('b', null, `Passa o atual no nível ${I(c.entra)}`), c.entra > c.x.n ? `, faltam ${I(c.entra - c.x.n)}. ` : '. ', virou ? 'Precisa evoluir. ' : '') : null, c.h ? h('p.entrada', null, `Rende mais contra ${juntar(c.h.onde.slice(0, 3).map(nomeE))}.`) : null), h('div.ganho', null, ganho), botao ? h('div.acao', null, botao) : null);
}
const tetoDe1 = () => (location.hash.startsWith('#vale') ? VP.nivel + 5 : tetoDe());
const placarGanho = (hoje, v, extra) => [h('b', null, pontosDe(v - hoje)), h('span', null, 'de vitórias'), h('span.antes', null, `${pctg(hoje)} `, h('i', { style: `--a:${100 * hoje}%;--b:${100 * v}%` }), ` ${pctg(v)}`), extra ? h('small', null, extra) : null];
function selosDe(l, g) { const m = new Map(); if (l.length < 2) return m; const top = [...l].sort((a, b) => g(b) - g(a))[0]; m.set(top, 'Maior ganho'); const custo = [...l].filter((c) => c !== top).sort((a, b) => CUSTO_BOM(b, g(b)) - CUSTO_BOM(a, g(a)))[0]; if (custo) m.set(custo, 'Melhor custo-benefício'); return m; }
const ordenarTrocas = (l, g, ordem) => [...l].sort((a, b) => (ordem === 'barato' ? a.custo - b.custo || g(b) - g(a) : ordem === 'preco' ? CUSTO_BOM(b, g(b)) - CUSTO_BOM(a, g(a)) : ordem === 'logo' ? faltam(a) - faltam(b) : g(b) - g(a)));
function posicaoTela() {
  const p = SM.pos; const time = doTime(); if (time.length < 2) return null; if (!p) return h('div.contando', { role: 'status' }, h('p', null, 'Procurando a melhor posição do time…'), h('span.barra.vai', null, h('i'))); if (p.casas.length !== time.length) return null;
  const melhora = Math.round(100 * (p.v - p.antes)); const o = time.map((_, i) => i).sort((a, b) => p.casas[a] - p.casas[b]);
  return h('section.posicoes', null, mesa(time, p.casas, { tam: matchMedia('(max-width: 640px)').matches ? 31 : 46 }), h('div', null, h('h2', null, 'Melhor posição para esse time'), h('p', null, melhora >= 2 ? ['Só de arrumar a posição, as vitórias vão de ', h('b', null, pctg(p.antes)), ' para ', h('b.otimo', null, pctg(p.v)), '.'] : 'A formação de costume já é boa para esse time. Esta foi a que mais ganhou nas lutas.'), h('ul', null, o.map((i) => h('li', null, h('b', null, nomeE(time[i].e)), `: ${ondeFica(p.casas[i])}, ${fazAli(p.papeis[i], p.casas[i])}.`)))));
}
function planoTela() {
  const p = SM.plano; if (!p) return null; const time = p.time; const novos = p.tr.map((c) => c.i); const hoje = SM.base.chance; const treino = SM.aba === 'treino';
  return h('section.plano', null, h('div', null, h('h2', null, FB.gemas ? `Com ${moeda(true, FB.gemas)}, o melhor é ${p.tr.length === 2 ? 'fazer duas trocas' : `fazer ${p.tr.length} trocas`}` : `As ${p.tr.length} trocas que rendem mais juntas`), h('ul', null, p.tr.map((c) => h('li', null, h('b', null, nomeE(c.y.e)), ` no lugar de ${nomeE(doTime()[c.i].e)}`, c.espera ? `, com o treinador no nível ${I(c.x.n - 5)}` : treino ? `, a partir do nível ${I(c.entra)}` : '', c.seu ? ', já é seu' : c.r.a ? [', ', din(c.r.a[0], c.r.a[1])] : ', fora do RMT'))), h('p', null, `Sai por volta de ${moeda(true, Math.round(p.custo))} e leva as vitórias de `, h('b', null, pctg(hoje)), ' para ', h('b.otimo', null, pctg(Math.min(0.99, hoje + p.ganho))), treino && p.tr.some((c) => !c.espera) ? `, com os de treinar no nível ${I(tetoDe())}.` : '.'), h('p.fraco', null, p.certa ? 'No tabuleiro, a melhor posição que as lutas acharam para esse time. Quem entrou está com a borda verde.' : 'Procurando a melhor posição desse time…')), mesa(time, p.casas, { tam: matchMedia('(max-width: 640px)').matches ? 31 : 38, novos }));
}
function trocasTela() {
  const r = SM.res; if (SM.erro) return h('p.nota1', null, `${SM.erro} `, h('button.link', { type: 'button', onclick: () => medir() }, 'Tentar de novo')); const treino = SM.aba === 'treino'; const aba = (k, t, n) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(SM.aba === k), onclick: () => { SM.aba = k; SM.quantos = 8; if (k !== 'treino' && SM.ordem === 'logo') SM.ordem = 'melhora'; pintarTrocas(); if (SM.res) { const g = SM.giro; planejar(g).then(() => posicionarTudo(g)); } } }, t, n !== null ? h('small', null, String(n)) : null);
  const cab = h('div.abas2', null, h('div', { role: 'tablist', 'aria-label': 'Quando dá para usar' }, aba('agora', 'Para usar agora', r ? r.prontos.length : null), aba('treino', 'Para treinar', r ? r.treino.length : null)), h('label.ordem', null, 'Ordenar por ', h('select', { onchange: (e) => { SM.ordem = e.target.value; pintarTrocas(); } }, [['melhora', 'maior ganho'], ['preco', 'custo-benefício'], ['barato', 'menor preço'], ...(treino ? [['logo', 'fica pronto antes']] : [])].map(([v, t]) => h('option', { value: v, ...(SM.ordem === v ? { selected: true } : {}) }, t)))));
  if (!r) return [cab, h('div.contando', { role: 'status' }, h('p', null, !TODOS && D.todos ? 'Esperando a lista do RMT chegar…' : 'Testando as trocas em lutas…'), h('span.barra', null, h('i', { id: 'sm-pct', style: `width:${pctg(Math.max(0.02, SM.pct))}` })))];
  const time = doTime(); const hoje = SM.base.chance; const todas = treino ? r.treino : r.prontos; const selos = selosDe(todas, (c) => c.ganho); const l = ordenarTrocas(todas, (c) => c.ganho, SM.ordem);
  const linhas = l.slice(0, SM.quantos).map((c) => linhaTroca(c, { sai: time[c.i], treino, selo: selos.get(c), ganho: placarGanho(hoje, Math.min(0.99, hoje + c.ganho), treino && !c.espera ? `no nível ${I(c.y.n)}` : null), botao: h('button', { type: 'button', onclick: () => experimentar(c, c.i) }, 'Testar no time') }));
  const up = treino && SM.upar?.length ? h('section.upar', null, h('h3', null, 'Sem gastar: upar quem já está no time'), h('ul', null, SM.upar.map((u) => h('li', null, boneco(deE(time[u.i]), 40), h('span', null, h('b', null, nomeE(time[u.i].e)), ` do nível ${I(time[u.i].n)} ao ${I(tetoDe())}`), h('span.antes', null, `${pctg(hoje)} `, h('i', { style: `--a:${100 * hoje}%;--b:${100 * (hoje + u.ganho)}%` }), ` ${pctg(hoje + u.ganho)}`))))) : null;
  return [cab, treino ? h('p.fraco', null, `Os de nível baixo ou que ainda evoluem, e os que estão acima do nível do seu treinador. O site projeta a forma final e acha o nível em que cada um deixa o time mais forte que o de hoje. Nos de treinar, o ganho é no nível ${I(tetoDe())}, o máximo que o seu treinador usa agora.`) : null, planoTela(), up,
    l.length ? h('ol.trocas', null, linhas) : h('div.vazio', null, h('p', null, FB.fonte === 'rmt' ? `Entre ${I(SM.vistos ?? 0)} no RMT com esses filtros, nenhum melhora o time ${treino ? 'nem treinado' : 'do jeito que está'}.` : 'Nenhum de outros jogadores com esses filtros melhora o time.'), !treino && r.treino.length ? h('button', { type: 'button', onclick: () => { SM.aba = 'treino'; pintarTrocas(); planejar(SM.giro); } }, `Ver ${plural(r.treino.length, 'opção para treinar', 'opções para treinar')}`) : FB.gemas ? h('p.fraco', null, 'Tente um valor maior em gemas ou tire algum filtro.') : null),
    l.length > SM.quantos ? h('div.centro', null, h('button', { type: 'button', onclick: () => { SM.quantos += 8; pintarTrocas(); } }, 'Ver mais')) : null, h('p.fraco.rodape1', null, 'São lutas simuladas com as regras do jogo, contra times de verdade. A posição de cada um e os IVs dos adversários não são públicos, então use como guia: um ganho de 3% ou 4% pode ser sorte. Conforme você sobe, os adversários também ficam mais fortes.')];
}
function pintarTrocas() { const el = $('#sm-trocas'); if (el) el.replaceChildren(...[trocasTela()].flat(9).filter(Boolean)); }
let abriuGuardado = false;
function time(arg) {
  if (arg && limpa(arg) !== limpa(SM.nick)) { setTimeout(() => pedirNick(arg), 0); } else if (!arg && !abriuGuardado && !doTime().length && !SM.nick) { const k = lerGuardado(localStorage, 'mrdeck-time'); const g = k && guardado(k === '-' ? '' : k); if (g?.meu?.some(Boolean)) setTimeout(() => { SM = { ...VAZIO(), giro: SM.giro + 1, nick: g.nick, nivel: g.nivel, meu: g.meu, t: g.t, de: g.de, em: g.lido }; medir(); }, 0); } abriuGuardado = true; if (SM.parado && SM.base) { SM.parado = false; if (VP.meta === 'pvp') VP.giro++; setTimeout(buscarTrocas, 0); }
  return [cabeca(), h('div.simula', null, SM.pedir ? trazer(SM.pedir) : null, SM.fase ? h('div.contando', { role: 'status' }, h('p', null, SM.fase), h('span.barra.vai', null, h('i'))) : null, SM.erro && !SM.base ? h('p.nota1', null, SM.erro) : null, numeros(), SM.base ? h('div', { id: 'sm-pos' }, posicaoTela()) : null, fortesEFracos(), SM.base ? [caixaBusca(() => { redesenhaSim(); buscarTrocas(); }), h('section.melhores', { 'aria-label': 'Trocas' }, h('h2', null, 'Melhores trocas para o time'), h('div', { id: 'sm-trocas' }, trocasTela()))] : !SM.pedir && !SM.fase ? comoUsar() : null)];
}
const comoUsar = () => h('section.passos', null, h('div', null, h('h2', null, 'Pelo nick'), h('p', null, 'Mostra o time do Ranqueado, as últimas partidas, contra quem ele sofre e as melhores trocas. O time de quem está no topo do Ranqueado abre direto; os outros vêm do tracker do jogo, copiando e colando uma vez.')), h('div', null, h('h2', null, 'À mão'), h('p', null, 'Toque em um lugar do campo e escolha o Pokémon, o nível e a potência. Se colar a ficha do jogo, a conta fica exata.')), h('div', null, h('h2', null, 'Um só'), h('p', null, 'Quer saber se compensa trocar um Pokémon, para o PvP ou para upar? Veja em ', h('a', { href: '#vale' }, 'Vale a pena?'))));

// ---- Vale a pena trocar este? ----
let VP = { x: null, nivel: 0, meta: 'upar', res: null, pct: 0, giro: 0, aba: 'agora', ordem: 'melhora', quantos: 8, erro: '' };
try { const g = JSON.parse(lerGuardado(localStorage, 'mrdeck-vale') ?? 'null'); if (g?.x) VP = { ...VP, ...g }; } catch { /* guardado estragado */ }
async function verVale() {
  if (!VP.x) return; const g = ++VP.giro; VP.res = null; VP.pct = 0; VP.erro = ''; VP.quantos = 8; pintarVale(); if (!TODOS && D.todos) { setTimeout(() => { if (g === VP.giro) verVale(); }, 600); return; } const vivo = () => g === VP.giro; const pool = poolSim(); const teto = Math.max(1, VP.nivel + 5); const x = enxuto(VP.x); const parcial = ({ feito }) => { if (!vivo()) return; VP.pct = Math.max(VP.pct, feito); const b = $('#vp-pct'); if (b) b.style.width = pctg(VP.pct); };
  try {
    const cs = candidatos('', new Set()); VP.vistos = cs.length; let r;
    if (VP.meta === 'upar') r = await SimPlano.hunts(pool, x, cs, { teto, vivo, parcial });
    else { // no PvP ele é testado no meio de quatro companheiros comuns do Ranqueado, do mesmo nível
      const meu = [x, ...[6, 9, 248, 460].filter((e) => e !== x.e).slice(0, 4).map((e) => ({ e, n: x.n, p: 5, s: 0, q: 1.3, i: [16, 16, 16, 16, 16, 16], z: null, f: false, ps: 0 }))]; SM.giro++; SM.parado = !SM.res; DONO = 'vale'; const b = await SimPlano.analisar(pool, { meu }); if (!vivo()) return; r = await SimPlano.trocas(pool, b, meu, cs, { teto, so: 0, vivo, parcial });
    }
    if (!r || !vivo()) return; VP.res = repartir(r, teto); pintarVale();
  } catch (e) { if (vivo()) { VP.erro = e.message; pintarVale(); } }
}
function valeTela() {
  if (!VP.x) return null; if (VP.erro) return h('p.nota1', null, VP.erro); const r = VP.res; const upar = VP.meta === 'upar'; const treino = VP.aba === 'treino';
  if (!r) return h('div.contando', { role: 'status' }, h('p', null, !TODOS && D.todos ? 'Esperando a lista do RMT chegar…' : upar ? 'Comparando quanto cada um rende nas hunts…' : 'Testando cada um em lutas…'), h('span.barra', null, h('i', { id: 'vp-pct', style: `width:${pctg(Math.max(0.02, VP.pct))}` })));
  const g = (c) => (upar ? c.rend - 1 : c.ganho); const todas = treino ? r.treino : r.prontos; const l = ordenarTrocas(todas, g, VP.ordem); const selos = selosDe(todas, g); const top = [...r.prontos].sort((a, b) => g(b) - g(a))[0]; const nome = nomeE(VP.x.e); const aba = (k, t, n) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(VP.aba === k), onclick: () => { VP.aba = k; if (k !== 'treino' && VP.ordem === 'logo') VP.ordem = 'melhora'; pintarVale(); } }, t, h('small', null, String(n)));
  const forte = top && (upar ? top.vezes >= 1.25 : top.ganho >= 0.08); const melhorT = [...r.treino].sort((a, b) => g(b) - g(a))[0];
  const veredito = h('div.veredito', { class: forte ? 'sim' : top ? 'pouco' : 'nao' }, h('h2', null, forte ? 'Vale a pena trocar' : top ? 'O ganho é pequeno' : 'Nenhum compensa agora'), h('p', null, top ? upar ? [h('b', null, nomeE(top.y.e)), ` faz ${maisQue(top.vezes)} abates por hora que o ${nome}, comparando as melhores hunts de cada um. `, top.seu ? '' : ['Preço: ', precoTroca(top), '.']] : [h('b', null, nomeE(top.y.e)), ` leva as vitórias de ${pctg(r.hoje)} para ${pctg(top.v)}. Preço: `, precoTroca(top), '.'] : `Entre ${I(VP.vistos ?? 0)} opções com esses filtros, ninguém pronto passa o ${nome}.`), !forte && melhorT ? h('p', null, h('b', null, nomeE(melhorT.x.e)), melhorT.espera ? ` de nível ${I(melhorT.x.n)} rende mais, mas só entra com o treinador no nível ${I(melhorT.x.n - 5)}. ` : ` de nível ${I(melhorT.x.n)} passa ele no nível ${I(melhorT.entra)}. `, h('button.link', { type: 'button', onclick: () => { VP.aba = 'treino'; pintarVale(); } }, 'Ver os que dá para treinar')) : null, upar ? h('p.fraco', null, `Hoje o ${nome} faz perto de ${I(r.minha.boas)} abates por hora nas hunts boas e ${I(r.minha.geral)} na média de todas. Rende mais contra ${juntar(r.minha.onde.map(nomeE))}.`) : null);
  const linhas = l.slice(0, VP.quantos).map((c) => linhaTroca(c, { sai: VP.x, treino, selo: selos.get(c), ganho: upar ? [h('b', null, `+${Math.round(100 * (c.vezes - 1))}%`.replace('+-', '-')), h('span', null, 'abates por hora nas melhores hunts'), h('small', null, `${c.geral >= 2 ? `${dec(c.geral, 1)} vezes` : maisQue(c.geral)} na média de todas${treino && !c.espera ? `, no nível ${I(c.y.n)}` : ''}`)] : placarGanho(r.hoje, c.v, treino && !c.espera ? `no nível ${I(c.y.n)}` : null) }));
  return [veredito, h('div.abas2', null, h('div', { role: 'tablist', 'aria-label': 'Quando dá para usar' }, aba('agora', 'Para usar agora', r.prontos.length), aba('treino', 'Para treinar', r.treino.length)), h('label.ordem', null, 'Ordenar por ', h('select', { onchange: (e) => { VP.ordem = e.target.value; pintarVale(); } }, [['melhora', 'maior ganho'], ['preco', 'custo-benefício'], ['barato', 'menor preço'], ...(treino ? [['logo', 'fica pronto antes']] : [])].map(([v, t]) => h('option', { value: v, ...(VP.ordem === v ? { selected: true } : {}) }, t))))),
    l.length ? h('ol.trocas', null, linhas) : h('div.vazio', null, h('p', null, 'Nenhum com esses filtros. Tente um valor maior em gemas.')), l.length > VP.quantos ? h('div.centro', null, h('button', { type: 'button', onclick: () => { VP.quantos += 8; pintarVale(); } }, 'Ver mais')) : null, h('p.fraco.rodape1', null, upar ? 'Conta com os golpes, a recarga, os tipos e a caminhada, contra os selvagens da região do seu nível. Não entram bike, casa, TM em área nem o tipo do dia. As passivas não funcionam na hunt.' : 'Lutas simuladas com ele no meio de quatro Pokémons comuns do Ranqueado. Para o seu time de verdade, use o Simulador.')];
}
function pintarVale() { const el = $('#vp-res'); if (el) el.replaceChildren(...[valeTela()].flat(9).filter(Boolean)); }
function vale() {
  const c = camposDe(VP.x); const nivel = h('input', { id: 'nivel-vale', type: 'text', inputmode: 'numeric', autocomplete: 'off', value: VP.nivel ? I(VP.nivel) : '', placeholder: '3.200' });
  const ver = (e) => { e?.preventDefault(); const x = c.ler(); if (!x) return; const n = Number(nivel.value.replace(/\D/g, '')) || x.n; VP = { ...VP, x, nivel: Math.max(n, 1), res: null }; guardar(localStorage, 'mrdeck-vale', JSON.stringify({ x, nivel: VP.nivel, meta: VP.meta })); desenhar(); verVale(); };
  const meta = (k, t) => h('button', { type: 'button', 'aria-pressed': String(VP.meta === k), onclick: () => { VP.meta = k; VP.res = null; guardar(localStorage, 'mrdeck-vale', JSON.stringify({ x: VP.x, nivel: VP.nivel, meta: k })); desenhar(); if (VP.x) verVale(); } }, t); if (VP.x && !VP.res && !VP.giro) setTimeout(verVale, 0);
  return [h('div.cab', null, h('h1', null, 'Vale a pena trocar?'), h('p', null, 'Coloque o Pokémon que você usa hoje. O site procura quem rende mais no lugar dele, pronto ou para treinar, com preço e dono.')), h('div.simula', null, h('form.umso', { onsubmit: ver }, h('div.vitrine', { style: `--cor:${TIPOS[VP.x ? tiposE(VP.x.e)[0] : 'GRASS'][1]}` }, h('div.piso', { 'aria-hidden': 'true' }), VP.x ? boneco(deE(VP.x), 120) : h('span.mais1', { 'aria-hidden': 'true' }, '?'), VP.x ? h('b', null, nomeE(VP.x.e)) : null), h('div', null, h('fieldset.grupo.meta', null, h('legend', null, 'Você quer ele para'), meta('upar', 'Upar nas hunts'), meta('pvp', 'O PvP')), c.el, h('div.linhac', null, h('label', null, 'Nível do seu treinador', nivel), h('button.cheio', null, 'Ver se vale a pena')))),
    caixaBusca(() => { const y = scrollY; desenhar(); scrollTo(0, y); if (VP.x) verVale(); }), h('div', { id: 'vp-res' }, valeTela()))];
}
Object.assign(PAGINAS, { time, vale }); ABAS.splice(1, 0, ['time', 'Simulador'], ['vale', 'Vale a pena?']);
