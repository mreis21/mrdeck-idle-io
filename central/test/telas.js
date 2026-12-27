// electron --no-sandbox test/telas.js : o motor e as telas de verdade, com o papel do programa do Windows feito aqui.
// DADOS=pasta com arquivos guardados (opcional); FOTOS=pasta para salvar as imagens; ROTEIRO=arquivo com os passos.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { app, BrowserWindow, ipcMain, session } = require('electron');
const PASTA = path.join(__dirname, '../../src/Central');
const MIME = { html: 'text/html', js: 'text/javascript', css: 'text/css', ttf: 'font/ttf', png: 'image/png' };
const dorme = (ms) => new Promise((r) => setTimeout(r, ms));
let passos = 0;
const ok = (nome) => { passos++; console.log('ok   ', nome); };
async function ate(fn, ms, oque) { const t = Date.now(); let v; while (Date.now() - t < ms) { v = await fn(); if (v) return v; await dorme(80); } throw new Error(`não aconteceu: ${oque}`); }
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.on('window-all-closed', () => {}); // reabrir fecha as duas janelas por um instante
(async () => {
  await app.whenReady();
  const s = session.fromPartition('mrdeck');
  const fora = [];
  s.webRequest.onBeforeRequest((d, cb) => { if (!d.url.startsWith('https://central.mrdeck/') && !d.url.startsWith('blob:') && !d.url.startsWith('data:') && !d.url.startsWith('devtools:')) { fora.push(d.url); cb({ cancel: true }); } else cb({}); });
  s.protocol.handle('https', (q) => { const f = path.join(PASTA, new URL(q.url).pathname); return fs.existsSync(f) ? new Response(fs.readFileSync(f), { headers: { 'content-type': MIME[f.split('.').pop()] } }) : new Response('', { status: 404 }); });
  s.setPermissionRequestHandler((_w, _p, cb) => cb(true));
  const arquivos = {};
  if (process.env.DADOS) for (const f of fs.readdirSync(process.env.DADOS)) if (/\.(json|txt)$/.test(f)) arquivos[f] = fs.readFileSync(path.join(process.env.DADOS, f), 'utf8');
  const janela = (w, h) => new BrowserWindow({ show: false, width: w, height: h, useContentSize: true, webPreferences: { partition: 'mrdeck', preload: path.join(__dirname, 'host-preload.js'), contextIsolation: false, nodeIntegration: false, sandbox: false, backgroundThrottling: false } });
  const erros = []; const programa = []; let motor; let tela;
  ipcMain.on('wv', (e, json) => {
    const m = JSON.parse(json);
    if (motor && e.sender === motor.webContents) {
      if (m.para === 'pronto') motor.webContents.send('wv', JSON.stringify({ de: 'inicio', arquivos: { ...arquivos } }));
      else if (m.para === 'salvar') { assert(/^[a-z0-9-]{1,40}\.(json|txt)$/.test(m.nome), m.nome); arquivos[m.nome] = m.texto; }
      else if (m.para === 'tela') { if (m.dados.erro) console.log('     resposta com erro:', m.dados.erro); tela?.webContents.send('wv', JSON.stringify(m.dados)); }
      else if (m.para === 'erro') { erros.push(m.texto); console.log('ERRO DO MOTOR', m.texto); }
      else throw new Error(`mensagem que o programa não conhece: ${m.para}`);
    } else if (tela && e.sender === tela.webContents) { if (m.programa) programa.push(m); else motor.webContents.send('wv', JSON.stringify({ de: 'tela', m })); }
  });
  const abrirMotor = async () => { motor = janela(220, 160); motor.webContents.on('console-message', (e) => { if (e.level === 'error') console.log('motor:', e.message); }); await motor.loadURL('https://central.mrdeck/motor.html'); };
  const abrirTela = async (h = '') => { tela = janela(Number(process.env.LARGURA) || 1366, Number(process.env.ALTURA) || 728); tela.webContents.on('console-message', (e) => { if (e.level === 'error') console.log('tela:', e.message); }); await tela.loadURL(`https://central.mrdeck/tela.html${h}`); };
  const T = (js) => tela.webContents.executeJavaScript(js);
  const texto = () => T('document.querySelector("#corpo").innerText');
  const clicar = (t, dentro = '#corpo') => T(`(() => { const b = [...document.querySelectorAll('${dentro} button, ${dentro} label.tarefa')].find((x) => !x.disabled && x.textContent.trim().startsWith(${JSON.stringify(t)})); if (!b) return false; b.click(); return true; })()`);
  const foto = async (nome) => { if (!process.env.FOTOS) return; await dorme(450); fs.writeFileSync(path.join(process.env.FOTOS, `${nome}.png`), (await tela.webContents.capturePage()).toPNG()); const o = await T('Math.max(document.documentElement.scrollWidth - innerWidth, document.querySelector("#corpo").scrollWidth - document.querySelector("#corpo").clientWidth)'); if (o > 1) console.log('     SOBRA de largura em', nome, o); };
  const inteira = async (nome) => { if (!process.env.FOTOS) return; const [w, h] = tela.getContentSize(); const alt = await T('document.querySelector("#corpo").scrollHeight + 60'); tela.setContentSize(w, Math.min(5000, Math.max(h, alt))); await foto(nome); tela.setContentSize(w, h); await dorme(150); };
  const ir = async (p, s2) => { await T(`irPara(${JSON.stringify(p)}, ${JSON.stringify(s2 ?? null)}); 0`); await dorme(500); };
  try {
    await abrirMotor(); await abrirTela();
    await ate(async () => !/^\s*Abrindo/.test(await texto()), 40000, 'abrir');
    await require(path.resolve(process.env.ROTEIRO ?? path.join(__dirname, 'roteiro.js')))({ T, texto, clicar, foto, inteira, ir, ok, ate, dorme, arquivos, programa, tamanho: async (w, h) => { tela.setContentSize(w, h); await dorme(300); }, reabrir: async () => { tela.destroy(); motor.destroy(); await dorme(200); await abrirMotor(); await abrirTela(); await ate(async () => !/^\s*Abrindo/.test(await texto()), 40000, 'reabrir'); } });
    assert.deepEqual(erros, []); assert.deepEqual(await T('window.__erros'), []); assert.deepEqual(fora, [], 'nada sai do programa');
    console.log(`${passos} passos passaram`); app.exit(0);
  } catch (err) { console.log('FALHA', err.stack.split('\n').slice(0, 5).join('\n')); try { console.log((await texto()).slice(0, 1500)); console.log(await T('JSON.stringify(window.__erros)')); await foto('falha'); } catch { /* sem tela */ } app.exit(1); }
})();
