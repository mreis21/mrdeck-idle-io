// electron --no-sandbox test/hunt-pagina.js [hunt-page.js antigo] : a página do /hunt com um jogo de mentira.
// Confere que o relatório não mudou (se receber o arquivo antigo) e que o `simular` do comparador dá a mesma conta do relatório.
const assert = require('assert'); const fs = require('fs'); const http = require('http'); const path = require('path');
const { app, BrowserWindow } = require('electron'); const { WebSocketServer } = require('ws');
const H = path.join(__dirname, '../../src/IdleDeck.App/Modules/Hunt');
const at = (name, type, power, category, learnLevel = 1) => ({ name, type, power, category, cooldownMs: 6000 + power * 100, learnLevel });
const criaturas = { creatures: [
  { pokeId: 1, name: 'Heroi', type1: 'BUG', type2: 'GRASS', baseHp: 75, baseAtk: 103, baseDef: 80, baseSpAtk: 70, baseSpDef: 80, baseSpeed: 92, attacks: [at('Folha', 'GRASS', 90, 'PHYSICAL'), at('Mordida', 'BUG', 80, 'PHYSICAL'), at('Raio', 'GRASS', 120, 'SPECIAL', 50)] },
  { pokeId: 2, name: 'Bicho', type1: 'WATER', baseHp: 60, baseAtk: 50, baseDef: 50, baseSpAtk: 50, baseSpDef: 50, baseSpeed: 50, attacks: [at('Jato', 'WATER', 40, 'SPECIAL')] },
  { pokeId: 3, name: 'Pedra', type1: 'ROCK', baseHp: 90, baseAtk: 80, baseDef: 110, baseSpAtk: 40, baseSpDef: 60, baseSpeed: 30, attacks: [at('Pedrada', 'ROCK', 60, 'PHYSICAL')] }] };
const MOD = {
  '/shared/estado-delta.mjs': 'export function criarMescladorDeEstado(){let c={};return (e)=>Object.assign(c,e)}',
  '/hunt-analyser.mjs': 'export const efetividade=(a,b,c)=>{const t={GRASS:{WATER:2,ROCK:2},BUG:{ROCK:.5},WATER:{ROCK:2,GRASS:.5}};return (t[a]?.[b]??1)*(c?(t[a]?.[c]??1):1)};export const bonusLootPct=()=>10;export const multXpPokemon=()=>2;export const multXpTreinador=()=>1;export const MS_ONDA=2600,MAX_MOBS=16,MS_DESLOC_MS=600,CD_MOVIMENTO_MEDIO_MS=2000;',
  '/shared/recompensa-hunt.mjs': 'export const xpPorDerrota=(h,n,e)=>n*n*e.baseHp;export const ouroPorDerrotaHunt=(h,n,e,b)=>n*(1+b/100);',
  '/shared/cooldown-golpes.mjs': 'export const cooldownGolpeComSpeed=(c,b,i)=>c*(1-(b/20*(i??16)/32)/100);',
  '/shared/tm-elemental.mjs': 'export const golpeTmElemental=(t)=>({name:"Z",type:t,power:300,category:"PHYSICAL",cooldownMs:60000});',
  '/shared/bicicletas.mjs': 'export const fatorPassoNaHunt=()=>1;',
  '/shared/outland.mjs': 'export const isEspelhoFantasmaPokeId=()=>false;export const aplicarRemapOutlandLista=()=>{};',
  '/shared/golpes-planilhas.mjs': 'export const aplicarGolpesDasPlanilhas=()=>{};', '/shared/herdar-base-outland.mjs': 'export const herdarBaseOutland=()=>{};',
  '/shared/evolucoes-cruzadas.mjs': 'export const aplicarCadeiasTruncadas=()=>{};export const normalizarEvolveLevel600=()=>{};', '/shared/ajustes-especie-espelho.mjs': 'export const a=1;', '/shared/alias-item.mjs': 'export const a=1;', '/shared/venda-npc-item.mjs': 'export const a=1;',
  '/shared/golpes-especiais.mjs': 'export const injetarGolpesEspeciais=()=>{};', '/shared/megas.mjs': 'export const a=1;',
};
const pk = { id: 7, speciesId: 1, nome: 'Heroi', level: 900, ivs: { hp: 15, atk: 21, def: 18, spAtk: 29, spDef: 20, speed: 2 }, stats: { hp: 2380, atk: 3170, def: 2530, spAtk: 2800, spDef: 2620, speed: 2170 }, maxHp: 28560, tmAoe: false };
const hunt = (slug, nivel, pokeId) => ({ slug, nome: `Hunt ${slug}`, nivel, area: 'kanto', especies: [{ pokeId, pontos: 8 }] });
const welcome = { t: 'welcome', hunts: [hunt('a', 50, 2), hunt('b', 300, 3), hunt('c', 600, 2), hunt('alta', 5000, 2)], tabelaTipos: {}, ampliacaoHunt: 1.5, multHpSelvagem: 5, multDanoSelvagem: 1.8, catalogoBolas: [], itensCompraveis: [],
  estado: { nick: 'eu', level: 1000, activeId: 7, huntSlug: 'b', automation: {}, items: {}, pokemons: [pk] } };
