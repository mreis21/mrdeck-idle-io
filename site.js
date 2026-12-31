// Site do ranking do MRdeck, por Mreis21. Os dados vêm do MRdeck (dados.json); as imagens dos Pokémons são pedidas ao site do próprio jogo,
// as mesmas que o tracker público dele mostra. Nada aqui entra em conta nenhuma.
'use strict';
const $ = (s) => document.querySelector(s);
function h(tag, attrs, ...filhos) {
  const [nome, ...cls] = tag.split('.'); const el = document.createElement(nome || 'div'); if (cls.length) el.className = cls.join(' ');
  for (const [k, v] of Object.entries(attrs ?? {})) { if (v === null || v === undefined || v === false) continue; if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else if (k === 'class') el.className += ` ${v}`; else if (k === 'value') el.value = v; else el.setAttribute(k, v === true ? '' : v); }
  el.append(...filhos.flat(9).filter((x) => x !== null && x !== undefined && x !== false && x !== '')); return el;
}
const TIPOS = { FIRE: ['Fogo', '#e8662a'], WATER: ['Água', '#4a86e8'], GRASS: ['Planta', '#4f9e3a'], ELECTRIC: ['Elétrico', '#c99508'], NORMAL: ['Normal', '#8d8d70'], ICE: ['Gelo', '#3fa3b0'], FIGHTING: ['Lutador', '#b8392f'], POISON: ['Veneno', '#94409a'], GROUND: ['Terra', '#a97a30'], FLYING: ['Voador', '#7f78d8'], PSYCHIC: ['Psíquico', '#d8407a'], BUG: ['Inseto', '#7d8c17'], ROCK: ['Pedra', '#8a7834'], GHOST: ['Fantasma', '#64509a'], DRAGON: ['Dragão', '#5a3ae0'], DARK: ['Sombrio', '#6b5546'], STEEL: ['Aço', '#7c7ca6'], FAIRY: ['Fada', '#c9609a'] };
const IVS = [['HP', 'HP'], ['ATQ', 'Ataque'], ['DEF', 'Defesa'], ['ATE', 'Ataque Especial'], ['DFE', 'Defesa Especial'], ['VEL', 'Velocidade']];

const PIX = 'mreis2122@gmail.com';
const SITE = 'https://mreis21.github.io/mrdeck-idle-io/';
const BAIXAR = 'https://github.com/mreis21/mrdeck-idle-io#readme';
const NOVOS = 'https://raw.githubusercontent.com/mreis21/mrdeck-idle-io/dados/';
const I = (n) => Math.round(n).toLocaleString('pt-BR');
const dec = (n, c = 2) => n.toLocaleString('pt-BR', { minimumFractionDigits: c, maximumFractionDigits: c });
const curto = (n) => (n >= 1e9 ? `${(n / 1e9).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} bi` : n >= 1e6 ? `${(n / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: n < 1e7 ? 1 : 0 })} mi` : n >= 1e4 ? `${(n / 1e3).toLocaleString('pt-BR', { maximumFractionDigits: n < 1e5 ? 1 : 0 })} mil` : I(n));
const moeda = (gema, v) => `${curto(v)} ${gema ? (v === 1 ? 'gema' : 'gemas') : v === 1 ? 'coin' : 'coins'}`;
const din = (gema, v, tag = 'b') => h(`${tag}.${gema ? 'gema' : 'coin'}`, null, moeda(gema, v));
// A faixa de preço com dois algarismos e a unidade uma vez só: "290 e 650 mil gemas"
const redondo = (v) => { const k = 10 ** Math.max(0, Math.floor(Math.log10(Math.max(1, v))) - 1); return Math.round(v / k) * k; };
const pontas = (v) => { const [a, b] = [curto(redondo(v[2])), curto(redondo(v[3]))]; const [n, u] = a.split(' '); return a === b ? null : `${u && u === b.split(' ')[1] ? n : a} e ${b}`; };
const faixa = (v, rotulo = 'Vale') => { const p = pontas(v); return [h('small', null, `${rotulo} ${p ? 'entre' : 'perto de'}`), p ? h(`b.${v[0] ? 'gema' : 'coin'}`, null, `${p} ${v[0] ? 'gemas' : 'coins'}`) : din(v[0], v[1])]; };
const hora = (t) => new Date(t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const quando = (t) => { const d = new Date(t); const hoje = new Date(); const dia = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime(); const n = Math.round((dia(hoje) - dia(d)) / 864e5); return n === 0 ? `hoje às ${hora(t)}` : n === 1 ? `ontem às ${hora(t)}` : `em ${d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })} às ${hora(t)}`; };
const plural = (n, um, mais) => `${I(n)} ${n === 1 ? um : mais}`;
const limpa = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const juntar = (l) => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} e ${l[l.length - 1]}`);
const guardar = (s, k, v) => { try { if (v === null) s.removeItem(k); else s.setItem(k, v); return true; } catch { return false; } };
const lerGuardado = (s, k) => { try { return s.getItem(k); } catch { return null; } };

// ---- A conta do jogo: força de nascimento, poder e a nota geral ----
const EXPO = [0.95, 0.8, 0.8, 0.8, 0.8, 0.95]; const POT = [1, 1.05, 1.1, 1.25, 2]; const LN = Math.log(8556.6 / 408);
const somaDe = (b, i, q) => i.reduce((s, v, j) => s + (b[j] + 2 * v) * q ** EXPO[j], 0);
// A nota geral soma o que faz um Pokémon ser especial, e não tem teto. Os pesos ficam no meio do caminho entre quanto cada coisa muda a força
// na conta do jogo e quanto os jogadores pagam por ela: testados em 24 mil vendas, põem os Pokémons numa ordem bem mais perto do que o mercado paga.
const PONTOS = { nivel: 12, pot: [0, 2, 4, 8, 24], shiny: 30, juntos: 8, qualidade: 15, ivs: 15, especie: 10 };
const daEspecie = new Map();
// Quais IVs cada espécie usa (ivs.js). Cada uma tem 13 letras sem Z-Move, 13 com ele no físico e 13 no especial: seis pesos de 0 a 100, a parte
// do dano que é especial e seis algarismos: 2 usa, 1 ajuda pouco, 0 não usa. Quem ainda evolui já vem com os da forma final.
const usos = new Map(); const numero = (c) => (c === '!' ? 92 : c.charCodeAt(0)) - 48;
function usoDe(x) {
  const k = `${x.e}|${x.z ?? 0}`; let u = usos.get(k); if (u) return u; const t = USO[x.e]?.slice((x.z ?? 0) * 13, (x.z ?? 0) * 13 + 13);
  if (t?.length === 13) { const n = [...t]; u = { pesos: n.slice(0, 6).map(numero), especial: numero(n[6]) / 100, uso: n.slice(7).map(Number) }; } else { // espécie que o jogo acabou de criar
    const p = D.nomes[x.e]?.[4] ?? [100, 50, 50, 50, 50, 8]; u = { pesos: p, especial: D.nomes[x.e]?.[5] ? 1 : 0, uso: p.map((v, i) => (i === 5 ? 1 : v >= 35 ? 2 : v >= 15 ? 1 : 0)) }; }
  usos.set(k, u); return u;
}
function doBicho(e) { // a força da espécie nascendo mediana (IVs 16, qualidade 1,3), que dá os pontos dela
  let y = daEspecie.get(e); if (y) return y; const [, , , , , , b, l] = D.nomes[e]; const soma = somaDe(b, [16, 16, 16, 16, 16, 16], 1.3) * l; const forca = Math.max(0, Math.log(soma / 408) / LN);
  y = { soma, pontos: Math.max(0, PONTOS.especie + (PONTOS.nivel / Math.LN2) * Math.log((forca + 0.36) / 0.69)) }; daEspecie.set(e, y); return y;
}
const noLugar = (x) => { const { pesos } = usoDe(x); return pesos.reduce((t, p, i) => t + p * x.i[i], 0) / pesos.reduce((t, p) => t + p, 0); }; // de 1 a 32: a média dos IVs, contando mais os que ele usa
function partes(x) {
  const y = doBicho(x.e); const l = { nivel: PONTOS.nivel * Math.log2(1 + x.n / 1000), especie: y.pontos };
  if (!x.i || !x.q) return { ...l, nascimento: Math.max(0, 15 + 30 * Math.log((408 * Math.exp((LN * x.w) / (10 * x.n))) / y.soma)) }; // o jogo não mostra os IVs: a força dele diz quanto nasceu bem
  const p = x.p || 1; return { ...l, potencia: PONTOS.pot[p - 1], shiny: x.s ? PONTOS.shiny : 0, juntos: x.s && p >= 5 ? PONTOS.juntos : 0, qualidade: PONTOS.qualidade * Math.min(1, Math.max(0, x.q - 0.8)), ivs: (PONTOS.ivs * (noLugar(x) - 1)) / 31 };
}
const somar = (o) => Object.values(o).reduce((t, v) => t + v, 0);
const titulo = (g) => (g >= 110 ? 'Mítico' : g > 100 ? 'Lenda' : 'Geral'); const classe = (g) => (g >= 110 ? 'lenda mito' : g > 100 ? 'lenda' : '');
const poderDe = (x) => { const [, , , , , , b, l] = D.nomes[x.e]; return x.i && x.q && x.p ? Math.round((x.n * 10 * Math.log((somaDe(b, x.i, x.q) * POT[x.p - 1] * (x.s ? 3 : 1) * l) / 408)) / LN) : null; };

// ---- Os dados, com as posições de cada um ----
let D = null; let L = []; let porTipo; let porEspecie; let porDono; let PLACAR = null;
function preparar(d) {
  D = d; PLACAR = null; daEspecie.clear(); porTipo = new Map(); porEspecie = new Map(); porDono = new Map(); const junta = (m, k, x) => { const l = m.get(k); if (l) l.push(x); else m.set(k, [x]); };
  L = d.linhas.map((x) => { const [nome, tipos, evo, fam] = d.nomes[x.e]; const y = { ...x, nome, tipos, evo, fam }; y.nota = somar(partes(y)); y.g = Math.max(1, Math.round(y.nota)); return y; }).sort((a, b) => b.nota - a.nota || b.w - a.w);
  L.forEach((y, i) => { y.k = i; for (const t of y.tipos) junta(porTipo, t, y); junta(porEspecie, y.e, y); if (y.d) junta(porDono, limpa(y.d), y); });
  const marca = (l, qual) => l.forEach((x, i) => { (x.lug ??= []).push({ ...qual, pos: i + 1 }); });
  marca(L, { onde: 'Geral', curto: 'geral', f: {} });
  for (const [t, l] of porTipo) marca(l, { onde: TIPOS[t][0], curto: `de ${TIPOS[t][0]}`, tipo: t, f: { tipo: t } });
  for (const [e, l] of porEspecie) marca(l, { onde: l[0].nome, curto: `${l[0].nome}`, especie: e, f: { poke: l[0].nome } });
}
// Enquanto o MRdeck não terminou de ler as listas de Shiny e P5 do jogo, um lugar ainda pode mudar. O site diz isso, em vez de marcar carta por carta.
function faltaLer() {
  const t = D.listas; if (t?.feitas?.shiny && t.feitas.p5) return null; const tem = L.filter((x) => x.s || x.p >= 5).length; const total = (t?.shiny ?? 0) + (t?.p5 ?? 0);
  return total > tem ? `Já foram lidos ${I(tem)} de ${I(total)} Shiny e P5 do servidor. Os lugares podem mudar até o resto entrar.` : 'O MRdeck ainda está lendo os Shiny e P5 mais fracos do servidor. Os lugares podem mudar até eles entrarem.';
}
const tops = (x) => x.lug.filter((l) => l.pos <= 5).sort((a, b) => a.pos - b.pos);
const frase = (l) => (l.especie ? `${l.pos}º de ${l.onde}` : l.tipo ? `${l.pos}º ${l.curto}` : `${l.pos}º no geral`);
// Anúncio bem abaixo do que costuma valer, na mesma moeda e com vendas suficientes para comparar
const negocio = (x) => (x.a && x.j && !x.j[1] ? x.a[1] / x.j[0] : null);

// ---- O desenho do Pokémon, com a coroa na cabeça e a medalha no pescoço ----
const semImagem = new Set();
function boneco(x, alvo, lugar = 0) {
  const f = D.figs[`${x.e}${x.s ? 's' : ''}`] ?? D.figs[x.e] ?? D.figs[`${x.e}s`]; const iniciais = () => h('span.inicial', { style: `width:${alvo * 0.7}px;height:${alvo * 0.7}px;font-size:${alvo * 0.26}px;background:linear-gradient(135deg, ${TIPOS[x.tipos[0]][1]} 50%, ${TIPOS[x.tipos[1] ?? x.tipos[0]][1]} 50%)` }, x.nome.replace(/^(Mega|Brave|Ancient|Furious|Alolan|Hisuian) /, '').slice(0, 2));
  if (!f || semImagem.has(f[0])) return h('span.boneco', { 'aria-hidden': 'true' }, iniciais());
  const [lt, hash, fx, , , bx, by, bw, bh, cx, topo, pescoco] = f; const m = Math.max(bw, bh); const justo = [6, 5, 4, 3, 2.5, 2, 1.5, 1].find((n) => m * n <= alvo); const k = justo && m * justo >= alvo * 0.82 ? justo : alvo / m; // múltiplo redondo quando dá, para os pixels saírem iguais
  const url = /^[0-9a-f]+$/.test(hash) ? `https://pokeidle.io/assets/asset-packs/outfits/male/${Number(lt)}/outfits-male-${Number(lt)}-00-${hash}.webp` : ''; const el = h('span.boneco', { 'aria-hidden': 'true', style: `width:${bw * k}px;height:${bh * k}px` });
  el.append(h('i', { style: `background-image:url("${url}");background-size:${4094 * k}px auto;background-position:${-(fx + bx) * k}px ${-(2 + by) * k}px` }));
  if (lugar >= 1 && lugar <= 3) {
    const pq = m < 34; const [img, aw, ah] = ARTE[(lugar === 1 ? 'coroa' : lugar === 2 ? 'prata' : 'bronze') + (pq ? 'p' : '')]; const kk = Math.max(k, (bw * k) / 52); const meio = (cx - bx + 0.5) * k; const y = lugar === 1 ? (topo - by + 2) * k - ah * kk : (pescoco - by) * k;
    el.append(h('img.enfeite', { src: img, alt: '', width: Math.round(aw * kk), height: Math.round(ah * kk), style: `left:${meio - (aw * kk) / 2}px;top:${y}px` })); if (lugar === 1) el.style.setProperty('--sobe', `${Math.max(0, -y)}px`);
  }
  const teste = new Image(); teste.onerror = () => { semImagem.add(lt); el.removeAttribute('style'); el.replaceChildren(iniciais()); }; teste.src = url;
  return el;
}
const ico = (pos, larg = 22) => { if (!(pos >= 1 && pos <= 3)) return null; const [img, w, a] = ARTE[pos === 1 ? 'coroa' : pos === 2 ? 'prata' : 'bronze']; return h('img.ico', { src: img, alt: '', width: larg, height: Math.round((larg * a) / w) }); };
const tipoChip = (t) => h('span.tipo', { style: `--cor:${TIPOS[t][1]}` }, TIPOS[t][0]);

