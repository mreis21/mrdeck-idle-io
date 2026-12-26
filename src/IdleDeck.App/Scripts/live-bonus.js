// Resgata um bônus do PokeIdle no menu de pontos da própria página do canal (Twitch ou Kick), com o login da conta.
// Faz o que a pessoa faria: abre o menu, escolhe a recompensa e confirma, uma vez só. Só mexe em recompensas do PokeIdle
// (XP PokeIdle, Capture Boost, Shiny Boost): nunca em Power-ups, bits, assinaturas ou outras recompensas do canal.
// O resultado fica em window.__mrBonus; quem diz se deu certo é o saldo, que o programa confere depois.
(pedido) => {
  const r = { fim: false, passo: 'abrindo', motivo: '', lista: [], escolhida: null, clicou: false, tela: '', mouse: null, mouseFeito: 0, trilha: [] };
  window.__mrBonus = r;
  const TIPOS = [['xp', /XP\s*Pok[eé]\s*Idle/i], ['captura', /Capture\s*Boost/i], ['shiny', /Shiny\s*Boost/i]];
  const tipoDe = (t) => (t.length <= 80 ? TIPOS.find(([, re]) => re.test(t))?.[0] ?? null : null);
  const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));
  const limpo = (t) => String(t ?? '').replace(/\s+/g, ' ').trim();
  const visivel = (el) => { const b = el.getBoundingClientRect(); return b.width > 0 && b.height > 0 && getComputedStyle(el).visibility !== 'hidden'; };
  const numero = (t) => {
    const m = /^([\d.,\s]*\d)\s*(mil|mi|k|m)?$/i.exec(limpo(t));
    if (!m) return null;
    const s = m[1].replace(/\s/g, '');
    if (m[2]) return Math.round(parseFloat(s.replace(',', '.')) * (/^mi?$/i.test(m[2]) ? 1e6 : 1e3));
    return parseInt(s.replace(/[.,]/g, ''), 10);
  };
  const folhas = (raiz) => {
    const out = [];
    const w = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT);
    while (w.nextNode()) { const t = limpo(w.currentNode.nodeValue); if (t && w.currentNode.parentElement) out.push({ el: w.currentNode.parentElement, t }); }
    return out;
  };
  const botoes = (raiz) => [...raiz.querySelectorAll('button, [role="button"]')].filter(visivel);
  const desligado = (b) => b.disabled || b.getAttribute('aria-disabled') === 'true';
  async function ate(fn, ms) { const fim = Date.now() + ms; for (;;) { const v = fn(); if (v) return v; if (Date.now() > fim) return null; await espera(250); } }

  // Cada recompensa do menu: o menor pedaço da tela com um título do PokeIdle e um preço
  function cartoes(raiz) {
    const out = [];
    for (const f of folhas(raiz)) {
      const tipo = tipoDe(f.t);
      if (!tipo) continue;
      let a = f.el;
      for (let i = 0; i < 8 && a && raiz.contains(a); i++, a = a.parentElement) {
        const l = folhas(a);
        if (l.filter((x) => tipoDe(x.t)).length > 1) break;
        const custo = l.map((x) => numero(x.t)).find((v) => v > 0);
        if (!custo) continue;
        const fora = a.closest('button, [role="button"]');
        const alvo = fora && folhas(fora).filter((x) => tipoDe(x.t)).length === 1 ? fora : a.querySelector('button, [role="button"]') ?? a;
        out.push({ titulo: f.t, tipo, custo, horas: Number(/\((\d+)\s*h/i.exec(f.t)?.[1] ?? 1), alvo, el: a });
        break;
      }
    }
    return out;
  }
  // O menu é o que apareceu na página depois do clique. O chat também mostra resgates dos outros, com título e preço: cada
  // mensagem é um pedaço solto, o menu é um pedaço só com vários.
  let antes = new WeakSet();
  const marcar = () => { antes = new WeakSet(document.querySelectorAll('*')); };
  let menu = null; let paiDoMenu = null;
  function acharMenu() {
    const grupos = new Map();
    for (const c of cartoes(document.body)) {
      if (antes.has(c.el)) continue;
      let topo = c.el;
      while (topo.parentElement && !antes.has(topo.parentElement) && topo.parentElement !== document.body) topo = topo.parentElement;
      grupos.set(topo, [...(grupos.get(topo) ?? []), c]);
    }
    const [melhor] = [...grupos].sort((a, b) => b[1].length - a[1].length);
    if (!melhor || melhor[1].length < 2) return null;
    [menu, paiDoMenu] = [melhor[0], melhor[0].parentElement];
    return melhor[1];
  }
  const doMenu = () => (menu?.isConnected ? menu : [...(paiDoMenu?.children ?? [])].reverse().find((x) => !antes.has(x) && visivel(x)) ?? null);

  function botoesDePontos() {
    if (pedido.site === 'twitch') {
      const b = document.querySelector('[data-test-selector="community-points-summary"] button, .community-points-summary button');
      return b && visivel(b) ? [b] : [];
    }
    const l = botoes(document.body).map((b) => ({ b, v: numero(b.innerText) })).filter((x) => x.v !== null);
    const perto = (v) => Math.abs(v - pedido.saldo) <= Math.max(60, pedido.saldo * 0.07);
    return [...l.filter((x) => perto(x.v)), ...l.filter((x) => !perto(x.v))].map((x) => x.b).slice(0, 3);
  }
  const retrato = () => { const m = doMenu(); return limpo(m ? m.innerText : botoes(document.body).map((b) => b.innerText || b.getAttribute('aria-label') || '').filter(Boolean).slice(0, 25).join(' | ')).slice(0, 300); };
  const acaba = (motivo) => { r.motivo = motivo; r.tela = retrato(); r.fim = true; };
  const evitar = new Set(pedido.evitar ?? []);
  const listar = (l) => l.map(({ titulo, tipo, custo, horas }) => ({ titulo, tipo, custo, horas }));
  const POSITIVO = /resgat|redeem|canje|desbloq|unlock|obter|obtener|\bget\b|\buse\b|usar|gastar|spend|troc|confirm/i;
  // Por que o botão está apagado: o próprio site explica embaixo da recompensa
  const recusa = (texto) => (/durante uma transmiss|durante a transmiss|while .{0,40}(live|stream)|during a stream|durante un directo/i.test(texto) ? 'so-ao-vivo'
    : /indispon|unavailable|volte mais tarde|come back later|cooldown|vuelve m[aá]s tarde|limite|limit reached|esgotad/i.test(texto) ? 'indisponivel' : 'falta-saldo');
  // A recompensa mais longa que o saldo paga, fora as que o site acabou de recusar
  function escolher(lista) {
    const serve = lista.filter((x) => x.tipo === pedido.tipo && !desligado(x.alvo));
    if (!serve.length) return acaba('sem-tipo');
    const [x] = serve.filter((y) => y.custo <= pedido.saldo && !evitar.has(y.titulo)).sort((a, b) => b.custo - a.custo);
    if (!x) return acaba('falta-saldo');
    r.escolhida = { titulo: x.titulo, tipo: x.tipo, custo: x.custo, horas: x.horas };
    r.passo = 'recompensa';
    return x;
  }

  // ---- Kick ----
  // O menu da Kick troca de lugar na página quando muda de tela, e nem sempre atende a um clique "seco": aqui o clique é o do
  // mouse, feito pelo programa nesta página, no meio do botão que está mesmo à vista.
  let semMouse = false; let comMouse = false;
  async function clicar(el, umaVez = false) {
    el.scrollIntoView({ block: 'center', inline: 'center' });
    await espera(350);
    const b = el.getBoundingClientRect();
    const [x, y] = [b.left + b.width / 2, b.top + b.height / 2];
    const t = document.elementFromPoint(x, y);
    r.trilha.push(`${limpo(el.innerText).slice(0, 24) || el.tagName}@${Math.round(x)},${Math.round(y)}${t && (el.contains(t) || t.contains(el)) ? '' : ' coberto por ' + (t ? t.tagName + '.' + String(t.className?.baseVal ?? t.className).slice(0, 30) : 'nada')}`);
    if (!semMouse && t && (el.contains(t) || t.contains(el))) {
      const n = (r.mouse?.n ?? 0) + 1;
      r.mouse = { n, x, y };
      if (await ate(() => r.mouseFeito >= n, 5000)) { comMouse = true; return; }
      if (umaVez && comMouse) { r.trilha.push('mouse sem resposta'); return; } // pode ter clicado: quem diz é o saldo
      semMouse = true; // o programa não respondeu: segue com o clique da página
      r.trilha.push('sem mouse');
    }
    el.click();
  }
  const daConversa = /resgat|redeem|canje|reclam/i;
  const letras = (t) => (t.replace(/\b(mil|mi|k|m)\b/gi, '').match(/\p{L}/gu) ?? []).length;
  // Uma recompensa do menu tem só o título e o preço. Uma mensagem do chat tem também o nome de quem resgatou.
  function cartoesKick() {
    const vistos = new Map();
    for (const f of folhas(document.body)) {
      const tipo = tipoDe(f.t);
      if (!tipo || daConversa.test(f.t) || !visivel(f.el)) continue;
      for (let i = 0, a = f.el; i < 8 && a && a !== document.body; i++, a = a.parentElement) {
        const l = folhas(a);
        if (l.filter((x) => tipoDe(x.t)).length > 1) break;
        const resto = l.filter((x) => x.t !== f.t && numero(x.t) === null).map((x) => x.t.replace(/\b(novo|new|nuevo)\b/gi, '')).join(' ');
        if (letras(resto) > 0) break;
        const custo = l.map((x) => numero(x.t)).find((v) => v > 0);
        if (!custo) continue;
        const fora = a.closest('button, [role="button"]');
        const alvo = fora && folhas(fora).filter((x) => tipoDe(x.t)).length === 1 ? fora : a.querySelector('button, [role="button"]') ?? a;
        if (!vistos.has(f.t)) vistos.set(f.t, { titulo: f.t, tipo, custo, horas: Number(/\((\d+)\s*h/i.exec(f.t)?.[1] ?? 1), alvo, el: a });
        break;
      }
    }
    return vistos.size >= 2 ? [...vistos.values()] : null;
  }
  // A tela da recompensa: o título, o preço e um botão com texto, juntos, fora da caixa de escrever do chat
  function detalheKick(x) {
    for (const f of folhas(document.body)) {
      if (f.t !== x.titulo || !visivel(f.el)) continue;
      for (let i = 0, a = f.el; i < 12 && a && a !== document.body; i++, a = a.parentElement) {
        if (a.querySelector('textarea, [contenteditable="true"], input[type="text"]')) break;
        const l = folhas(a);
        if (l.some((y) => tipoDe(y.t) && y.t !== x.titulo) || !l.some((y) => numero(y.t) === x.custo)) continue;
        const bs = botoes(a).map((b) => ({ b, t: limpo(b.innerText), larg: b.getBoundingClientRect().width }))
          .filter(({ t }) => letras(t) >= 3 && !tipoDe(t) && !/kicks|inscre|subscri|seguir|follow|present|gift|comprar|\bbuy\b|^(voltar|back|volver|fechar|close|cerrar)$/i.test(t));
        const bom = bs.find((y) => POSITIVO.test(y.t)) ?? bs.find((y) => y.t.replace(/\D/g, '') === String(x.custo)) ?? bs.find((y) => y.larg > innerWidth * 0.45);
        if (bom) return { ...bom, texto: limpo(a.innerText) };
      }
    }
    return null;
  }
  // Para o registro: como é a página em volta do menu, sem nomes de pessoas
  const esboco = () => {
    const f = folhas(document.body).find((x) => (r.escolhida ? x.t === r.escolhida.titulo : tipoDe(x.t)) && !daConversa.test(x.t));
    const cadeia = []; for (let a = f?.el, i = 0; a && i < 9; a = a.parentElement, i++) cadeia.push(`${a.tagName.toLowerCase()}${a.getAttribute('role') ? `[${a.getAttribute('role')}]` : ''}(${a.children.length})`);
    const bs = botoes(document.body).filter((b) => b.getBoundingClientRect().top > innerHeight * 0.45).map((b) => `${limpo(b.innerText).slice(0, 22) || b.getAttribute('aria-label') || '·'}${desligado(b) ? '(x)' : ''}`).filter((t) => !/favorit/i.test(t)).slice(-18);
    return `${innerWidth}x${innerHeight} ${document.visibilityState} | ${r.trilha.join(' > ')} | título em ${cadeia.join('<') || 'nenhum'} | embaixo: ${bs.join(' ; ')}`.slice(0, 900);
  };
  async function kick() {
    const fim = (m) => { acaba(m); r.tela = esboco(); };
    const abrir = async (ms) => {
      for (const b of botoesDePontos()) { await clicar(b); const l = await ate(cartoesKick, ms); if (l) return l; }
      return null;
    };
    if (!(await ate(() => botoesDePontos().length, 30000))) return fim('sem-menu');
    r.passo = 'menu';
    await espera(1500); // o rodapé do chat ainda se arruma depois que os pontos aparecem
    let lista = cartoesKick() ?? (await abrir(12000));
    if (!lista) return fim('sem-bonus');
    await espera(700);
    lista = cartoesKick() ?? lista;
    r.lista = listar(lista);
    if (pedido.soOlhar) return fim('olhou');
    let x = escolher(lista);
    if (!x) return undefined;
    // abrir os detalhes não gasta nada: se a página não responder, tenta de outro jeito
    let d = null;
    for (let volta = 0; volta < 3 && !d; volta++) {
      if (volta) {
        r.trilha.push(`volta ${volta + 1}`);
        lista = cartoesKick() ?? (await abrir(8000));
        x = lista?.find((y) => y.titulo === r.escolhida.titulo) ?? null;
        if (!x) continue;
      }
      if (volta === 1) { x.alvo.scrollIntoView({ block: 'center' }); await espera(300); x.alvo.click(); } else await clicar(x.alvo);
      d = await ate(() => detalheKick(x), 6000);
    }
    if (!d) return fim('sem-detalhes');
    await espera(900); // a tela termina de entrar
    d = detalheKick(x) ?? d;
    if (desligado(d.b) || /necess|ating|required|needed|falta|insuf/i.test(d.t)) return fim(recusa(d.texto));
    r.passo = 'confirmar';
    r.botao = d.t.slice(0, 60);
    r.clicou = true;
    await clicar(d.b, true); // uma vez só: nunca repete o mesmo botão
    await espera(2500);
    const outro = botoes(document.body).find((b) => b !== d.b && /^(confirmar|confirm|sim|yes|s[ií])\b/i.test(limpo(b.innerText)) && !desligado(b) && limpo(b.innerText) !== d.t);
    if (outro) { await clicar(outro); await espera(2000); }
    return fim('confirmou');
  }


  (async () => {
    if (pedido.site === 'kick') return kick();
    const pontos = await ate(() => { const l = botoesDePontos(); return l.length ? l : null; }, 30000);
    if (!pontos) return acaba('sem-menu');
    r.passo = 'menu';
    let lista = null;
    for (const b of pontos) {
      await espera(700);
      marcar();
      b.click();
      lista = await ate(acharMenu, 3500);
      if (!lista && pedido.site === 'twitch') {
        const aba = botoes(document.body).find((x) => !antes.has(x) && /^(recompensas|rewards)$/i.test(limpo(x.innerText)));
        if (aba) aba.click();
        lista = await ate(acharMenu, 5000);
      }
      if (lista) break;
    }
    if (!lista) return acaba('sem-bonus');
    await espera(800); // o resto do menu termina de aparecer
    lista = acharMenu() ?? lista;
    r.lista = listar(lista);
    if (pedido.soOlhar) return acaba('olhou');
    const x = escolher(lista);
    if (!x) return undefined;
    x.alvo.click();
    // Os detalhes: só o título escolhido na tela, e um botão com texto para confirmar
    const detalhes = await ate(() => {
      const m = doMenu();
      if (!m) return null;
      const ts = folhas(m).filter((f) => tipoDe(f.t));
      if (!ts.length || ts.some((f) => f.t !== x.titulo) || cartoes(m).length > 1) return null;
      const bs = botoes(m).map((b) => ({ b, t: limpo(b.innerText) })).filter(({ t }) => (t.match(/\p{L}/gu) ?? []).length >= 3 && !/^(voltar|back|volver|fechar|close|cerrar|todos|all|power-ups|recompensas|rewards|chat|enviar|send)$/i.test(t) && !tipoDe(t));
      return bs.length ? { m, bs } : null;
    }, 9000);
    if (!detalhes) return acaba('sem-detalhes');
    if (detalhes.m.querySelector('textarea, input[type="text"]')) return acaba('pede-texto');
    const certo = (l) => { const p = l.filter((y) => POSITIVO.test(y.t) || y.t.replace(/[.,\s]/g, '').includes(String(x.custo))); return p.length === 1 ? p[0] : !p.length && l.length === 1 ? l[0] : p.find((y) => POSITIVO.test(y.t)) ?? null; };
    const sim = certo(detalhes.bs);
    if (!sim) return acaba('sem-botao');
    if (desligado(sim.b) || /necess|ating|required|needed|falta|insuf/i.test(sim.t)) return acaba(recusa(limpo(detalhes.m.innerText)));
    await espera(600);
    r.passo = 'confirmar';
    r.botao = sim.t.slice(0, 60);
    r.clicou = true;
    sim.b.click(); // uma vez só: nunca repete o mesmo botão
    await espera(2500);
    // se o site perguntar de novo com outro botão ("Confirmar"), responde; o mesmo botão não é apertado outra vez
    const m = doMenu();
    const outro = m && certo(botoes(m).map((b) => ({ b, t: limpo(b.innerText) })).filter(({ b, t }) => b !== sim.b && t !== sim.t && /confirm|\bsim\b|\byes\b/i.test(t) && !desligado(b)));
    if (outro) { outro.b.click(); await espera(2000); }
    return acaba('confirmou');
  })().catch((e) => { r.erro = String(e?.message ?? e).slice(0, 200); acaba('erro'); });
  return true;
}