async function rodar(paginaJs) {
  const srv = http.createServer((q, r) => { const u = q.url.split('?')[0]; const tipo = u.endsWith('js') ? 'text/javascript' : u.endsWith('.json') ? 'application/json' : 'text/html';
    const corpo = u === '/' ? '<!doctype html><title>x</title>' : u === '/assets/creatures.json' ? JSON.stringify(criaturas) : u === '/assets/items.json' ? '{"items":[]}' : MOD[u];
    r.writeHead(corpo === undefined ? 404 : 200, { 'content-type': tipo }); r.end(corpo ?? ''); });
  new WebSocketServer({ server: srv }).on('connection', (s) => s.send(JSON.stringify(welcome)));
  await new Promise((k) => srv.listen(0, '127.0.0.1', k));
  const w = new BrowserWindow({ show: false, webPreferences: { backgroundThrottling: false, partition: `p${srv.address().port}` } });
  w.webContents.on('console-message', (e) => { if (e.level === 'error') console.log('console', e.message.slice(0, 200)); });
  await w.loadURL(`http://127.0.0.1:${srv.address().port}/`);
  const js = (s) => w.webContents.executeJavaScript(s);
  await js(`window.recebidas=[]; window.chrome={...window.chrome, webview:{postMessage:(t)=>window.recebidas.push(JSON.parse(t).data)}}; 0`);
  await js(`${fs.readFileSync(path.join(H, 'hunt-engine.js'), 'utf8')}\n${fs.readFileSync(paginaJs, 'utf8')}\n; new WebSocket('ws://' + location.host + '/ws'); 0`);
  let rel = null; for (let i = 0; i < 100 && !rel; i++) { await new Promise((k) => setTimeout(k, 100)); rel = await js(`window.recebidas.find((x) => x.tipo === 'relatorio') ?? null`); }
  if (!rel) console.log(await js('JSON.stringify(window.recebidas).slice(0,1500)'));
  assert(rel, 'relatório do /hunt');
  return { js, rel };
}
app.whenReady().then(async () => {
  try {
    const n = await rodar(path.join(H, 'hunt-page.js')); const limpa = ({ geradoEm, ...r }) => r;
    assert(n.rel.porXp.length >= 3); console.log('ok    relatório do /hunt sai:', n.rel.porXp.map((l) => `${l.nome} ${l.xpPokemonH}`).join(', '));
    const antigo = process.argv.at(-1); if (antigo.endsWith('.js') && antigo !== __filename) { const o = await rodar(antigo); assert.deepEqual(limpa(n.rel), limpa(o.rel)); console.log('ok    igual ao da versão anterior, campo por campo'); }
    const forte = { ...pk, id: undefined, level: 1800, stats: Object.fromEntries(Object.entries(pk.stats).map(([k, v]) => [k, v * 2])), maxHp: pk.maxHp * 2 };
    const s = await n.js(`window.__idleHunt.simular(${JSON.stringify([pk, forte, { speciesId: 999 }])})`);
    assert.equal(s.lista[0].xp[0].xpH, n.rel.porXp.filter((l) => l.liberada)[0].xpPokemonH); assert.equal(s.atual.xpH, n.rel.porXp.find((l) => l.atual).xpPokemonH); assert(s.lista[1].xp[0].xpH > s.lista[0].xp[0].xpH, 'o mais forte rende mais'); assert(s.lista[2].erro); assert(!s.lista[0].xp.some((l) => l.nivel > 1000), 'só hunts liberadas');
    console.log('ok    simular dá a mesma conta do relatório e aceita Pokémon de fora'); app.exit(0);
  } catch (e) { console.log('FALHA', e.stack); app.exit(1); }
});