// ---- IVs que ele usa ----
// Topado (31 ou 32) brilha dourado e muito alto (27 a 30) brilha azul, mas só onde aquele Pokémon usa. Um 32 num ataque que ele não usa fica apagado.
const corIv = (v, uso) => (uso === 0 ? 'nada' : uso === 1 ? 'pouco' : v >= 31 ? 'topo' : v >= 27 ? 'alto' : v >= 19 ? 'bom' : v <= 10 ? 'ruim' : 'meio');
const DIZ_IV = { topo: 'topado', alto: 'muito alto', bom: 'bom', meio: 'mediano', ruim: 'baixo', nada: 'quase não usa', pouco: 'ajuda pouco' };
const ivsDaCarta = (x) => { if (!x.i) return h('span.ivs.sem', null, 'O jogo não mostra os IVs deste'); const { uso } = usoDe(x); return h('span.ivs', null, x.i.map((v, i) => { const c = corIv(v, uso[i]); return h('span', { class: `iv-${c}`, title: `${IVS[i][1]}: ${v} de 32, ${DIZ_IV[c]}` }, h('b', null, String(v)), h('small', null, IVS[i][0])); })); };

// ---- A carta ----
const notaDe = (x) => h('span.nota', null, h('b', null, String(x.g)), h('small', null, titulo(x.g)));
const etiqueta = (x) => {
  if (!x.a) return h('span.preco', null, x.v ? faixa(x.v) : [h('small', null, 'Vale'), h('b', null, 'sem base')]);
  const n = negocio(x); const p = x.v && pontas(x.v); return h('span.preco.venda', null, h('span', null, h('small', null, 'No RMT '), din(x.a[0], x.a[1])), n !== null && n < 0.8 ? h('em', null, `${Math.round((1 - n) * 100)}% abaixo do que vale`) : h('small', null, p ? `vale entre ${p}${x.v[0] === x.a[0] ? '' : x.v[0] ? ' gemas' : ' coins'}` : 'sem base para comparar'));
};
function carta(x, pos = null, enfeite = 0) {
  const selo = tops(x)[0];
  return h('button.carta', { type: 'button', class: `p${x.p ?? 0} ${x.s ? 'shiny' : ''} ${classe(x.g)}`, 'aria-label': `${pos ? `${pos}, ` : ''}${x.nome}${x.s ? ' shiny' : ''} de ${x.d ?? 'dono não mostrado'}, nota ${x.g}`, onclick: () => abrir(x) },
    h('span.corpo', null, h('span.alto', null, h('span.canto', null, notaDe(x), x.p ? h('span.pot', null, `P${x.p}`) : null, x.s ? h('span.brilho', { title: 'Shiny' }) : null), h('span.palco', null, boneco(x, 104, enfeite)), pos ? h('span.rank', null, pos) : null),
      h('span.nome', null, x.nome), h('span.tipos', null, x.tipos.map(tipoChip)), ivsDaCarta(x), h('span.pe', null, h('b', null, x.d ?? 'dono não mostrado'), h('span', null, `Nv ${I(x.n)}`))),
    etiqueta(x), selo ? h('span.selo', { class: `t${Math.min(selo.pos, 4)}` }, ico(selo.pos, 17), frase(selo)) : null);
}

