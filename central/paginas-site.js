// node paginas-site.js <pasta do site> <vendas.txt> <todos.json do site>
// Uma página por Pokémon, para quem procura no Google: quais IVs ele usa, por quanto sai no RMT e os mais fortes do servidor.
// Só entra quem tem dado de verdade: 5 vendas ou mais em 30 dias, ou 3 ou mais no ranking.
const fs = require('fs'); const path = require('path');
const { especieDe, nomeDe, STATS } = require('./src/motor-pvp'); const { ivsQueUsa } = require('./src/nucleo-ivs'); const J = require('./src/nota-jogo'); const G = require('./src/nota-geral'); const { Vendas } = require('./src/vendas'); const { cambio } = require('./src/nucleo-mercado');
const [, , SITE, VENDAS, TODOS] = process.argv; const RAIZ = 'https://mreis21.github.io/mrdeck-idle-io/'; const V = '?v=430';
const TIPOS = { FIRE: ['Fogo', '#e8662a'], WATER: ['Água', '#4a86e8'], GRASS: ['Planta', '#4f9e3a'], ELECTRIC: ['Elétrico', '#c99508'], NORMAL: ['Normal', '#8d8d70'], ICE: ['Gelo', '#3fa3b0'], FIGHTING: ['Lutador', '#b8392f'], POISON: ['Veneno', '#94409a'], GROUND: ['Terra', '#a97a30'], FLYING: ['Voador', '#7f78d8'], PSYCHIC: ['Psíquico', '#d8407a'], BUG: ['Inseto', '#7d8c17'], ROCK: ['Pedra', '#8a7834'], GHOST: ['Fantasma', '#64509a'], DRAGON: ['Dragão', '#5a3ae0'], DARK: ['Sombrio', '#6b5546'], STEEL: ['Aço', '#7c7ca6'], FAIRY: ['Fada', '#c9609a'] };
const NOMES_IV = ['HP', 'Ataque', 'Defesa', 'Ataque Especial', 'Defesa Especial', 'Velocidade'];
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); const I = (n) => Math.round(n).toLocaleString('pt-BR');
const juntar = (l) => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} e ${l[l.length - 1]}`); const plural = (n, a, b) => `${I(n)} ${n === 1 ? a : b}`;
const slug = (n) => n.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/♀/g, '-femea').replace(/♂/g, '-macho').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const redondo = (v) => { const k = 10 ** Math.max(0, Math.floor(Math.log10(Math.max(1, v))) - 1); return Math.max(1, Math.round(v / k) * k); };
const quantil = (l, p) => l[Math.round((l.length - 1) * p)];

const vendas = new Vendas(VENDAS); const CAMBIO = cambio(vendas.itens) || 7.8e6; const dia = new Date(vendas.periodo().ate ?? Date.now()); const DIA = dia.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }); const ISO = dia.toISOString().slice(0, 10);
const T = JSON.parse(fs.readFileSync(TODOS, 'utf8')); const linhas = T.col.e.map((_, i) => Object.fromEntries(Object.entries(T.col).map(([k, v]) => [k, v[i]])));
const porE = new Map(); const junta = (m, k, x) => (m.get(k) ?? m.set(k, []).get(k)).push(x);
for (const x of linhas) { x.g = G.notaGeral({ speciesId: x.e, level: x.n, quality: x.q, potencia: x.p, shiny: !!x.s, poder: x.w, ivs: x.i ? Object.fromEntries(STATS.map((k, i) => [k, x.i[i]])) : null, tmElemental: x.z ? 'X' : null }) ?? 0; junta(porE, x.e, x); }
const vendE = new Map(); for (const [e, l] of vendas.porEspecie) { const id = especieDe(e)?.id; if (id) for (const v of l) junta(vendE, id, v); }
const ids = [...new Set([...porE.keys(), ...vendE.keys()])].filter((e) => (vendE.get(e)?.length ?? 0) >= 5 || (porE.get(e)?.length ?? 0) >= 3).sort((a, b) => nomeDe(a).localeCompare(nomeDe(b)));
const arquivo = new Map(); const usados = new Set(); for (const e of ids) { let s = slug(nomeDe(e)); if (usados.has(s)) s += `-${e}`; usados.add(s); arquivo.set(e, `${s}.html`); }

const GRUPOS = [['Comum', (v) => !v.s && v.p <= 3], ['P4', (v) => !v.s && v.p === 4], ['P5', (v) => !v.s && v.p === 5], ['Shiny', (v) => v.s && v.p < 5]];
const FAIXAS = [[1, 150, 'até 150'], [151, 1000, '151 a 1.000'], [1001, 2000, '1.001 a 2.000'], [2001, 3000, '2.001 a 3.000'], [3001, 1e9, 'acima de 3.000']];
function precos(e) {
  const l = vendE.get(e) ?? []; const cel = FAIXAS.map(([a, b]) => GRUPOS.map(([, f]) => { const p = l.filter((v) => f(v) && v.l >= a && v.l <= b).map((v) => (v.m === 'orb' ? v.v : v.v / CAMBIO)).sort((x, y) => x - y); return p.length >= 3 ? { m: redondo(quantil(p, 0.5)), a: redondo(quantil(p, 0.25)), b: redondo(quantil(p, 0.75)), n: p.length } : null; }));
  const col = GRUPOS.map((_, j) => cel.some((c) => c[j])); const lin = cel.map((c) => c.some(Boolean)); return { n: l.length, cel, col, lin, tem: lin.some(Boolean) };
}
const LADO = { especial: 'Ataque Especial', fisico: 'Ataque físico', misto: 'os dois ataques' };
function bate(e, u) {
  const n = nomeDe(e); const s = Math.round(u.especial * 100);
  if (u.vira.length > 1) { const por = {}; for (const [q, l] of u.vira) (por[l] ??= []).push(q); const k = Object.entries(por); return k.length > 1 ? `Depende do que ele virar: ${k.map(([l, q]) => `${juntar(q)} ${q.length > 1 ? 'usam' : 'usa'} ${LADO[l]}`).join('; ')}.` : `Ele vira ${u.vira.map((x) => x[0]).join(' ou ')}, que ${k[0][0] === 'misto' ? 'usa os dois ataques' : `bate de ${LADO[k[0][0]]}`}.`; }
  const q = u.vira.length ? `Ele vira ${u.vira[0][0]}, que` : `O ${n}`; return u.lado === 'misto' || (u.uso[1] === 2 && u.uso[3] === 2) ? `${q} usa os dois ataques: ${100 - s}% do dano é físico e ${s}% é especial.` : s >= 50 ? `${q} bate de Ataque Especial: ${s}% do dano sai dele.` : `${q} bate de Ataque físico: ${s ? `${100 - s}% do dano` : 'todo o dano'} sai dele.`;
}
const PESO = [['nada', 'quase não usa'], ['pouco', 'ajuda pouco'], ['usa', 'usa']];
function boneco(e, alvo) {
  const f = T.figs[e] ?? T.figs[`${e}s`]; if (!f) return ''; const [lt, hash, fx, , , bx, by, bw, bh] = f; if (!/^[0-9a-f]+$/.test(hash)) return ''; const m = Math.max(bw, bh); const j = [6, 5, 4, 3, 2.5, 2, 1.5, 1].find((n) => m * n <= alvo); const k = j && m * j >= alvo * 0.82 ? j : alvo / m;
  return `<span class="boneco" role="img" aria-label="${esc(nomeDe(e))}" style="width:${bw * k}px;height:${bh * k}px"><i style="background-image:url('https://pokeidle.io/assets/asset-packs/outfits/male/${Number(lt)}/outfits-male-${Number(lt)}-00-${hash}.webp');background-size:${4094 * k}px auto;background-position:${-(fx + bx) * k}px ${-(2 + by) * k}px"></i></span>`;
}
const casca = ({ titulo, resumo, url, corpo, migalhas }) => `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(titulo)}</title>
<meta name="description" content="${esc(resumo)}">
<link rel="canonical" href="${RAIZ}${url}">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' https://pokeidle.io; base-uri 'none'; form-action 'none'">
<meta name="referrer" content="no-referrer">
<meta property="og:type" content="website">
<meta property="og:site_name" content="MRdeck, ranking do PokeIdle">
<meta property="og:locale" content="pt_BR">
<meta property="og:title" content="${esc(titulo)}">
<meta property="og:description" content="${esc(resumo)}">
<meta property="og:url" content="${RAIZ}${url}">
<meta property="og:image" content="${RAIZ}capa.png">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#1b0e15">
<link rel="icon" href="../icone.svg" type="image/svg+xml">
<link rel="stylesheet" href="../site.css${V}">
<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: migalhas.map(([n, u], i) => ({ '@type': 'ListItem', position: i + 1, name: n, item: RAIZ + u })) }).replace(/</g, '\\u003c')}</script>
</head>
<body>
<header id="topo">
  <a class="marca" href="../" aria-label="Ranking, página inicial"><img src="../logo.png" alt="MRdeck Idle IO" width="616" height="176"></a>
  <nav id="abas" aria-label="Páginas"><a href="../#ranking">Ranking</a><a href="../#comps">Comps</a><a href="../#farm">Farm de XP</a><a href="../#time">Simulador</a><a href="../#vale">Vale a pena?</a><a href="../#treinadores">Treinadores</a><a href="./"${url === 'pokemon/' ? ' aria-current="page"' : ''}>Pokémons</a><a href="../#ajuda">Como ler</a></nav>
  <a class="pixa" href="../#apoio">Apoie com Pix</a>
