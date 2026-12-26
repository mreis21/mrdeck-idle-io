// electron test/bonus-pagina.js — o script de resgate contra páginas parecidas com o chat da Kick e o da Twitch (o que vi no MRdeck em 26/12)
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { app, BrowserWindow } = require('electron');
const SCRIPT = fs.readFileSync(path.join(__dirname, '../../src/IdleDeck.App/Scripts/live-bonus.js'), 'utf8');
const pagina = (site, op = {}) => `<!doctype html><meta charset=utf-8><style>#chat{height:200px;overflow-y:auto}.painel{max-height:300px;overflow-y:auto}.sim{width:90%}body{font:14px sans-serif;width:400px}button{min-width:20px;min-height:20px}.g{display:grid;grid-template-columns:repeat(3,1fr)}</style>
<div id=chat role=log><div class=msg><button>balbin0</button> resgatou <b>Bônus +15% XP PokeIdle (3h)</b> <span>600</span></div><div class=msg>ana <b>Bônus de +15% Shiny Boost</b> <span>1.000</span></div></div>
<div id=pe>${site === 'kick' ? '<textarea placeholder="Envie uma mensagem"></textarea><button id=pts><svg width=9 height=9></svg><span>SALDO</span></button><button id=kicks><span>0</span></button><button>Chat</button><div style="height:1px;overflow:hidden"><button>Colecionáveis</button><button>Global</button></div>' : '<div class="community-points-summary"><button id=pts>SALDO</button></div><button>Chat</button>'}</div><div id=portal></div><div id=portal2></div>
<script>
const SITE=${JSON.stringify(site)}, OP=${JSON.stringify(op)}; let saldo=OP.saldo; window.gastos=[]; window.proibidos=0;
const fmt=(v)=>SITE==='kick'&&v>=1000?(v/1000).toFixed(1).replace('.',',').replace(',0','')+' mil':v.toLocaleString('pt-BR');
const pts=document.querySelector('#pts'); const poe=()=>{pts.innerHTML=pts.innerHTML.replace(/SALDO|<span>.*<\\/span>|^[\\d.]+$/,SITE==='kick'?'<span>'+fmt(saldo)+'</span>':fmt(saldo));}; poe();
const L=OP.lista??[['Bônus +15% XP PokeIdle',200],['Bônus de +15% Capture Boost',500],['Bônus +15% XP PokeIdle (3h)',600],['Desbloquear emote de sub',450],['Bônus de +15% Shiny Boost',1000],['Bônus +15% XP PokeIdle (5h)',1000],['Bônus de +15% Capture Boost (3h)',1500],['Bônus +15% XP PokeIdle (10h)',2000]];
const portal=document.querySelector('#portal'); const el=(h)=>{const d=document.createElement('div');d.innerHTML=h;return d.firstElementChild;};
let apertou=0; addEventListener('mousedown',()=>{apertou=Date.now();},true); const vale=()=>!OP.soMouse||Date.now()-apertou<800;
function grade(){ document.querySelector('#portal2').replaceChildren(); const p=el('<div class=painel><div><h2>'+(SITE==='kick'?'Pontos do canal':'Power-ups e recompensas')+'</h2><button aria-label=info><svg width=9 height=9></svg></button><button class=x><svg width=9 height=9></svg></button></div></div>'); portal.replaceChildren(p); p.querySelector('.x').onclick=()=>portal.replaceChildren();
  if(SITE==='twitch'){ for(const n of ['Todos','Power-ups','Recompensas']){const b=el('<button>'+n+'</button>');b.onclick=()=>n==='Recompensas'&&mostra(true);p.append(b);} const pu=el('<button><i>Celebração</i><span>100</span></button>'); pu.onclick=()=>window.proibidos++; p.append(pu); }
  const g=el('<div class=g></div>'); p.append(g);
  const mostra=()=>{ g.replaceChildren(...[...L].sort((a,b)=>a[1]-b[1]).map(([t,c])=>{ const d=SITE==='kick'?el('<button><div style="height:40px"><span></span></div><p></p></button>'):el('<div><div><button style="height:40px"><span></span></button></div><p></p></div>'); d.querySelector('span').textContent=c.toLocaleString('pt-BR'); d.querySelector('p').textContent=t; (d.matches('button')?d:d.querySelector('button')).onclick=()=>{ if(vale()) detalhe(t,c); else if(OP.fechaSozinho) portal.replaceChildren(); }; return d; })); };
  if(SITE==='kick'||!OP.soNaAba) setTimeout(mostra,OP.demora??300); }
function detalhe(t,c){ if(!/PokeIdle|Boost/.test(t)) window.proibidos++; const p=portal.firstElementChild; const d=el('<div><button class=v><svg width=9 height=9></svg></button><h2></h2><p>5 horas de +15% de XP (treinador e pokemon) no PokeIdle. As horas acumulam.</p><button class=sim></button></div>'); d.querySelector('h2').textContent=t; const b=d.querySelector('.sim');
  const pode=saldo>=c; b.disabled=!pode; b.textContent=SITE==='kick'?(pode?(OP.rotulo??'Resgatar'):((c-saldo)/1000)+' mil pontos a serem atingidos'):(pode?'Resgatar '+c.toLocaleString('pt-BR'):c.toLocaleString('pt-BR')+' Saldo necessário');
  const vai=()=>{ window.gastos.push([t,c]); saldo-=c; poe(); if(!OP.ficaNoDetalhe) grade(); };
  b.onclick=()=>{ if(OP.pergunta){ const k=el('<button>Confirmar</button>'); k.onclick=vai; d.append(k);} else vai(); };
  if(OP.trocaLugar){ portal.replaceChildren(); const q=el('<section></section>'); q.append(d); document.querySelector('#portal2').replaceChildren(q); d.insertBefore(el('<div>'+c.toLocaleString('pt-BR')+'</div>'),b); if(OP.aviso){ b.disabled=true; d.append(el('<p>'+OP.aviso+'</p>')); } return; }
  d.insertBefore(el('<div>'+c.toLocaleString('pt-BR')+'</div>'),b); if(OP.aviso&&(!OP.avisoEm||OP.avisoEm===t)){ b.disabled=true; b.textContent='Resgatar'; d.insertBefore(el('<p>'+OP.aviso+'</p>'),b); }
  p.replaceChildren(d); }
pts.onclick=()=>!vale()?0:portal.firstElementChild?portal.replaceChildren():grade(); const ks=document.querySelector('#kicks'); if(ks) ks.onclick=()=>{window.abriuKicks=1;};
setInterval(()=>{const m=el('<div class=msg><button>x</button> resgatou <b>Bônus +15% XP PokeIdle (10h)</b> <span>2.000</span></div>');document.querySelector('#chat').append(m);},400);
</script>`;
(async () => {
  await app.whenReady();
  const w = new BrowserWindow({ show: false, width: 420, height: 760 });
  let mouse = true; w.webContents.debugger.attach('1.3');
  const clique = async (m) => { for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await w.webContents.debugger.sendCommand('Input.dispatchMouseEvent', { type, x: m.x, y: m.y, button: type === 'mouseMoved' ? 'none' : 'left', clickCount: type === 'mouseMoved' ? 0 : 1 }); await w.webContents.executeJavaScript(`window.__mrBonus.mouseFeito = ${m.n}; 0`); };
  const roda = async (site, op, tipo, extra = {}) => {
    await w.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(pagina(site, op))}`);
    await w.webContents.executeJavaScript(`(${SCRIPT})(${JSON.stringify({ site, tipo, saldo: extra.saldo ?? op.saldo, ...extra })})`);
    let feito = 0;
    for (let i = 0; i < 400; i++) { const r = await w.webContents.executeJavaScript('window.__mrBonus'); if (mouse && r.mouse && r.mouse.n > feito) { feito = r.mouse.n; await clique(r.mouse); } if (r.fim) return { ...r, gastos: await w.webContents.executeJavaScript('window.gastos'), proibidos: await w.webContents.executeJavaScript('window.proibidos') }; await new Promise((k) => setTimeout(k, 200)); }
    throw new Error('não terminou');
  };
  let n = 0; const ok = (t) => { n++; console.log('ok   ', t); };
  try {
    let r = await roda('kick', { saldo: 1300 }, 'xp'); assert.deepEqual(r.gastos, [['Bônus +15% XP PokeIdle (5h)', 1000]], JSON.stringify(r)); assert.equal(r.motivo, 'confirmou'); assert.equal(r.lista.length, 7); ok('Kick: XP mais longo que o saldo paga, uma vez só, com "1,3 mil" no botão');
    r = await roda('kick', { saldo: 1300, rotulo: 'Desbloquear por 500' }, 'captura'); assert.deepEqual(r.gastos, [['Bônus de +15% Capture Boost', 500]], JSON.stringify(r)); ok('Kick: captura, com outro texto no botão');
    r = await roda('kick', { saldo: 900 }, 'shiny'); assert.deepEqual(r.gastos, []); assert.equal(r.motivo, 'falta-saldo'); ok('Kick: sem saldo não clica');
    r = await roda('kick', { saldo: 300, ficaNoDetalhe: true }, 'xp'); assert.equal(r.gastos.length, 1, JSON.stringify(r)); ok('Kick: se a tela continua nos detalhes, não aperta de novo');
    r = await roda('kick', { saldo: 300, pergunta: true }, 'xp'); assert.deepEqual(r.gastos, [['Bônus +15% XP PokeIdle', 200]], JSON.stringify(r)); ok('Kick: responde a uma segunda confirmação');
    r = await roda('kick', { saldo: 200 }, 'xp', { saldo: 260 }); assert.equal(r.gastos.length, 1); ok('Kick: saldo um pouco diferente do lido');
    r = await roda('kick', { saldo: 1300, demora: 6000, soMouse: true, trocaLugar: true }, 'xp'); assert.deepEqual(r.gastos, [['Bônus +15% XP PokeIdle (5h)', 1000]], JSON.stringify(r)); ok('Kick: lista que demora, botão que só atende o mouse e detalhes que abrem em outro lugar da página');
    r = await roda('kick', { saldo: 1300, soMouse: true, fechaSozinho: true }, 'shiny'); assert.deepEqual(r.gastos, [['Bônus de +15% Shiny Boost', 1000]], JSON.stringify(r)); ok('Kick: menu que fecha com clique seco');
    mouse = false; r = await roda('kick', { saldo: 700, trocaLugar: true }, 'xp'); assert.deepEqual(r.gastos, [['Bônus +15% XP PokeIdle (3h)', 600]], JSON.stringify(r)); mouse = true; ok('Kick: sem o mouse do programa, segue com o clique da página');
    r = await roda('kick', { saldo: 700, trocaLugar: true, rotulo: 'Pegar agora' }, 'xp'); assert.equal(r.gastos.length, 1, JSON.stringify(r)); ok('Kick: botão largo com um texto que não conheço');
    r = await roda('kick', { saldo: 700, trocaLugar: true, aviso: 'Recompensa temporariamente indisponível. Volte mais tarde.' }, 'xp'); assert.equal(r.motivo, 'indisponivel', JSON.stringify(r)); assert.deepEqual(r.gastos, []); ok('Kick: recompensa em espera não é erro');
    r = await roda('twitch', { saldo: 720, aviso: 'Você só pode resgatar esta recompensa durante uma transmissão.' }, 'xp'); assert.equal(r.motivo, 'so-ao-vivo', JSON.stringify(r)); ok('Twitch: canal que só aceita resgate ao vivo');
    r = await roda('twitch', { saldo: 1670, aviso: 'Recompensa temporariamente indisponível. Volte mais tarde.', avisoEm: 'Bônus +15% XP PokeIdle (5h)' }, 'xp'); assert.equal(r.motivo, 'indisponivel'); assert.equal(r.escolhida.custo, 1000);
    r = await roda('twitch', { saldo: 1670, aviso: 'Recompensa temporariamente indisponível. Volte mais tarde.', avisoEm: 'Bônus +15% XP PokeIdle (5h)' }, 'xp', { evitar: ['Bônus +15% XP PokeIdle (5h)'] }); assert.deepEqual(r.gastos, [['Bônus +15% XP PokeIdle (3h)', 600]], JSON.stringify(r)); ok('Twitch: a mais longa em espera, pega a seguinte');
    r = await roda('twitch', { saldo: 1670, soNaAba: true }, 'xp'); assert.deepEqual(r.gastos, [['Bônus +15% XP PokeIdle (5h)', 1000]], JSON.stringify(r)); assert.equal(r.proibidos, 0); ok('Twitch: pela aba Recompensas, sem tocar em Power-ups');
    r = await roda('twitch', { saldo: 1670 }, 'shiny'); assert.deepEqual(r.gastos, [['Bônus de +15% Shiny Boost', 1000]], JSON.stringify(r)); ok('Twitch: shiny');
    r = await roda('twitch', { saldo: 5000, lista: [['Beba água', 100], ['Escolher música', 500], ['Emote', 200]] }, 'xp'); assert.equal(r.motivo, 'sem-bonus'); assert.deepEqual(r.gastos, []); assert.equal(r.proibidos, 0); ok('Twitch: canal sem bônus do PokeIdle, mesmo com o chat cheio deles, não toca em nada');
    r = await roda('twitch', { saldo: 1670 }, 'xp', { soOlhar: true }); assert.deepEqual(r.gastos, []); assert.equal(r.motivo, 'olhou'); assert.equal(r.lista.length, 7); ok('só olhar: lê a lista e não gasta');
    console.log(`${n} passaram`); app.exit(0);
  } catch (e) { console.log('FALHA', e.message); app.exit(1); }
})();