// ---- Filtros, todos na mesma tela ----
const PADRAO = { poke: '', fam: false, tipo: '', raro: '', ps: '', evo: '', rmt: '', moeda: '', de: '', ate: '', ordem: 'nota' };
let F = { ...PADRAO }; let mostrar = 36;
const paraEndereco = (f) => { const p = new URLSearchParams(); for (const [k, v] of Object.entries(f)) if (v && v !== PADRAO[k]) p.set(k, v === true ? '1' : String(v)); const s = p.toString(); return `#ranking${s ? `?${s}` : ''}`; };
function doEndereco(q) {
  const p = new URLSearchParams(q); const f = { ...PADRAO }; const um = (k, l) => { if (l.includes(p.get(k))) f[k] = p.get(k); };
  f.poke = (p.get('poke') ?? '').slice(0, 40); f.fam = p.get('fam') === '1'; um('tipo', Object.keys(TIPOS)); um('raro', ['p5', 'shiny', 'p5shiny']); um('ps', ['sim', ...PASSIVAS.map((_, i) => String(i + 1))]); um('evo', ['final', 'evolui', 'mega']); um('rmt', ['sim', 'nao']); um('moeda', ['coins', 'gemas']); um('ordem', ['nota', 'forte', 'nascenca', 'barato', 'negocio']); for (const k of ['de', 'ate']) if (Number(p.get(k)) > 0) f[k] = String(Math.round(Number(p.get(k))));
  if (f.moeda || f.de || f.ate) { f.rmt = 'sim'; f.moeda ||= 'gemas'; }
  return f;
}
const muda = (o) => { mostrar = 36; const alvo = paraEndereco({ ...F, ...o }); if (location.hash === alvo) desenhar(); else { history.replaceState(null, '', alvo); desenhar(); } };
const especieDe = (q) => { const n = limpa(q); if (!n) return null; const l = [...porEspecie.values()]; return l.find((x) => limpa(x[0].nome) === n)?.[0] ?? null; };
function filtrar() {
  const esp = especieDe(F.poke); const q = limpa(F.poke);
  let l = L.filter((x) => (!q || (esp ? (F.fam ? x.fam === esp.fam : x.e === esp.e) : limpa(x.nome).includes(q))) && (!F.tipo || x.tipos.includes(F.tipo)) && (!F.raro || ((F.raro === 'shiny' || x.p >= 5) && (F.raro === 'p5' || x.s))) && (!F.ps || (F.ps === 'sim' ? !!ESP[x.e]?.[2] : ESP[x.e]?.[2] === Number(F.ps))) && (!F.evo || (F.evo === 'mega' ? x.evo === 2 : F.evo === 'evolui' ? x.evo === 1 : x.evo !== 1))
    && (!F.rmt || (F.rmt === 'sim') === !!x.a) && (!F.moeda || F.rmt !== 'sim' || (x.a[0] ? 'gemas' : 'coins') === F.moeda) && (!F.de || x.a[1] >= Number(F.de)) && (!F.ate || x.a[1] <= Number(F.ate)));
  if (F.ordem === 'nascenca') l = l.filter((x) => x.o).sort((a, b) => b.o - a.o); else if (F.ordem === 'barato') l = l.filter((x) => x.a).sort((a, b) => valorComum(a) - valorComum(b)); else if (F.ordem === 'negocio') l = l.filter((x) => negocio(x) !== null && negocio(x) < 0.95).sort((a, b) => negocio(a) - negocio(b));
  if (F.ordem === 'forte') l = [...l].sort((a, b) => b.w - a.w);
  return { l, esp };
}
// Coins e gemas na mesma régua, pelo câmbio que as próprias estimativas mostram
let CAMBIO = 0;
const valorComum = (x) => { if (!CAMBIO) { const c = L.filter((y) => y.a && y.j && !y.j[1]); const g = c.filter((y) => y.a[0]).map((y) => y.w / y.j[0]).sort((a, b) => a - b); const o = c.filter((y) => !y.a[0]).map((y) => y.w / y.j[0]).sort((a, b) => a - b); CAMBIO = g.length && o.length ? g[g.length >> 1] / o[o.length >> 1] : 1e6; } return x.a[0] ? x.a[1] * CAMBIO : x.a[1]; };
// "por até 500 gemas", "de 100 a 500 gemas", "a partir de 100 gemas"
function porQuanto() {
  if (!F.moeda) return ''; const g = F.moeda === 'gemas'; const [a, b] = [Number(F.de), Number(F.ate)];
  return a && b ? ` de ${curto(a)} a ${moeda(g, b)}` : b ? ` por até ${moeda(g, b)}` : a ? ` a partir de ${moeda(g, a)}` : ` em ${F.moeda}`;
}
function tituloDe(esp) {
  const raro = { p5: 'P5', shiny: 'shiny', p5shiny: 'P5 shiny' }[F.raro] ?? ''; const quem = F.poke ? `Quem tem “${F.poke}” no nome` : `${F.evo === 'mega' ? 'As Megas' : 'Os Pokémons'}${raro ? ` ${raro}` : ''}`; const resto = [F.tipo ? `de ${TIPOS[F.tipo][0]}` : '', F.poke ? raro : '', F.ps ? (F.ps === 'sim' ? 'com passiva' : `com ${PASSIVAS[Number(F.ps) - 1][1]}`) : '', F.evo === 'final' ? 'na forma final' : F.evo === 'evolui' ? 'que ainda evoluem' : '', F.rmt === 'sim' ? `à venda${porQuanto()}` : F.rmt === 'nao' ? 'fora do RMT' : ''].filter(Boolean).join(' ');
  if (esp) return `Ranking de ${esp.nome}${F.fam ? ' e família' : ''}${resto ? `, ${resto}` : ''}${{ negocio: ', abaixo do preço', barato: ', do mais barato', nascenca: ', por nascença', forte: ', por poder' }[F.ordem] ?? ''}`;
  if (F.poke) return `${quem}${resto ? `, ${resto}` : ''}`;
  return F.ordem === 'negocio' ? `${quem} ${resto || 'à venda'} abaixo do preço` : F.ordem === 'barato' ? `${quem} mais baratos ${resto || 'à venda'}` : F.ordem === 'nascenca' ? `${quem} ${resto} que nasceram melhores`.replace(/ {2,}/g, ' ') : F.ordem === 'forte' ? `${quem} mais fortes ${resto}`.trim() : `${F.evo === 'mega' ? 'As melhores Megas' : 'Os melhores Pokémons'}${raro ? ` ${raro}` : ''} ${resto || (F.evo ? '' : 'do PokeIdle')}`.trim();
}
const grupo = (rotulo, k, opcoes) => h('fieldset.grupo', null, h('legend', null, rotulo), opcoes.map(([v, t]) => h('button', { type: 'button', 'aria-pressed': String(F[k] === v), onclick: () => muda({ [k]: v, ...(k === 'rmt' && v !== 'sim' ? { moeda: '', de: '', ate: '', ...(['barato', 'negocio'].includes(F.ordem) ? { ordem: 'nota' } : {}) } : {}) }) }, t)));
// ---- Quanto você quer gastar: só o que está à venda no RMT, dentro do seu bolso ----
const ATALHOS = { gemas: [100, 500, 2e3, 1e4, 5e4], coins: [1e7, 5e7, 2e8, 1e9, 5e9] };
let bolsoMoeda = 'gemas';
// os preços à venda numa moeda, com os outros filtros que estiverem ligados, do menor para o maior
function precosDe(m) { const antes = F; F = { ...F, rmt: 'sim', moeda: m, de: '', ate: '', ordem: 'nota' }; const l = filtrar().l.map((x) => x.a[1]).sort((a, b) => a - b); F = antes; return l; }
function bolso() {
  if (F.moeda) bolsoMoeda = F.moeda; const m = bolsoMoeda; const g = m === 'gemas'; const precos = precosDe(m); const ate = (v) => precos.filter((p) => p <= v).length;
  const campo = (k, rotulo, ex) => h('label', null, rotulo, h('input', { type: 'text', inputmode: 'text', name: k, placeholder: ex, autocomplete: 'off', 'aria-label': `${k === 'de' ? 'Preço mínimo' : 'Preço máximo'} em ${m}`, value: F.moeda && F[k] ? (Number(F[k]) < 1e6 ? I(Number(F[k])) : curto(Number(F[k]))) : '' }));
  const [de, teto] = [campo('de', 'De', '0'), campo('ate', 'até', g ? '500' : '50 mi')];
  const buscar = (e) => { e.preventDefault(); let [a, b] = [de, teto].map((c) => lerNumero(c.querySelector('input').value)); if (a && b && a > b) [a, b] = [b, a]; muda({ rmt: 'sim', moeda: m, de: a ? String(a) : '', ate: b ? String(b) : '' }); };
  const total = D.rmt?.total ?? 0; const lidos = F.moeda ? L.filter((x) => x.a).length : 0;
  return h('form.bolso', { onsubmit: buscar, 'aria-label': 'Quanto você quer gastar' }, h('h2', null, 'Quanto você quer gastar?'),
    h('div.linhab', null, h('div.moedas', { role: 'group', 'aria-label': 'Moeda' }, [['gemas', 'Gemas'], ['coins', 'Coins']].map(([v, t]) => h('button', { type: 'button', class: v === 'gemas' ? 'mg' : 'mc', 'aria-pressed': String(m === v), onclick: () => { bolsoMoeda = v; if (F.moeda) muda({ moeda: v, de: '', ate: '' }); else desenhar(); } }, t))),
      h('div.faixa', null, de, teto), h('button.cheio', null, 'Ver à venda')),
    h('div.atalhos', { role: 'group', 'aria-label': 'Valores prontos' }, ATALHOS[m].map((v) => { const n = ate(v); const on = F.moeda === m && !F.de && Number(F.ate) === v; return h('button', { type: 'button', 'aria-pressed': String(on), ...(n ? {} : { disabled: true }), onclick: () => muda(on ? { rmt: '', moeda: '', de: '', ate: '' } : { rmt: 'sim', moeda: m, de: '', ate: String(v) }) }, `até ${curto(v)}`, h('small', null, n ? I(n) : 'nenhum')); })),
    lidos && total > lidos * 1.1 ? h('p', null, `O site já tem ${I(lidos)} dos ${I(total)} anúncios do RMT. Pode haver mais opções no jogo. `, h('button.link', { type: 'button', onclick: abrirAoVivo }, 'Atualizar com o meu jogo')) : null);
}
// Nada cabe no valor: diz qual é o mais barato e leva até ele
function nadaCabe() {
  const m = F.moeda; const p = precosDe(m); const alto = Number(F.ate) || Infinity; const outra = m === 'gemas' ? 'coins' : 'gemas'; const o = precosDe(outra); const perto = p.find((v) => v > alto);
  return [h('p', null, p.length ? `Nada à venda${porQuanto()}${F.poke || F.tipo || F.raro || F.ps || F.evo ? ' com esses filtros' : ''}. ${perto ? `O mais barato acima disso custa ${moeda(m === 'gemas', perto)}.` : ''}` : `Nada à venda em ${m}${F.poke || F.tipo || F.raro || F.ps || F.evo ? ' com esses filtros' : ''}.`),
    perto ? h('button', { type: 'button', onclick: () => muda({ de: '', ate: String(perto) }) }, `Ver por até ${moeda(m === 'gemas', perto)}`) : o.length ? h('button', { type: 'button', onclick: () => muda({ moeda: outra, de: '', ate: '' }) }, `Ver ${plural(o.length, 'anúncio', 'anúncios')} em ${outra}`) : h('button', { type: 'button', onclick: () => muda({ ...PADRAO }) }, 'Limpar filtros')];
}
let maisAberto = null;
function filtros(esp) {
  const nomes = [...porEspecie.values()].map((l) => l[0].nome).sort((a, b) => a.localeCompare(b)); const ativos = ['raro', 'ps', 'evo', F.moeda ? '' : 'rmt'].filter((k) => F[k]).length + (F.ordem !== PADRAO.ordem ? 1 : 0); maisAberto ??= matchMedia('(min-width: 800px)').matches;
  const campo = h('input', { type: 'search', id: 'busca', list: 'nomes', placeholder: 'Pokémon ou treinador', 'aria-label': 'Procurar um Pokémon ou um treinador', autocomplete: 'off', value: F.poke, oninput: (e) => { if (especieDe(e.target.value) || !e.target.value) muda({ poke: e.target.value, ...(e.target.value ? {} : { fam: false }) }); } });
  const procurar = (e) => { e.preventDefault(); const q = campo.value.trim(); if (q && !especieDe(q) && ![...porEspecie.values()].some((l) => limpa(l[0].nome).includes(limpa(q)))) { const t = acharTreinador(q); if (t) { location.hash = `treinador/${encodeURIComponent(t)}`; return; } avisar(`Não achei ${q} no ranking.`); return; } muda({ poke: q, ...(q ? {} : { fam: false }) }); };
  return h('section.filtros', { 'aria-label': 'Filtros' },
    h('div.f1', null, h('form.busca', { onsubmit: procurar }, campo, h('datalist', { id: 'nomes' }, nomes.map((n) => h('option', { value: n }))), h('button.cheio', null, 'Procurar')),
      esp ? h('label.marca1', null, h('input', { type: 'checkbox', ...(F.fam ? { checked: true } : {}), onchange: (e) => muda({ fam: e.target.checked }) }), 'Com as evoluções') : null,
      h('label.ordem', null, 'Ordenar por ', h('select', { onchange: (e) => muda({ ordem: e.target.value, ...(['barato', 'negocio'].includes(e.target.value) ? { rmt: 'sim' } : {}) }) }, [['nota', 'melhor nota'], ['forte', 'mais poder no jogo'], ['nascenca', 'melhor nascimento'], ['negocio', 'mais abaixo do preço'], ['barato', 'menor preço no RMT']].map(([v, t]) => h('option', { value: v, ...(F.ordem === v ? { selected: true } : {}) }, t))))),
    h('div.tiposf', { role: 'group', 'aria-label': 'Tipo' }, h('button', { type: 'button', 'aria-pressed': String(!F.tipo), onclick: () => muda({ tipo: '' }) }, 'Todos'), Object.entries(TIPOS).map(([t, [n, c]]) => h('button', { type: 'button', style: `--cor:${c}`, 'aria-pressed': String(F.tipo === t), onclick: () => muda({ tipo: F.tipo === t ? '' : t }) }, n))),
    bolso(),
    h('details.mais', { ...(maisAberto ? { open: true } : {}), ontoggle: (e) => { maisAberto = e.target.open; } }, h('summary', null, `Mais filtros${ativos ? ` (${ativos} em uso)` : ''}`),
      h('div.f3', null, grupo('No RMT', 'rmt', [['', 'Todos'], ['sim', 'À venda'], ['nao', 'Fora do RMT']]), grupo('Evolução', 'evo', [['', 'Todas'], ['final', 'Forma final'], ['evolui', 'Ainda evolui'], ['mega', 'Mega']]), grupo('Raridade', 'raro', [['', 'Todas'], ['p5', 'P5'], ['shiny', 'Shiny'], ['p5shiny', 'P5 shiny']]), h('label.escolha', null, 'Passiva do PvP ', h('select', { onchange: (e) => muda({ ps: e.target.value }) }, [['', 'tanto faz'], ['sim', 'só com passiva'], ...PASSIVAS.map((p, i) => [String(i + 1), p[1]])].map(([v, t]) => h('option', { value: v, ...(F.ps === v ? { selected: true } : {}) }, t)))))));
}
// "500", "2.000", "2,5 mil", "50 mi", "50kk", "1 bilhão"
const VEZES = [[/^(kkk|bi)/, 1e9], [/^(kk|milh|mi(?!l)|m$)/, 1e6], [/^(k|mil)/, 1e3], [/^b$/, 1e9]];
const lerNumero = (t) => { const m = /^\s*([\d.,]+)\s*([a-zãõ]*)/i.exec(t ?? ''); if (!m) return 0; const u = VEZES.find(([r]) => r.test(m[2].toLowerCase()))?.[1] ?? 1; const n = u > 1 ? Number(m[1].replace(/\.(?=\d{3})/g, '').replace(',', '.')) : Number(m[1].replace(/[.,]/g, '')); return Number.isFinite(n) ? Math.round(n * u) : 0; };

