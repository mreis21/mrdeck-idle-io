// Imita a parte do BookIdle (WebView2) que as páginas usam: window.chrome.webview
const { ipcRenderer } = require('electron');
const fs = require('fs');
const alvo = new EventTarget();
let aberto = false; const antes = [];
const wv = { postMessage: (m) => ipcRenderer.send('wv', typeof m === 'string' ? m : JSON.stringify(m)), addEventListener: (n, f) => { alvo.addEventListener(n, f); aberto = true; for (const x of antes.splice(0)) wv.__chega(x); }, __chega: (d) => { const e = new Event('message'); e.data = d; alvo.dispatchEvent(e); } };
ipcRenderer.on('wv', (_e, json) => { const d = JSON.parse(json); if (aberto) wv.__chega(d); else antes.push(d); });
window.chrome = Object.assign(window.chrome ?? {}, { webview: wv });
window.__erros = []; window.addEventListener('error', (e) => window.__erros.push(e.message));
if (process.argv.includes('--rapido')) window.__rapido = true;
for (const a of process.argv) if (a.startsWith('--injeta=')) for (const f of a.slice(9).split(',')) (0, eval)(fs.readFileSync(f, 'utf8'));
