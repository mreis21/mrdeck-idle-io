// O favorito "Atualizar RMT". Ele roda na aba do jogo de quem clicar, só faz a consulta que a vitrine do RMT já faz (página por página, com
// pausa) e entrega a lista para este site, no navegador da própria pessoa. Não compra, não anuncia, não joga e não lê conta, senha nem chat.
// O texto inteiro vai dentro do favorito: nada é baixado de fora depois.
function lerNoJogo(SITE) {
  'use strict';
  if (location.hostname !== 'pokeidle.io') { alert('Abra o pokeidle.io, entre no jogo e clique neste favorito lá.'); return; }
  if (window.__mrRmt) return; window.__mrRmt = true;
  const origem = new URL(SITE).origin; const aba = window.open(SITE + '#aovivo', 'mrdeck-ranking'); const lotes = []; let enviados = 0; let ouvindo = false; let ws = null; let pag = 0; let prazo = 0;
  const caixa = document.createElement('div'); caixa.style.cssText = 'position:fixed;left:50%;top:16px;transform:translateX(-50%);z-index:2147483647;background:#2b151e;color:#fdf3e7;border:2px solid #ffd25a;padding:12px 16px;font:600 15px/1.4 system-ui,sans-serif;max-width:90vw;box-shadow:0 6px 0 #10070b';
  const texto = document.createElement('span'); caixa.append(texto); document.body.append(caixa); const diz = (t) => { texto.textContent = t; };
  const P = WebSocket.prototype; const envia = P.send;
  const entrega = () => { if (!ouvindo || !aba) return; while (enviados < lotes.length) aba.postMessage(lotes[enviados++], origem); };
  const recado = (e) => { if (e.origin === origem && e.data === 'mrdeck-oi') { ouvindo = true; entrega(); } };
  window.addEventListener('message', recado);
  const fim = (t, erro) => {
    clearTimeout(prazo); P.send = envia; if (ws) ws.removeEventListener('message', ouve); lotes.push({ mrdeck: 'fim', erro: !!erro }); entrega(); diz(t);
    const linhas = lotes.flatMap((l) => l.linhas || []);
    setTimeout(() => {
      if (enviados < lotes.length && linhas.length) { // o navegador não deixou uma aba falar com a outra: vai pela área de transferência
        diz('Preços lidos. Clique em Copiar e cole no site. '); const b = document.createElement('button'); b.textContent = 'Copiar'; b.style.cssText = 'margin-left:10px;padding:4px 12px;font:inherit'; caixa.append(b);
        b.onclick = () => navigator.clipboard.writeText(JSON.stringify({ mrdeck: 'tudo', linhas })).then(() => { diz('Copiado. Volte ao site e clique em Colar preços.'); b.remove(); setTimeout(sai, 6000); });
      } else setTimeout(sai, 4000);
    }, 4000);
  };
  const sai = () => { caixa.remove(); window.removeEventListener('message', recado); window.__mrRmt = false; };
  const pede = () => {
    const m = document.querySelector('#modal .modal-caixa'); if (m && m.dataset.modal === 'community' && m.offsetParent !== null) { diz('Feche a janela do RMT para eu ler a lista.'); prazo = setTimeout(pede, 2000); return; }
    diz('Lendo o RMT, página ' + (pag + 1) + '…');
    const q = { t: 'market.listar', tipo: 'pokemon', moeda: '', busca: '', ordem: 'recentes', criterios: ['nivel'], elementos: [], tiposUnidos: false, categoria: '', soShiny: false, soP5: false, soMega: false, soLendario: false, soTmElemental: false, soTmAoe: false, semOutland: false, pagina: pag, especieId: 0 };
    for (const k of ['nivel', 'potencia', 'qualidade', 'nota', 'bst', 'preco']) q[k + 'Min'] = q[k + 'Max'] = '';
    envia.call(ws, JSON.stringify(q)); prazo = setTimeout(() => fim('O jogo não respondeu. Tente de novo daqui a pouco.', true), 12000);
  };
  function ouve(e) {
    if (typeof e.data !== 'string' || !e.data.startsWith('{"t":"market"')) return; let m; try { m = JSON.parse(e.data); } catch { return; }
    if (m.aba !== 'vitrine' || (Number(m.pagina) || 0) !== pag) return; clearTimeout(prazo); const l = Array.isArray(m.linhas) ? m.linhas : [];
    lotes.push({ mrdeck: 'rmt', pagina: pag, total: Number(m.total) || 0, linhas: l.filter((x) => x && x.ficha).map((x) => { const f = x.ficha; const v = f.ivs || {}; return { e: f.speciesId, d: x.dono || x.vendedor || x.nick, n: f.level, o: f.nota, p: f.potencia, s: f.shiny ? 1 : 0, q: f.quality, r: f.refinoTotal, w: f.poder, z: f.tmElemental ? 1 : 0, i: [v.hp, v.atk, v.def, v.spAtk, v.spDef, v.speed], a: [x.moeda === 'orb' ? 1 : 0, x.preco] }; }) });
    entrega(); pag++; const cada = Number(m.porPagina) || 24;
    if (!l.length || pag * cada >= (Number(m.total) || 0) || pag >= 60) fim('Pronto. Os preços estão no site.'); else prazo = setTimeout(pede, 1300);
  }
  diz('Esperando o jogo… se demorar, clique em qualquer lugar dele.');
  P.send = function (d) { if (!ws && String(this.url).includes(location.host)) { ws = this; P.send = envia; ws.addEventListener('message', ouve); clearTimeout(prazo); prazo = setTimeout(pede, 300); } return envia.apply(this, arguments); };
  prazo = setTimeout(() => fim('Não achei a conexão do jogo. Entre na sua conta e tente de novo.', true), 60000);
}