// ---- A arena: os três primeiros do que você está vendo ----
function arena(l, esp, premia) {
  const cor = TIPOS[F.tipo || (esp ? esp.tipos[0] : '')]?.[1] ?? '#7a4098'; const tres = l.slice(0, 3); const alvo = matchMedia('(max-width: 560px)').matches ? 92 : 150;
  const posto = (x, i) => h('button.posto', { type: 'button', class: `d${i + 1}`, onclick: () => abrir(x), 'aria-label': `${i + 1}º, ${x.nome} de ${x.d ?? 'dono não mostrado'}, nota ${x.g}` }, h('span.sobre', null, boneco(x, alvo * (i ? 0.88 : 1), i < premia ? i + 1 : 0)), h('span.bloco', null, h('b.gp', { class: x.g > 100 ? 'lendat' : '' }, String(x.g)), h('span.np', null, x.nome), h('span.dp', null, x.d ?? 'dono não mostrado'), x.a ? din(x.a[0], x.a[1], 'span') : null));
  const rmt = D.vivo ?? D.rmt?.em ?? L.reduce((m, x) => (x.a ? Math.max(m, x.a[2]) : m), 0);
  return h('section.arena', { style: `--cor:${cor}`, class: tres.length < 3 ? 'poucos' : '' }, h('div.piso', { 'aria-hidden': 'true' }), h('div.dentro', null,
    h('div.fala', null, h('h1', null, tituloDe(esp)), h('p', null, F.poke || F.tipo || F.raro || F.ps || F.evo || F.rmt || F.ordem !== 'nota' ? `${plural(l.length, 'Pokémon', 'Pokémons')}.` : `${I(L.length)} Pokémons de ${I(porDono.size)} treinadores, com o dono, a nota e o preço.`),
      h('p.lido', null, D.vivo ? `Preços lidos do seu jogo ${quando(D.vivo)}.` : `RMT lido ${quando(rmt)}.`, ' ', h('button.link', { type: 'button', onclick: abrirAoVivo }, 'Atualizar com o meu jogo')), h('p.visitas', null, quantasVisitas())),
    tres.length ? h('div.podio', null, tres.map(posto)) : null));
}
function ranking() {
  const { l, esp } = filtrar(); const premia = ['nota', 'forte'].includes(F.ordem) ? 3 : 0; const falta = premia && !F.moeda ? faltaLer() : null;
  const lista = h('div.grade'); const mais = h('div.centro');
  const pintar = () => { lista.replaceChildren(...l.slice(0, mostrar).map((x, i) => carta(x, `${I(i + 1)}º`, i < premia ? i + 1 : 0))); mais.replaceChildren(...(l.length > mostrar ? [h('button', { type: 'button', onclick: () => { mostrar += 36; pintar(); } }, `Ver mais ${Math.min(36, l.length - mostrar)}`)] : [])); };
  pintar(); const mexeu = Object.keys(PADRAO).some((k) => F[k] !== PADRAO[k]);
  return [arena(l, esp, premia), filtros(esp), h('div.legenda', null, h('p', null, h('b.ivv.iv-topo', null, '32'), ' é IV topado e ', h('b.ivv.iv-alto', null, '28'), ' é muito alto. Só brilha o que aquele Pokémon usa; o apagado não ajuda ele. ', h('a', { href: '#ajuda' }, 'Como ler a carta')), mexeu ? h('button.link', { type: 'button', onclick: () => muda({ ...PADRAO }) }, 'Limpar filtros') : null),
    falta ? h('p.nota1', null, falta) : null,
    l.length ? [lista, mais] : F.moeda ? h('div.vazio', null, nadaCabe()) : h('div.vazio', null, h('p', null, 'Nenhum Pokémon com esses filtros.'), h('button', { type: 'button', onclick: () => muda({ ...PADRAO }) }, 'Limpar filtros'))];
}