</header>
<main id="conteudo">
${corpo}
</main>
<footer id="pe"><div><p>Feito por <b>Mreis21</b>, jogador de PokeIdle. <a href="https://github.com/mreis21/mrdeck-idle-io#readme" rel="noopener">Baixe o MRdeck para Windows</a>, de graça.</p></div><p class="fraco">Projeto de fã, sem ligação com o pokeidle.io, a Nintendo ou a The Pokémon Company. As imagens dos Pokémons são carregadas do site do jogo.</p></footer>
</body>
</html>
`;
const gemas = (n) => `${I(n)} ${n === 1 ? 'gema' : 'gemas'}`;
function pagina(e) {
  const n = nomeDe(e); const esp = especieDe(e); const u = ivsQueUsa(e); const p = precos(e); const top = [...(porE.get(e) ?? [])].sort((a, b) => b.g - a.g).slice(0, 5); const cor = TIPOS[esp.t[0]][1];
  const usa = [0, 1, 2, 3, 4].filter((i) => u.uso[i] === 2).sort((a, b) => u.pesos[b] - u.pesos[a]); const nao = [1, 3].filter((i) => u.uso[i] === 0); const ordem = [0, 1, 2, 3, 4, 5].sort((a, b) => u.uso[b] - u.uso[a] || u.pesos[b] - u.pesos[a]);
  const barato = p.cel[0]; const falas = [['Comum', 0, 'um comum'], ['P5', 2, 'um P5'], ['Shiny', 3, 'um shiny']].filter(([, j]) => barato[j]).map(([, j, t]) => `${t} por perto de ${gemas(barato[j].m)}`);
  const resumo = `${bate(e, u)} ${falas.length ? `No RMT, até o nível 150, sai ${juntar(falas)}.` : ''} IVs que importam: ${juntar(usa.slice(0, 3).map((i) => NOMES_IV[i]))}.`.replace(/ {2,}/g, ' ');
  const familia = J.familia(e).filter((x) => x !== e); const megas = [...arquivo.keys()].filter((x) => x !== e && nomeDe(x).startsWith('Mega ') && nomeDe(x).replace(/^Mega /, '').replace(/ [XYZ]$/, '') === n); const parentes = [...familia, ...megas].filter((x) => arquivo.has(x));
  const mesmoTipo = ids.filter((x) => x !== e && !parentes.includes(x) && especieDe(x).t[0] === esp.t[0]).sort((a, b) => (vendE.get(b)?.length ?? 0) - (vendE.get(a)?.length ?? 0)).slice(0, 8); const elo = (x) => `<a href="${arquivo.get(x)}">${esc(nomeDe(x))}</a>`;
  const corpo = `<section class="arena um" style="--cor:${cor}"><div class="piso" aria-hidden="true"></div><div class="dentro"><div class="fala"><p class="lido"><a href="./">Todos os Pokémons</a></p><h1>${esc(n)} no PokeIdle</h1><p>${esc(bate(e, u))}${falas.length ? ` No RMT, até o nível 150, sai ${esc(juntar(falas))}.` : ''}</p><p class="tiposp">${esp.t.map((t) => `<span class="tipo" style="--cor:${TIPOS[t][1]}">${TIPOS[t][0]}</span>`).join(' ')}</p><p><a class="cheio" href="../#ranking?poke=${encodeURIComponent(n)}">Ver os ${esc(n)} ao vivo</a></p></div><div class="solo">${boneco(e, 190)}</div></div></section>
