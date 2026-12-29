// node montar.js — junta o motor e as telas na pasta Central do programa
const esbuild = require('esbuild');
const fs = require('fs');
const path = require('path');
const DEST = path.join(__dirname, '..', 'src', 'IdleDeck.App', 'Central');
const SRC = path.join(__dirname, 'src');
const ENGINE = ['catalogo/especies.js', 'catalogo/alcances.js', 'catalogo/passivas.js', 'catalogo/pve-power.js', 'js/motor.js', 'js/tabuleiro.js', 'js/melhor-posicao.js', 'deck/units.js'];
const calcos = {
  // relógio num processo à parte: página escondida não atrasa os prazos
  relogio: `(() => { if (typeof window === 'undefined') return; const w = new Worker(URL.createObjectURL(new Blob(["const m=new Map();onmessage=(e)=>{const [a,i,t]=e.data;if(a==='s')m.set(i,setTimeout(()=>{m.delete(i);postMessage(i)},t));else if(a==='i')m.set(i,setInterval(()=>postMessage(i),t));else{clearTimeout(m.get(i));clearInterval(m.get(i));m.delete(i)}}"])));
    let n = 1; const f = new Map(); w.onmessage = (e) => { const x = f.get(e.data); if (!x) return; if (!x.rep) f.delete(e.data); x.fn(); };
    const por = (rep) => (fn, t = 0, ...a) => { const i = n++; f.set(i, { fn: () => fn(...a), rep }); w.postMessage([rep ? 'i' : 's', i, t]); return { id: i, unref() { return this; } }; };
    window.setTimeout = por(false); window.setInterval = por(true); window.clearTimeout = window.clearInterval = (h) => { const i = h?.id; if (i) { f.delete(i); w.postMessage(['c', i]); } }; })();`,
  fs: `const E = require('motor-textos'); const base = (p) => String(p).split('/').pop(); const novo = {};
    module.exports = { readFileSync(p) { const e = Object.keys(E).find((k) => String(p).endsWith('/' + k)); if (e) return E[e]; const a = globalThis.__arquivos ?? {}; const b = base(p); if (!(b in a)) throw new Error('ENOENT ' + b); return a[b]; },
      writeFileSync(p, t) { novo[base(p)] = String(t); }, renameSync(de, para) { const t = novo[base(de)]; delete novo[base(de)]; (globalThis.__arquivos ??= {})[base(para)] = t; window.chrome.webview.postMessage({ para: 'salvar', nome: base(para), texto: t }); } };`,
  path: `const join = (...a) => a.join('/').replace(/\\/+/g, '/'); module.exports = { join, sep: '/' };`,
  os: `module.exports = { cpus: () => Array(navigator.hardwareConcurrency || 2).fill(0) };`,
  vm: `module.exports = { createContext: (c) => c, runInContext: (t, c) => new Function('window', 'self', 'module', t)(c, c, undefined) };`,
  events: `class EventEmitter { on(n, f) { ((this._o ??= {})[n] ??= []).push(f); return this; } off(n, f) { const l = this._o?.[n]; const i = l ? l.indexOf(f) : -1; if (i >= 0) l.splice(i, 1); return this; } emit(n, ...a) { for (const f of [...(this._o?.[n] ?? [])]) f(...a); } removeAllListeners() { this._o = {}; } } module.exports = { EventEmitter };`,
  worker_threads: `const porta = typeof window === 'undefined' ? { on: (_n, f) => { self.onmessage = (e) => f(e.data); }, postMessage: (m) => self.postMessage(m) } : null;
    class W { constructor() { this.w = new Worker('trabalho.js'); } on(n, f) { if (n === 'message') this.w.onmessage = (e) => f(e.data); else if (n === 'error') this.w.onerror = (e) => f(new Error(e.message)); } postMessage(m) { this.w.postMessage(m); } unref() {} terminate() { this.w.terminate(); } } module.exports = { Worker: W, parentPort: porta };`,
};
const plugin = { name: 'calcos', setup(b) {
  b.onResolve({ filter: /^(fs|path|os|vm|events|worker_threads|motor-textos)$/ }, (a) => ({ path: a.path, namespace: 'calco' }));
  b.onLoad({ filter: /.*/, namespace: 'calco' }, (a) => ({ contents: a.path === 'motor-textos' ? `module.exports = ${JSON.stringify(Object.fromEntries(ENGINE.map((f) => [f, fs.readFileSync(path.join(SRC, 'pvp-motor', f), 'utf8')])))};` : calcos[a.path], loader: 'js' }));
} };
(async () => {
  fs.rmSync(DEST, { recursive: true, force: true });
  fs.mkdirSync(DEST, { recursive: true });
  const comum = { bundle: true, format: 'iife', platform: 'browser', target: 'es2022', charset: 'utf8', plugins: [plugin], legalComments: 'none', define: { __dirname: '"/app"' } };
  await esbuild.build({ ...comum, entryPoints: [path.join(SRC, 'motor.js')], outfile: path.join(DEST, 'motor.js'), banner: { js: calcos.relogio } });
  await esbuild.build({ ...comum, entryPoints: [path.join(SRC, 'pvp-trabalho.js')], outfile: path.join(DEST, 'trabalho.js') });
  for (const f of ['tela.html', 'tela.css']) fs.copyFileSync(path.join(SRC, f), path.join(DEST, f));
  // um arquivo só: o programa pode mandar a primeira mensagem antes de um segundo arquivo carregar
  // a coroa, as medalhas e onde ficam a cabeça e o pescoço de cada desenho, medidos dentro do contorno: [largura, altura, meio, topo, pescoço]
  const { desenhoDe } = require('./src/figuras'); const { carregar } = require('./src/motor-pvp'); const FIG = require('./src/figuras-base.json'); const cabecas = {};
  for (const e of carregar().U.SPECIES.values()) { const f = FIG[desenhoDe(e.id, false)] ?? FIG[desenhoDe(e.id, true)]; if (f) cabecas[e.id] = [f[6], f[7], f[8] - f[4], f[9] - f[5], f[10] - f[5]]; }
  const extras = `const ARTE = ${JSON.stringify(require('./src/arte.json'))};\nconst CABECAS = ${JSON.stringify(cabecas)};\n`;
  fs.writeFileSync(path.join(DEST, 'tela.js'), extras + ['tela-base.js', 'tela-cartas.js', 'tela-posicoes.js', 'tela-resumo.js', 'tela-meus.js', 'tela-vale.js', 'tela-mercado.js', 'tela-pvp.js', 'tela-zmove.js', 'tela-ranking.js', 'tela-equipe.js', 'tela-guia.js', 'tela.js'].map((f) => fs.readFileSync(path.join(SRC, f), 'utf8')).join('\n'));
  for (const f of ['SpaceGrotesk-Regular.ttf', 'SpaceGrotesk-Bold.ttf']) fs.copyFileSync(path.join(__dirname, 'fontes', f), path.join(DEST, f));
  fs.copyFileSync(path.join(SRC, 'escuta-pagina.js'), path.join(DEST, 'ponte.js')); // entra na página de cada conta
  fs.writeFileSync(path.join(DEST, 'relogio.js'), 'setInterval(() => postMessage(0), 4000);');
  fs.writeFileSync(path.join(DEST, 'motor.html'), `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self' 'unsafe-eval'; worker-src 'self' blob:"><title>motor</title><script src="motor.js"></script>`);
  for (const f of fs.readdirSync(DEST)) console.log(f, fs.statSync(path.join(DEST, f)).size);
})().catch((e) => { console.error(e.message); process.exit(1); });