// ---- A ficha aberta ----
let deOnde = null;
const barra = (v, max, cls = '') => { const i = h('i', { class: cls }); i.style.width = `${Math.max(2, Math.min(100, (100 * v) / max))}%`; return h('span.barra', null, i); };
// Os pontos inteiros de cada parte, arredondados de um jeito que a soma dê a nota mostrada
function inteiros(o, total) { const l = Object.entries(o).map(([k, v]) => [k, Math.floor(v), v - Math.floor(v)]); let falta = total - l.reduce((t, x) => t + x[1], 0); for (const x of [...l].sort((a, b) => b[2] - a[2])) if (falta > 0) { x[1]++; falta--; } return Object.fromEntries(l.map((x) => [x[0], x[1]])); }
function porque(x) {
  const o = partes(x); const p = inteiros(o, x.g); const linhas = []; const linha = (k, nome, texto, max) => { if (k in o) linhas.push(h('tr', { class: p[k] ? '' : 'zero' }, h('th', { scope: 'row' }, nome), h('td', null, barra(o[k], max)), h('td', null, texto), h('td.n', null, h('b', null, p[k] ? `+${p[k]}` : '0')))); };
  linha('nivel', 'Nível', I(x.n), 48); linha('shiny', 'Shiny', x.s ? 'é shiny' : 'não é shiny', PONTOS.shiny); linha('potencia', 'Potência', `P${x.p || 1} de P5`, 24); if (o.juntos) linha('juntos', 'P5 e shiny', 'raríssimo', PONTOS.juntos);
  if (x.i) { linha('qualidade', 'Qualidade', `${dec(x.q)} de 1,80`, PONTOS.qualidade); linha('ivs', 'IVs no lugar', `${Math.round((100 * (noLugar(x) - 1)) / 31)}% do ideal`, PONTOS.ivs); } linha('nascimento', 'Nascimento', 'pela força dele', 60); linha('especie', 'Espécie', x.evo === 2 ? 'Mega' : x.evo === 1 ? 'ainda evolui' : 'forma final', PONTOS.especie);
  const poder = L.reduce((t, y) => t + (y.w > x.w), 1);
  return h('section', null, h('h2', null, `Por que a nota é ${x.g}`), h('p', null, 'É a soma dos pontos de cada parte. ', x.g > 100 ? `Passou de ${x.g >= 110 ? '110, é Mítico' : '100, é Lenda'}. ` : '', 'O nível não tem teto: quanto mais ele sobe, mais a nota cresce.'),
    h('table.contas.pontos', null, h('tbody', null, linhas), h('tfoot', null, h('tr', null, h('th', { scope: 'row' }, 'Nota'), h('td'), h('td'), h('td.n', null, h('b', null, String(x.g)))))), h('p.fraco', null, `No jogo ele tem ${I(x.w)} de poder${x.r ? `, já com o refino +${x.r}` : ''}, o ${I(poder)}º maior.`));
}
const LADO = { e: 'Ataque Especial', f: 'Ataque físico', m: 'os dois ataques' };
function doQueBate(x) {
  const u = usoDe(x); const v = VIRA[x.e]; const esp = Math.round(u.especial * 100); const z = x.z ? ', já com o Z-Move' : '';
  if (v?.length > 1) { const por = {}; for (const t of v) (por[t[0]] ??= []).push(t.slice(1)); const l = Object.entries(por).map(([k, n]) => `${juntar(n)} ${n.length > 1 ? 'usam' : 'usa'} ${LADO[k]}`); return l.length > 1 ? `Depende do que ele virar: ${l.join('; ')}.` : `Vira ${v.map((t) => t.slice(1)).join(' ou ')}, que ${v[0][0] === 'm' ? 'usa os dois ataques' : `bate de ${LADO[v[0][0]]}`}.`; }
  const quem = v ? `Vira ${v[0].slice(1)}, que` : x.nome; return u.uso[1] === 2 && u.uso[3] === 2 ? `${quem} usa os dois ataques: ${100 - esp}% do dano é físico e ${esp}% é especial${z}.` : esp >= 50 ? `${quem} bate de Ataque Especial: ${esp}% do dano sai dele${z}.` : `${quem} bate de Ataque físico: ${esp ? `${100 - esp}% do dano` : 'todo o dano'} sai dele${z}.`;
}
function quaisIvs(x) {
  if (!x.i) return null; const { pesos, uso } = usoDe(x); const o = [0, 1, 2, 3, 4, 5].sort((a, b) => uso[b] - uso[a] || pesos[b] - pesos[a]); const usa = o.filter((i) => uso[i] === 2); const falhas = usa.filter((i) => x.i[i] <= 10); const topos = usa.filter((i) => x.i[i] >= 31);
  const atoa = [1, 3].filter((i) => uso[i] === 0 && x.i[i] >= 22);
  return h('section', null, h('h2', null, 'IVs que ele usa'), h('p', null, `${doQueBate(x)} `, topos.length ? `Tem ${juntar(topos.map((i) => IVS[i][1]))} no topo. ` : '', falhas.length ? `Está baixo em ${juntar(falhas.map((i) => IVS[i][1]))}, e isso faz falta. ` : '', atoa.map((i) => `O ${x.i[i]} de ${IVS[i][1]} não ajuda: ${VIRA[x.e] ? 'na forma final, ' : ''}quase todo o dano dele sai do outro ataque.`).join(' ')),
    h('table.contas.civs', null, h('tbody', null, o.map((i) => { const c = corIv(x.i[i], uso[i]); return h('tr', { class: `iv-${c}` }, h('th', { scope: 'row' }, IVS[i][1]), h('td', null, barra(x.i[i], 32, `iv-${c}`)), h('td', null, h('b.ivv', null, String(x.i[i])), h('span.de32', null, ' de 32')), h('td', null, uso[i] === 2 ? DIZ_IV[c] : i === 1 || i === 3 ? DIZ_IV[c] : i === 5 ? 'ajuda pouco' : 'já tem de sobra')); }))));
}
function preco(x) {
  const n = negocio(x); const dif = n === null ? null : Math.round((n - 1) * 100);
  return h('section', null, h('h2', null, 'Preço'), h('div.precos', null, h('div', null, h('small', null, 'No RMT'), x.a ? din(x.a[0], x.a[1]) : h('b', null, 'não está à venda'), x.a ? h('span', null, `anúncio visto ${quando(x.a[2])}`) : null),
    h('div', null, x.v ? faixa(x.v) : [h('small', null, 'Vale'), h('b', null, 'sem base')], h('span', null, x.v ? `mais provável: ${moeda(x.v[0], x.v[1])}` : 'ninguém vendeu um parecido ainda'))),
    x.v?.[4] && !x.u ? h('p', null, x.v[4] === 2 ? 'Raríssimo: ainda não houve venda de um igual, então a faixa é larga.' : 'Há poucas vendas parecidas, então a faixa é larga.') : null,
    x.u ? h('p', null, x.u[2] ? 'Ele já foi vendido por ' : 'Ele já foi vendido por cerca de ', din(x.u[0], x.u[1]), x.u[2] ? ` em ${new Date(x.u[2]).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long' })}.` : ', segundo quem viu a venda.') : null,
    x.a ? h('p', null, dif === null ? 'Não há vendas parecidas suficientes para dizer se o preço está bom. ' : dif <= -10 ? h('b.otimo', null, `Está ${-dif}% abaixo do que costuma valer. `) : dif >= 10 ? `Está ${dif}% acima do que costuma valer. ` : 'Está no preço normal. ', `Para achar no jogo: RMT, Comprar, procure ${x.nome}, nível ${I(x.n)}.`) : null);
}
function abrir(x) {
  const d = $('#dlg'); deOnde = document.activeElement; const melhor = tops(x)[0];
  d.replaceChildren(h('div.ficha', { style: `--cor:${TIPOS[x.tipos[0]][1]}` }, h('div.frente', { class: classe(x.g) }, h('div.piso', { 'aria-hidden': 'true' }), notaDe(x), h('div.pose', null, boneco(x, 200, melhor?.pos ?? 0))),
    h('button.fechar', { type: 'button', 'aria-label': 'Fechar', onclick: () => d.close() }, '×'), h('div.verso', null, h('h1', { id: 'tit' }, x.nome), h('p.sub', null, x.tipos.map(tipoChip), h('span', null, `${[x.p ? `P${x.p}` : '', x.s ? 'shiny' : '', `nível ${I(x.n)}`, x.o ? `nota do jogo ${dec(x.o)}` : ''].filter(Boolean).join(', ')}`)),
      h('p.dono', null, 'De ', x.d ? h('a', { href: `#treinador/${encodeURIComponent(x.d)}`, onclick: () => d.close() }, x.d) : 'dono não mostrado', x.h >= 24 ? h('small', null, `visto no jogo há ${plural(Math.round(x.h / 24), 'dia', 'dias')}`) : null),
      h('ul.lugares', null, x.lug.map((l) => h('li', null, h('a', { href: paraEndereco({ ...PADRAO, ...l.f }), class: l.pos <= 5 ? `t${Math.min(l.pos, 4)}` : '', onclick: () => d.close() }, ico(l.pos, 26), h('b', null, `${I(l.pos)}º`), h('span', null, l.onde))))),
      passivaE(x.e) ? h('section', null, h('h2', null, `Passiva: ${passivaE(x.e)[1]}`), h('p', null, `${passivaE(x.e)[3]} Só vale no PvP.`)) : null, preco(x), quaisIvs(x), porque(x), TEM_PAGINA[x.e] ? h('p', null, h('a', { href: `pokemon/${TEM_PAGINA[x.e]}` }, `Quanto vale um ${x.nome} em cada nível`)) : null)));
  d.setAttribute('aria-labelledby', 'tit'); if (!d.open) d.showModal(); d.scrollTop = 0;
}

