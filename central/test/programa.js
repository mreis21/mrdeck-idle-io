// electron --no-sandbox test/programa.js : o motor, as páginas e a escuta de verdade, num programa de mentira contra um jogo de mentira.
// DADOS=pasta com arquivos guardados (opcional); SNIPER=json com as regras antigas; FOTOS=pasta das imagens; ROTEIRO=arquivo com os passos.
const assert = require('assert'); const fs = require('fs'); const path = require('path');
const { app, BrowserWindow, ipcMain, session } = require('electron');
const { Mundo, servir } = require('./jogo-falso');
const PASTA = path.join(__dirname, '../../src/IdleDeck.App/Central');
const MIME = { html: 'text/html', js: 'text/javascript', css: 'text/css', ttf: 'font/ttf' };
const dorme = (ms) => new Promise((r) => setTimeout(r, ms));
let passos = 0; const ok = (nome) => { passos++; console.log('ok   ', nome); };
async function ate(fn, ms, oque) { const t = Date.now(); let v; while (Date.now() - t < ms) { v = await fn(); if (v) return v; await dorme(80); } throw new Error(`não aconteceu: ${oque}`); }
app.commandLine.appendSwitch('disable-renderer-backgrounding'); app.on('window-all-closed', () => {});
process.on('unhandledRejection', (e) => { console.log('FALHA', e?.stack ?? e); app.exit(1); });
(async () => {
  await app.whenReady();
  const roteiro = require(path.resolve(process.env.ROTEIRO ?? path.join(__dirname, 'roteiro.js')));
  const mundo = new Mundo({ nomesSoNoArquivo: true, gemas: 6 }); roteiro.preparar?.(mundo);
  const srv = await servir(mundo);
  const s = session.fromPartition('central'); const fora = [];
  s.webRequest.onBeforeRequest((d, cb) => { if (!/^(https:\/\/central\.bookidle\/|blob:|data:|devtools:)/.test(d.url)) { fora.push(d.url); cb({ cancel: true }); } else cb({}); });
  s.protocol.handle('https', (q) => { const f = path.join(PASTA, new URL(q.url).pathname); return fs.existsSync(f) ? new Response(fs.readFileSync(f), { headers: { 'content-type': MIME[f.split('.').pop()] } }) : new Response('', { status: 404 }); });
  s.setPermissionRequestHandler((_w, _p, cb) => cb(true));
  const arquivos = {}; if (process.env.DADOS) for (const f of fs.readdirSync(process.env.DADOS)) if (/\.(json|txt)$/.test(f)) arquivos[f] = fs.readFileSync(path.join(process.env.DADOS, f), 'utf8');
  const janela = (part, w, h, args = []) => new BrowserWindow({ show: false, width: w, height: h, useContentSize: true, webPreferences: { partition: part, preload: path.join(__dirname, 'host-preload.js'), contextIsolation: false, nodeIntegration: false, sandbox: false, backgroundThrottling: false, additionalArguments: args } });
  const NOMES = process.env.NOMES?.split(',') ?? ['Treinador1', 'Treinador2', 'Treinador3', 'Treinador4'];
  const listaContas = () => NOMES.map((nome, i) => ({ id: i + 1, nome, perfil: `conta${i + 1}` }));
  const envios = []; const pedidosSite = []; const erros = []; const avisos = []; const pedidosDePagina = []; const jogos = []; const telas = new Map(); let motor; let pronto = false; let resumo = null; let seq = 0;
  const paraMotor = (o) => motor?.webContents.send('wv', JSON.stringify(o));
  ipcMain.on('wv', (e, json) => {
    const m = JSON.parse(json); const i = jogos.findIndex((j) => j.webContents === e.sender);
    if (i >= 0) { assert.equal(m.module, 'central'); if (pronto) paraMotor({ de: 'conta', id: i + 1, m: m.data }); return; }
    if (motor && e.sender === motor.webContents) {
      if (m.para === 'pronto') { pronto = true; paraMotor({ de: 'inicio', arquivos: { ...arquivos }, contas: listaContas(), sniper: process.env.SNIPER ? JSON.parse(fs.readFileSync(process.env.SNIPER, 'utf8')).sniper : [] }); paraMotor({ de: 'contas', contas: listaContas() }); for (const j of jogos) j.webContents.executeJavaScript('window.__mrEscuta && window.__mrEscuta.repetir()'); } else if (m.para === 'conta') { pedidosDePagina.push(JSON.parse(m.texto)); jogos[m.id - 1].webContents.executeJavaScript(`window.__mrEscuta.perguntar(${JSON.stringify(m.texto)}); 0`); } else if (m.para === 'site') { envios.push({ ...JSON.parse(m.texto), resto: JSON.parse(m.todos), ...(m.pvp ? { pvp: Object.fromEntries(Object.entries(m.pvp).map(([k, v]) => [k, JSON.parse(v)])) } : {}) }); setTimeout(() => paraMotor({ de: 'site', ligado: true, resultado: { erro: null } }), 200); } else if (m.para === 'salvar') { assert(/^[a-z0-9-]{1,40}\.(json|txt)$/.test(m.nome), m.nome); arquivos[m.nome] = m.texto; } else if (m.para === 'tela') { if (m.dados.erro) console.log('     resposta com erro:', m.dados.erro); telas.get(m.tela)?.webContents.send('wv', JSON.stringify(m.dados)); } else if (m.para === 'aviso') avisos.push(m.texto); else if (m.para === 'resumo') resumo = m; else if (m.para === 'erro') { erros.push(m.texto); console.log('ERRO DO MOTOR', m.texto); } else throw new Error(`mensagem que o programa não conhece: ${m.para}`);
      return;
    }
    for (const [id, t] of telas) if (t.webContents === e.sender) { if (m.programa === 'site') { pedidosSite.push(m.pagina); if (m.pagina === 'ligar') paraMotor({ de: 'site', ligado: true }); return; } if (m.programa) { assert.equal(m.programa, 'aba'); pedidoAba = m; abrir(m.pagina, m.sub); } else paraMotor({ de: 'tela', tela: id, m }); }
  });
  let alvo = null; let pedidoAba = null;
  const abrirMotor = async () => { pronto = false; motor = janela('central', 220, 160, ['--rapido']); motor.webContents.on('console-message', (e) => { if (e.level === 'error') console.log('motor:', e.message); }); await motor.loadURL('https://central.bookidle/motor.html'); };
  const L = Number(process.env.LARGURA) || 1366; const A = Number(process.env.ALTURA) || 700;
  const porPagina = new Map();
  async function abrir(pag, sub = '') {
    if (!porPagina.has(pag)) { const t = janela('central', L, A); const id = ++seq; porPagina.set(pag, t); telas.set(id, t); t.webContents.on('console-message', (e) => { if (e.level === 'error') console.log('tela:', e.message); }); await t.loadURL(`https://central.bookidle/tela.html?fundo=1C0E14#${pag}${sub ? `/${sub}` : ''}`); alvo = t; } else { alvo = porPagina.get(pag); if (sub) alvo.webContents.send('wv', JSON.stringify({ canal: 'ir', sub })); }
    await dorme(500);
  }
  const T = (js) => alvo.webContents.executeJavaScript(js);
  const texto = () => T('document.querySelector("#corpo").innerText');
  const clicar = (t, dentro = 'body') => T(`(() => { const b = [...document.querySelectorAll('${dentro} button, ${dentro} summary')].find((x) => !x.disabled && x.textContent.trim().startsWith(${JSON.stringify(t)})); if (!b) return false; b.click(); return true; })()`);
  const foto = async (nome) => { if (!process.env.FOTOS) return; await dorme(500); await alvo.webContents.capturePage(); await dorme(150); fs.writeFileSync(path.join(process.env.FOTOS, `${nome}.png`), (await alvo.webContents.capturePage()).toPNG()); const o = await T('Math.max(document.documentElement.scrollWidth - innerWidth, document.querySelector("#corpo").scrollWidth - document.querySelector("#corpo").clientWidth)'); if (o > 1) console.log(`SOBRA ${o}px de largura em ${nome}`); };
  const inteira = async (nome) => { if (!process.env.FOTOS) return; const [w, h] = alvo.getContentSize(); const alt = await T('document.querySelector("#corpo").scrollHeight + 70'); alvo.setContentSize(w, Math.min(4200, Math.max(h, alt))); await foto(nome); alvo.setContentSize(w, h); await dorme(150); };
  try {
    for (let i = 0; i < NOMES.length; i++) {
      const j = janela(`persist:x${i}`, 600, 400); jogos.push(j); await j.loadURL('about:blank'); j.webContents.debugger.attach('1.3'); await j.webContents.debugger.sendCommand('Page.enable');
      await j.webContents.debugger.sendCommand('Page.addScriptToEvaluateOnNewDocument', { source: fs.readFileSync(path.join(PASTA, 'ponte.js'), 'utf8') });
      await j.webContents.debugger.sendCommand('Page.addScriptToEvaluateOnNewDocument', { source: `const EVO = ${JSON.stringify(mundo.evolucoes ?? {})}; window.__idleHunt = { evolucoes: async (l) => Object.fromEntries(l.map((x) => [x, EVO[x] ?? []])), bonecos: async (l) => Object.fromEntries(l.map((x) => [x.id + (x.shiny ? 's' : ''), null])) };` });
      await j.loadURL(`http://127.0.0.1:${srv.porta}/`); await dorme(150);
    }
    await ate(() => mundo.contas.length === NOMES.length, 9000, 'as contas entrarem no jogo'); roteiro.depois?.(mundo);
    const antes = mundo.pedidos.length;
    await abrirMotor(); await ate(() => resumo && /contas ligadas|vale/.test(resumo.mercado), 20000, 'o motor achar as contas');
    await roteiro({ envios, pedidosSite, mundo, T, texto, clicar, foto, inteira, abrir, ok, ate, dorme, arquivos, avisos, erros, pedidosDePagina, resumo: () => resumo, aba: () => pedidoAba, jogo: (n, js) => jogos[n - 1].webContents.executeJavaScript(js), antes, tamanho: async (w, h) => { alvo.setContentSize(w, h); await dorme(250); },
      reabrirMotor: async () => { motor.destroy(); motor = null; await abrirMotor(); await dorme(1500); } });
    assert.deepEqual(erros, []); for (const t of telas.values()) assert.deepEqual(await t.webContents.executeJavaScript('window.__erros'), []); assert.deepEqual(fora, [], 'nada sai do programa');
    console.log(`${passos} passos passaram`); app.exit(0);
  } catch (err) { console.log('FALHA', err.stack.split('\n').slice(0, 5).join('\n')); try { console.log((await texto()).slice(0, 1500)); console.log(await T('JSON.stringify(window.__erros)')); await foto('falha'); } catch { /* sem tela */ } app.exit(1); }
})();