<div class="folha">
<section><h2>Quais IVs importam no ${esc(n)}?</h2><p>Procure ${esc(juntar(usa.map((i) => NOMES_IV[i])))} ${usa.length > 1 ? 'altos' : 'alto'}. ${nao.length ? `${esc(NOMES_IV[nao[0]])} alto não ajuda: quase todo o dano dele sai do outro ataque.` : ''}${u.uso[1] === 2 && u.uso[3] === 2 ? 'Com Z-Move, passa a contar mais o ataque em que ele estiver.' : ''}</p>
<table class="contas usos"><tbody>${ordem.map((i) => `<tr class="u-${PESO[u.uso[i]][0]}"><th scope="row">${NOMES_IV[i]}</th><td><span class="barra"><i style="width:${Math.max(2, u.pesos[i])}%"></i></span></td><td>${u.uso[i] === 1 && i < 5 && i !== 1 && i !== 3 ? 'já tem de sobra' : PESO[u.uso[i]][1]}</td></tr>`).join('')}</tbody></table>
<p class="fraco">A barra mostra quanto a força muda quando aquele IV vai de 1 a 32, somando PvP e hunt.</p></section>
<section><h2>Quanto vale um ${esc(n)}?</h2>${p.tem ? `<p>Pelas ${plural(p.n, 'venda', 'vendas')} dos últimos 30 dias no RMT, em gemas. O número grande é o meio das vendas; embaixo, a faixa em que saiu a metade delas.</p>
<div class="rola"><table class="contas tabela"><thead><tr><th scope="col">Nível</th>${GRUPOS.map(([g], j) => (p.col[j] ? `<th scope="col">${g}</th>` : '')).join('')}</tr></thead><tbody>${FAIXAS.map(([, , t], i) => (p.lin[i] ? `<tr><th scope="row">${t}</th>${GRUPOS.map((_, j) => (p.col[j] ? `<td>${p.cel[i][j] ? `<b class="gema">${I(p.cel[i][j].m)}</b><small>${p.cel[i][j].a === p.cel[i][j].b ? plural(p.cel[i][j].n, 'venda', 'vendas') : `${I(p.cel[i][j].a)} a ${I(p.cel[i][j].b)}`}${p.cel[i][j].n < 6 && p.cel[i][j].a !== p.cel[i][j].b ? `<br>só ${p.cel[i][j].n} vendas` : ''}</small>` : '<span class="fraco">poucas vendas</span>'}</td>` : '')).join('')}</tr>` : '')).join('')}</tbody></table></div>
<p class="fraco">Comum vai de P1 a P3. Venda em coins entra convertida, com 1 gema a ${(CAMBIO / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} milhões de coins. IVs, qualidade e nota mudam bastante o preço. Vendas até ${DIA}.</p>` : `<p>Ainda houve poucas vendas de ${esc(n)} para dizer um preço. ${p.n ? `Nos últimos 30 dias ${p.n === 1 ? 'foi 1' : `foram ${p.n}`}.` : ''} No ranking ao vivo cada um aparece com a faixa em que deve valer.</p>`}</section>
${top.length ? `<section><h2>Os melhores ${esc(n)} do servidor</h2><div class="rola"><table class="contas tabela"><thead><tr><th scope="col">Nota</th><th scope="col">Dono</th><th scope="col">Nível</th><th scope="col">Potência</th></tr></thead><tbody>${top.map((x) => `<tr><td><b class="notap">${I(Math.max(1, x.g))}</b></td><td>${esc(x.d || 'não mostrado')}</td><td>${I(x.n)}</td><td>${x.p ? `P${x.p}` : 'não mostrada'}${x.s ? ' shiny' : ''}</td></tr>`).join('')}</tbody></table></div><p class="fraco">Em ${DIA}. A nota soma nível, shiny, potência, qualidade, IVs no lugar e espécie, e passa de 100. <a href="../#ranking?poke=${encodeURIComponent(n)}">Ver todos, com o preço de hoje</a>.</p></section>` : ''}
<section class="outros">${parentes.length ? `<h2>Evoluções e Megas</h2><p class="elos">${parentes.map(elo).join(' ')}</p>` : ''}${mesmoTipo.length ? `<h2>Outros de ${TIPOS[esp.t[0]][0]}</h2><p class="elos">${mesmoTipo.map(elo).join(' ')}</p>` : ''}</section>
</div>`;
  return casca({ titulo: `${n} no PokeIdle: quanto vale e quais IVs importam`, resumo: resumo.length > 300 ? `${resumo.slice(0, 297)}…` : resumo, url: `pokemon/${arquivo.get(e)}`, corpo, migalhas: [['Ranking do PokeIdle', ''], ['Pokémons', 'pokemon/'], [n, `pokemon/${arquivo.get(e)}`]] });
}
const PASTA = path.join(SITE, 'pokemon'); fs.rmSync(PASTA, { recursive: true, force: true }); fs.mkdirSync(PASTA, { recursive: true });
for (const e of ids) fs.writeFileSync(path.join(PASTA, arquivo.get(e)), pagina(e));
const curtoLado = { especial: 'Especial', fisico: 'Físico', misto: 'Os dois', depende: 'Depende' };
const letras = new Map(); for (const e of ids) junta(letras, slug(nomeDe(e))[0].toUpperCase(), e);
fs.writeFileSync(path.join(PASTA, 'index.html'), casca({ titulo: 'Todos os Pokémons do PokeIdle: preço no RMT e IVs que importam', resumo: `${I(ids.length)} Pokémons do pokeidle.io com o preço no RMT, os IVs que cada um usa e os melhores do servidor.`, url: 'pokemon/', migalhas: [['Ranking do PokeIdle', ''], ['Pokémons', 'pokemon/']],
  corpo: `<div class="cab"><h1>Pokémons do PokeIdle</h1><p>Abra um para ver quais IVs ele usa, por quanto ele sai no RMT e quem tem os melhores. Ao lado do nome está o ataque que ele usa.</p></div>\n<div class="abc">${[...letras].sort((a, b) => a[0].localeCompare(b[0])).map(([l, es]) => `<section><h2>${l}</h2><ul>${es.map((e) => `<li><a href="${arquivo.get(e)}">${esc(nomeDe(e))}</a> <small>${curtoLado[ivsQueUsa(e).lado]}</small></li>`).join('')}</ul></section>`).join('')}</div>` }));
const urls = ['', 'pokemon/', ...ids.map((e) => `pokemon/${arquivo.get(e)}`)];
fs.writeFileSync(path.join(SITE, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `<url><loc>${RAIZ}${u}</loc><lastmod>${ISO}</lastmod></url>`).join('\n')}\n</urlset>\n`);
// Os mais vendidos vão para a página inicial, com link
const mais = [...ids].sort((a, b) => (vendE.get(b)?.length ?? 0) - (vendE.get(a)?.length ?? 0)).slice(0, 24).map((e) => `<a href="pokemon/${arquivo.get(e)}">${esc(nomeDe(e))}</a>`).join(' ');
const ini = path.join(SITE, 'index.html'); const h = fs.readFileSync(ini, 'utf8'); fs.writeFileSync(ini, h.replace(/(<!--mais-->)[\s\S]*?(<!--\/mais-->)/, `$1${mais}$2`));
fs.writeFileSync(path.join(SITE, 'paginas.js'), `// Que Pokémons têm página própria. Gerado pelo MRdeck (central/paginas-site.js); não edite à mão.\n'use strict';\nconst TEM_PAGINA = ${JSON.stringify(Object.fromEntries(arquivo))};\n`);
console.log(ids.length, 'páginas; com preço', ids.filter((e) => precos(e).tem).length, '; câmbio', I(CAMBIO));