// ---- Treinadores ----
const acharTreinador = (q) => { const n = limpa(q); if (!n) return null; return porDono.get(n)?.[0].d ?? [...porDono.entries()].filter(([k]) => k.startsWith(n)).sort((a, b) => b[1][0].w - a[1][0].w)[0]?.[1][0].d ?? null; };
const placar = () => (PLACAR ??= [...porDono.values()].map((l) => { const t = l.flatMap((x) => tops(x).map((y) => ({ ...y, x }))); return { nick: l[0].d, l, t, m: [1, 2, 3].map((p) => t.filter((y) => y.pos === p).length), forte: l[0] }; }).sort((a, b) => b.m[0] - a.m[0] || b.t.length - a.t.length || b.forte.w - a.forte.w));
function treinadores() {
  const p = placar(); const v = p.filter((x) => x.t.length).slice(0, 60); const campo = h('input', { type: 'search', list: 'nicks', placeholder: 'Nick do treinador', 'aria-label': 'Nick do treinador', autocomplete: 'off' });
  return [h('div.cab', null, h('h1', null, 'Treinadores'), h('p', null, 'Quem tem mais coroas, contando o geral, cada tipo e cada Pokémon.'), h('form.busca', { onsubmit: (e) => { e.preventDefault(); const t = acharTreinador(campo.value); if (t) location.hash = `treinador/${encodeURIComponent(t)}`; else if (campo.value.trim()) avisar(`${campo.value.trim()} não tem Pokémons no ranking.`); } }, campo, h('datalist', { id: 'nicks' }, p.slice(0, 600).map((x) => h('option', { value: x.nick }))), h('button.cheio', null, 'Procurar'))),
    h('ol.placar', null, v.map((x, i) => h('li', null, h('a', { href: `#treinador/${encodeURIComponent(x.nick)}` }, h('b.lg', null, `${i + 1}º`), h('span.fig', null, boneco(x.forte, 56, i < 3 ? i + 1 : 0)), h('span.quem', null, h('b', null, x.nick), h('small', null, `${x.forte.nome}, nota ${x.forte.g}`)), h('span.conta', null, x.m.map((n, j) => (n ? h('span', { title: ['Primeiros lugares', 'Segundos lugares', 'Terceiros lugares'][j] }, ico(j + 1, 20), String(n)) : null))), h('span.cinco', null, plural(x.t.length, 'top 5', 'top 5'))))))];
}
function treinador(nick) {
  const l = porDono.get(limpa(nick)); const volta = h('a.volta', { href: '#treinadores' }, 'Todos os treinadores');
  if (!l) return h('div.cab', null, volta, h('h1', null, nick || 'Treinador'), h('p', null, 'Ainda não apareceu no ranking. Só entram os Pokémons P5, shiny, à venda ou entre os 50 mais fortes.'));
  const t = l.flatMap((x) => tops(x).map((y) => ({ ...y, x }))).sort((a, b) => a.pos - b.pos); const lug = placar().findIndex((x) => x.nick === l[0].d) + 1; const vende = l.filter((x) => x.a).length;
  return [h('div.cab', null, volta, h('h1', null, l[0].d), h('p', null, `${plural(l.length, 'Pokémon', 'Pokémons')} no ranking${vende ? `, ${vende} à venda` : ''}. ${t.length ? `É o ${lug}º treinador em coroas e top 5.` : 'Ainda sem top 5.'}`), h('button', { type: 'button', onclick: () => copiar(`${SITE}#treinador/${encodeURIComponent(l[0].d)}`, 'Link copiado') }, 'Copiar o link'), h('a', { href: `#time/${encodeURIComponent(l[0].d)}` }, 'Ver o time dele no simulador')),
    h('section.time', { 'aria-label': 'Os melhores dele', style: `--cor:${TIPOS[l[0].tipos[0]][1]}` }, h('div.piso', { 'aria-hidden': 'true' }), h('div.fila', null, l.slice(0, 6).map((x) => h('button', { type: 'button', onclick: () => abrir(x), 'aria-label': `${x.nome}, nota ${x.g}` }, boneco(x, 104, tops(x)[0]?.pos ?? 0), h('b', null, String(x.g)))))),
    t.length ? h('ul.feitos', null, t.slice(0, 30).map((y) => h('li', { class: `t${Math.min(y.pos, 4)}` }, ico(y.pos, 20), h('span', null, y.especie ? `${y.pos}º de ${y.onde}` : `${y.x.nome}, ${frase(y)}`)))) : null, h('div.grade', null, l.map((x) => carta(x, `${I(x.lug[0].pos)}º`, 0)))];
}

// ---- Como ler, apoio e atualização com o próprio jogo ----
function ajuda() {
  const x = L[0]; const n = (t, p) => h('div', null, h('dt', null, t), h('dd', null, p));
  return [h('div.cab', null, h('h1', null, 'Como ler a carta'), h('p', null, `Esta é a do 1º do servidor. Toque nela para abrir a ficha inteira.`)),
    h('div.aula', null, h('dl', null, n('Quanto você quer gastar', 'Fica acima das cartas. Escolha gemas ou coins e o valor: aparece só o que está à venda no RMT e cabe nele, da melhor nota para a menor. Serve escrever 500, 2 mil, 50 mi ou 50kk.'), n('Nota geral', 'O número grande. Soma os pontos do nível, da potência, de ser shiny, da qualidade, dos IVs no lugar e da espécie. Acima de 100 é Lenda, de 110 em diante é Mítico, e não tem teto.'), n('Coroa e medalhas', 'A coroa vai na cabeça do 1º da lista que você está vendo. O 2º e o 3º levam a medalha no pescoço.'), n('IVs', 'Dourado é topado, 31 ou 32. Azul é muito alto, de 27 a 30. Vermelho está baixo e faz falta. Só brilha o que aquele Pokémon usa: num que bate de Ataque Especial, o Ataque fica apagado mesmo se for 32.')),
      h('div.meio', null, carta(x, '1º', 1)),
      h('dl', null, n('P1 a P5', 'A potência, que também dá a cor da carta. A moldura dourada é de shiny.'), n('Preço', '“No RMT” é o que o dono pediu no jogo. “Vale entre” é a faixa em que ele costuma sair, pelas vendas que já aconteceram. Quanto menos vendas parecidas, mais larga a faixa. Quando não há nenhuma igual, ela vem do que o mercado paga por nível, nota, potência e família.'), n('Top 5', 'A faixa embaixo mostra o melhor lugar dele no geral, no tipo ou na espécie.'))),
    h('div.texto', null, h('h2', null, 'Quanto vale cada coisa na nota'), h('ul.pesos', null, [['Nível', 'uns 12 pontos no nível 1.000, 31 no 5.000 e 42 no 10.000. Continua subindo.'], ['Shiny', '30 pontos.'], ['Potência', 'P2 vale 2, P3 vale 4, P4 vale 8 e P5 vale 24.'], ['P5 e shiny juntos', 'mais 8, porque quase não existe.'], ['Qualidade', 'até 15 pontos, no 1,80.'], ['IVs no lugar', 'até 15 pontos. Contam mais os que aquele Pokémon usa, ou os que a evolução dele vai usar.'], ['Espécie', 'até 10 pontos, e mais que isso nos lendários.']].map(([a, b]) => h('li', null, h('b', null, `${a}: `), b))), h('p', null, 'Os pesos ficam entre quanto cada coisa muda a força na conta do jogo e quanto os jogadores pagam por ela. Quem quiser só a força de hoje pode ordenar por “mais poder no jogo”.'),
      h('h2', null, 'Como são feitas as comps'), h('p', null, 'Nas ', h('a', { href: '#comps' }, 'Comps'), ', cada time luta contra os que aparecem em cada elo, com nível, potência e IVs iguais para todo mundo. A letra vem da folga: quanto mais nível os adversários podem ter até a luta ficar meio a meio. O MRdeck lê o tracker público do jogo aos poucos e refaz as notas uma vez por dia. Trocar a posição de cada um também entra na conta: a casa do tabuleiro é a que mais ganhou.'), h('p', null, 'O ', h('a', { href: '#farm' }, 'Farm de XP'), ' compara quantos selvagens cada Pokémon derruba por hora nas hunts de cada região. Todo selvagem do mesmo nível dá o mesmo XP, então quem derruba mais rápido farma mais.'), h('h2', null, 'Como funciona o simulador'), h('p', null, 'O ', h('a', { href: '#time' }, 'Simulador'), ' refaz as lutas do Ranqueado com as regras do jogo, contra os times que você enfrentou, e troca um Pokémon por vez para ver quem faz você ganhar mais. Ele procura entre os que estão no RMT ou com outros jogadores, dentro do que você quer gastar. “Para treinar” mostra os de nível baixo ou que ainda evoluem, com o nível em que cada um passa o seu, e os que pedem um treinador de nível mais alto.'), h('p', null, 'O tracker do jogo não mostra IV nem qualidade. A força de cada um sai do HP que aparece nas partidas, que é exato, e costuma errar uns 12% no ataque. Se colar a ficha do Pokémon, a conta fica exata.'), h('p', null, 'O ', h('a', { href: '#vale' }, 'Vale a pena?'), ' compara um Pokémon só: quantos abates por hora ele faz nas hunts, ou quanto ajuda no PvP, contra quem você pode colocar no lugar.'),
      h('h2', null, 'Quem entra no ranking'), h('p', null, 'Os Pokémons que o jogo mostra a todos: os P5, os shiny, os que estão à venda e os 50 da lista Pokémon Forte. Um comum que não está à venda não aparece em lista nenhuma do jogo, então não tem como entrar aqui. As listas são lidas aos poucos, sem pesar no jogo, e um Pokémon novo pode levar algumas horas para aparecer.'),
      h('h2', null, 'De onde vêm os preços'), h('p', null, 'Do RMT do jogo, lido pelo MRdeck. A hora da leitura está no topo do ranking. Quem está com o jogo aberto pode ', h('button.link', { type: 'button', onclick: abrirAoVivo }, 'atualizar com o próprio jogo'), '.'))];
}
const apoio = () => [h('div.cab.apoio', null, h('img', { src: 'pix.png', alt: 'QR code do Pix de Mreis21', width: 212, height: 212 }), h('div', null, h('h1', null, 'Apoie com Pix'), h('p', null, 'O site e o MRdeck são de graça. Se eles te ajudam no jogo, me pague um energético com qualquer valor.'), h('p.chave', null, PIX), h('button.cheio', { type: 'button', onclick: () => copiar(PIX, 'Chave Pix copiada. Valeu!') }, 'Copiar a chave Pix'), h('p.fraco', null, 'Mreis21')))];
const FAVORITO = `javascript:${encodeURIComponent(`(${lerNoJogo})(${JSON.stringify(SITE)})`)}`;
function abrirAoVivo() {
  const d = $('#dlg'); deOnde = document.activeElement; const link = h('a.favorito', { href: FAVORITO, draggable: 'true', onclick: (e) => { e.preventDefault(); avisar('Arraste este botão para a barra de favoritos.'); } }, 'Atualizar RMT');
  d.replaceChildren(h('div.aovivo', null, h('button.fechar', { type: 'button', 'aria-label': 'Fechar', onclick: () => d.close() }, '×'), h('h1', { id: 'tit' }, 'Atualizar com o meu jogo'), h('p', null, 'Seu navegador lê os preços do RMT no jogo que você já tem aberto e traz para cá. Só você vê essa atualização.'),
    h('ol', null, h('li', null, 'Arraste este botão para a barra de favoritos do navegador (Ctrl+Shift+B mostra a barra):', h('div', null, link)), h('li', null, 'Abra o pokeidle.io e entre na sua conta.'), h('li', null, 'Na aba do jogo, clique no favorito. Este site abre sozinho com os preços novos.')),
    h('p.fraco', null, 'Funciona no computador, no Chrome, Edge ou Firefox. Num deck que não tem favoritos não dá para usar; no MRdeck, o Ranking já é ao vivo. O favorito só consulta a lista do RMT: não compra, não joga e não vê sua senha. ', h('a', { href: 'ponte.js', target: '_blank', rel: 'noopener' }, 'Ver o código'), '.'),
    h('p', null, h('button', { type: 'button', onclick: colar }, 'Colar preços'), D.vivo ? h('button', { type: 'button', onclick: () => { guardar(localStorage, 'mrdeck-vivo', null); location.reload(); } }, 'Voltar aos preços do site') : null)));
  d.setAttribute('aria-labelledby', 'tit'); if (!d.open) d.showModal();
}
async function colar() { try { const j = JSON.parse(await navigator.clipboard.readText()); if (j.mrdeck !== 'tudo') throw new Error('outro texto'); receber(j.linhas, true); $('#dlg').close(); } catch { avisar('Não achei os preços na área de transferência. Clique no favorito, no jogo, e copie de novo.'); } }

// ---- Preços que chegam do jogo do próprio visitante ----
const num = (v, min, max) => { const n = Number(v); return Number.isFinite(n) && n >= min && n <= max ? n : null; };
function limparLinha(x) {
  const e = num(x?.e, 1, 13000); if (!e || !D.nomes[e] || typeof x.d !== 'string' || !/^[\w .-]{1,24}$/.test(x.d)) return null; const i = Array.isArray(x.i) ? x.i.map((v) => num(v, 1, 32)) : []; const a = Array.isArray(x.a) ? [x.a[0] ? 1 : 0, num(x.a[1], 1, 1e13)] : null;
  const y = { e, d: x.d, n: num(x.n, 1, 1e5), o: num(x.o, 0, 10), p: num(x.p, 1, 5) ?? 1, s: x.s ? 1 : 0, q: num(x.q, 0.5, 2), i: i.length === 6 && i.every((v) => v !== null) ? i : null }; if (!y.n || !a?.[1]) return null; if (num(x.r, 1, 200)) y.r = Number(x.r); if (!y.s) delete y.s; if (!y.i) { delete y.i; delete y.q; } else if (x.z) { const b = D.nomes[e][6]; y.z = b[1] + 2 * y.i[1] >= b[3] + 2 * y.i[3] ? 1 : 2; }
  y.w = num(x.w, 1, 1e6) ?? poderDe(y); if (!y.w) return null; y.a = [a[0], a[1], Date.now()]; return y;
}
const chaveDe = (x) => `${limpa(x.d)}|${x.e}|${x.s ? 1 : 0}|${x.i?.join('.') ?? x.n}`;
function aplicarVivo(base, linhas, em, inteiro) {
  const m = new Map(base.linhas.map((x) => [chaveDe(x), x])); const vistos = new Set();
  for (const y of linhas) { const k = chaveDe(y); vistos.add(k); const g = m.get(k); const j = g?.j && g.a && g.a[0] === y.a[0] ? g.j : undefined; m.set(k, { ...(g ?? {}), ...y, j }); }
  if (inteiro) for (const [k, x] of m) if (x.a && !vistos.has(k)) m.set(k, { ...x, a: undefined, j: undefined });
  return { ...base, linhas: [...m.values()], vivo: em };
}
let BASE = null; let chegando = [];
function receber(linhas, fim, erro) {
  for (const x of linhas ?? []) { const y = limparLinha(x); if (y) chegando.push(y); }
  if (!fim) { avisar(`Lendo do seu jogo: ${I(chegando.length)} anúncios…`); return; }
  if (!chegando.length) { avisar('Não chegou nenhum anúncio do jogo. Tente de novo.'); return; }
  const em = Date.now(); guardar(localStorage, 'mrdeck-vivo', JSON.stringify({ em, inteiro: !erro, linhas: chegando })); const n = chegando.length; preparar(aplicarVivo(BASE, chegando, em, !erro)); CAMBIO = 0; chegando = []; if (location.hash === '#aovivo') history.replaceState(null, '', '#ranking?rmt=sim'); desenhar(); avisar(`${I(n)} anúncios do seu jogo no ranking.`);
}
addEventListener('message', (e) => { if (e.origin !== 'https://pokeidle.io' && !(location.hostname === '127.0.0.1' && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(e.origin))) return; const m = e.data; if (m?.mrdeck === 'rmt') receber(m.linhas, false); else if (m?.mrdeck === 'fim') receber([], true, m.erro); });
const avisarJogo = () => { if (window.opener) for (const o of ['https://pokeidle.io', ...(location.hostname === '127.0.0.1' ? ['*'] : [])]) window.opener.postMessage('mrdeck-oi', o); };

// ---- Visitas: um contador público que só soma um. Não guarda quem você é. ----
const CONTADOR = 'https://abacus.jasoncameron.dev'; const CHAVE = 'mrdeck-idle-io-ranking'; let CONTA = null;
const visto = (s, k) => (lerGuardado(s, k) ? true : !guardar(s, k, '1'));
async function contar(chave, soma) { try { const r = await fetch(`${CONTADOR}/${soma ? 'hit' : 'get'}/${CHAVE}/${chave}`); if (!r.ok) return null; const v = (await r.json()).value; return Number.isFinite(v) ? v : null; } catch { return null; } }
async function visitas() {
  const real = location.hostname.endsWith('github.io'); const [pessoas, vezes] = await Promise.all([contar('pessoas', real && !visto(localStorage, 'mrdeck-pessoa')), contar('visitas', real && !visto(sessionStorage, 'mrdeck-visita'))]);
  if (pessoas !== null) CONTA = [pessoas, Math.max(vezes ?? 0, pessoas)]; rodape();
}
// O número também aparece no topo do ranking; enquanto não chega, o lugar fica guardado
function quantasVisitas() { return CONTA ? [h('b', null, I(CONTA[1])), ` ${CONTA[1] === 1 ? 'visita' : 'visitas'} de `, h('b', null, I(CONTA[0])), ` ${CONTA[0] === 1 ? 'jogador' : 'jogadores'}`] : '\u00a0'; }
const rodape = () => { document.querySelector('.fala .visitas')?.replaceChildren(...[quantasVisitas()].flat()); $('#pe').replaceChildren(h('div', null, CONTA ? h('p.contador', null, h('b', null, I(CONTA[0])), h('span', null, `${CONTA[0] === 1 ? 'jogador já passou' : 'jogadores já passaram'} por aqui, em ${plural(CONTA[1], 'visita', 'visitas')}`)) : null, h('p', null, 'Feito por ', h('b', null, 'Mreis21'), ', jogador de PokeIdle. ', h('a', { href: BAIXAR, rel: 'noopener' }, 'Baixe o MRdeck para Windows'), ', de graça.')),
  h('p.fraco', null, 'Projeto de fã, sem ligação com o pokeidle.io, a Nintendo ou a The Pokémon Company. As imagens dos Pokémons são carregadas do site do jogo. O contador só soma visitas, sem guardar quem você é.')); };

// ---- O resto ----
function avisar(t) { const a = $('#aviso'); a.textContent = t; a.classList.add('on'); clearTimeout(avisar.t); avisar.t = setTimeout(() => a.classList.remove('on'), 4000); }
async function copiar(t, ok) { try { await navigator.clipboard.writeText(t); avisar(ok); } catch { avisar(`Copie: ${t}`); } }
const TITULO = document.title;
const ABAS = [['ranking', 'Ranking'], ['treinadores', 'Treinadores'], ['ajuda', 'Como ler']];
const PAGINAS = { ranking, treinadores, treinador, ajuda, apoio };
// Endereços da primeira versão do site continuam valendo
const antigos = (p, arg) => (p === 'tipo' && TIPOS[arg] ? `#ranking?tipo=${arg}` : p === 'pokemon' && D.nomes[arg] ? paraEndereco({ ...PADRAO, poke: D.nomes[arg][0] }) : ['inicio', 'geral', 'tipo', 'pokemon'].includes(p) ? '#ranking' : null);
let ultima = null;
function desenhar() {
  const cru = location.hash.slice(1); const [cam, q = ''] = cru.split('?'); const [p0, ...resto] = cam.split('/'); let arg = resto.join('/'); try { arg = decodeURIComponent(arg); } catch { /* endereço quebrado: segue como veio */ }
  const novo = antigos(p0, arg); if (novo) { history.replaceState(null, '', novo); desenhar(); return; }
  const pag = PAGINAS[p0] ? p0 : 'ranking'; if (pag === 'ranking') F = doEndereco(q); if ($('#dlg').open) $('#dlg').close(); const foco = document.activeElement?.id;
  $('#abas').replaceChildren(...ABAS.map(([k, n]) => h('a', { href: `#${k}`, 'aria-current': k === pag || (k === 'treinadores' && pag === 'treinador') ? 'page' : null }, n)), h('a', { href: 'pokemon/' }, 'Pokémons'));
  const c = $('#conteudo'); c.className = `pag-${pag}`; c.replaceChildren(...[PAGINAS[pag](arg)].flat(9).filter(Boolean)); document.title = pag === 'ranking' && !Object.keys(PADRAO).some((k) => F[k] !== PADRAO[k]) ? TITULO : `${c.querySelector('h1')?.textContent ?? 'Ranking'} | Ranking do PokeIdle`;
  if (ultima !== null && ultima !== `${pag}/${arg}`) { scrollTo(0, 0); c.focus({ preventScroll: true }); } else if (foco === 'busca') { const b = $('#busca'); b.focus(); b.setSelectionRange(b.value.length, b.value.length); }
  ultima = `${pag}/${arg}`; if (p0 === 'aovivo') { avisar('Esperando os preços do seu jogo…'); avisarJogo(); }
}
$('.pular').addEventListener('click', (e) => { e.preventDefault(); $('#conteudo').focus(); });
$('#dlg').addEventListener('click', (e) => { if (e.target === $('#dlg')) $('#dlg').close(); }); $('#dlg').addEventListener('close', () => { if (deOnde?.isConnected) deOnde.focus({ preventScroll: true }); });
// O arquivo que o MRdeck manda sozinho; sem ele, o que veio com o site. Fica com o mais novo.
// O MRdeck manda as linhas em colunas (versão 3), que pesam bem menos; a versão 2 é a de antes
function abrirDados(d) {
  if (d?.versao === 3 && d.col?.e) { const c = Object.entries(d.col); d.linhas = d.col.e.map((_, i) => { const x = {}; for (const [k, v] of c) if (v[i] !== 0) x[k] = v[i]; return x; }); delete d.col; } else if (d?.versao !== 2) return null;
  return Array.isArray(d.linhas) && d.linhas.length ? d : null;
}
const pegar = (u, novo) => fetch(u, { ...(novo ? { cache: 'no-cache' } : {}), signal: AbortSignal.timeout(12e3) }).then((r) => (r.ok ? r.json() : null)).then(abrirDados).catch(() => null);
// Os preços que o MRdeck mandou; a cópia que vem com o site só entra se eles não chegarem
const NO_AR = location.hostname.endsWith('github.io');
const carregar = async (novo = false) => (NO_AR ? await pegar(`${NOVOS}dados.json`, novo) : null) ?? (novo && NO_AR ? null : await pegar('dados.json', novo));
// O segundo arquivo traz o resto: todos os shiny, todos os P5 e quem está à venda. Chega depois, para o site abrir rápido.
const carregarTodos = async (d) => (d.todos === 0 ? null : (NO_AR && d.todos ? await pegar(`${NOVOS}todos.json`) : null) ?? await pegar('todos.json'));
// O mesmo Pokémon tem sempre os mesmos IVs e a mesma qualidade, mesmo depois de evoluir ou trocar de dono: vale o que está no arquivo mais novo
const quemE = (x) => (x.i ? `${x.i.join('.')}|${x.q}` : `${limpa(x.d)}|${x.e}`);
function juntarTodos(d, t) {
  const tem = new Set(d.linhas.map(quemE)); const velho = d.em - t.em; const horas = Math.max(0, Math.round(velho / 3600e3)); const por = new Map(t.linhas.map((x) => [quemE(x), x]));
  const linhas = d.linhas.map((x) => { const o = x.v ? null : por.get(quemE(x)); return o?.v ? { ...x, v: o.v, u: x.u ?? o.u } : x; });
  for (const x of t.linhas) if (!tem.has(quemE(x))) { const y = { ...x, h: (x.h ?? 0) + horas }; if (velho > 4 * 3600e3) { delete y.a; delete y.j; } linhas.push(y); } // anúncio lido há muito tempo já pode ter sido vendido
  return { ...d, linhas, nomes: { ...t.nomes, ...d.nomes }, figs: { ...t.figs, ...d.figs } };
}
let TODOS = null;
const DEMAIS = 6e9; // ninguém paga mais que isso em coins: o MRdeck até a 3.7.1 ainda mandava contas assim
function usar(d) {
  if (d.versao === 2) d = { ...d, linhas: d.linhas.map((x) => (x.v && !x.v[0] && x.v[1] > DEMAIS ? { ...x, v: undefined, j: undefined } : x)) };
  if (TODOS) d = juntarTodos(d, TODOS);
  BASE = d; let v = null; try { v = JSON.parse(lerGuardado(localStorage, 'mrdeck-vivo')); } catch { /* guardado estragado */ } CAMBIO = 0; preparar(v?.linhas?.length && v.em > (d.rmt?.em ?? d.em) && Date.now() - v.em < 2 * 3600e3 ? aplicarVivo(d, v.linhas, v.em, v.inteiro) : d);
}
// Redesenha sem tirar ninguém do lugar: espera fechar a ficha e terminar de escrever
const ocupado = () => $('#dlg').open || (document.activeElement?.tagName === 'INPUT' && document.activeElement.value !== '');
function redesenhar() { if (ocupado()) { setTimeout(redesenhar, 700); return; } const y = scrollY; desenhar(); scrollTo(0, y); }
// Espera os outros arquivos do site (o simulador entra depois deste) antes de desenhar
const tudoPronto = new Promise((ok) => { if (document.readyState === 'loading') addEventListener('DOMContentLoaded', ok, { once: true }); else ok(); });
Promise.all([carregar(), tudoPronto]).then(([d]) => { if (!d) throw new Error('sem dados'); usar(d); addEventListener('hashchange', () => { mostrar = 36; desenhar(); }); desenhar(); rodape(); visitas();
  const resto = async (x) => { const t = await carregarTodos(x); if (t) { TODOS = t; usar(x); redesenhar(); } }; resto(d);
  setInterval(async () => { if (document.hidden || $('#dlg').open) return; const n = await carregar(true); if (!n || n.em <= BASE.em) return; usar(n); redesenhar(); avisar(`Preços novos, lidos ${quando(n.rmt?.em ?? n.em)}.`); if (!TODOS || n.em - TODOS.em > 2 * 3600e3) resto(n); }, 5 * 60e3);
}).catch((e) => { console.error(e); $('#conteudo').replaceChildren(h('div.vazio', null, h('p', null, 'O ranking não carregou. Veja a internet e tente de novo.'), h('button', { type: 'button', onclick: () => location.reload() }, 'Tentar de novo'))); });
