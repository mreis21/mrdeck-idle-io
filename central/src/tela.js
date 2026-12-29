// ---- A moldura: abas em cima, como na versão 2, e a conta escolhida à direita ----
const PAGINAS = {
  mercado: { desenho: telaMercado, subs: [['resumo', 'Resumo'], ['vale', 'Vale a pena?'], ['precificador', 'Precificador'], ['meus', 'Meus Pokémons'], ['lucro', 'Lucro'], ['monitor', 'Preços'], ['nivel', 'Nível e preço']], conta: ['meus', 'vale'] },
  pvp: { desenho: telaPvp, subs: [['formacoes', '5 posições'], ['forca', 'Dicas de melhora'], ['zmove', 'Z-Move'], ['comparar', 'Testar e comparar']], conta: ['formacoes', 'forca', 'zmove', 'comparar'] },
  ranking: { desenho: telaRanking, subs: [['fortes', 'Mais fortes'], ['meta', 'Meta do PvP'], ['mestres', 'Treinadores']], conta: [] },
  auto: { desenho: telaAuto, subs: [['equipe', 'Subir a Equipe'], ['comprar', 'Radar do RMT'], ['vender', 'Vender'], ['conta', 'Outras automações'], ['rotina', 'Rotina']], conta: ['vender', 'conta'] },
};
// cores do tema escolhido no programa
function pintarTema(cores) {
  const css = document.documentElement.style;
  for (const [k, v] of cores) if (/^[a-z0-9-]+$/.test(k) && /^[0-9A-F]{6}$/.test(v)) css.setProperty(`--${k}`, `#${v}`);
  const a = new Map(cores).get('acento');
  if (/^[0-9A-F]{6}$/.test(a ?? '')) { css.setProperty('--botao', `color-mix(in srgb, #${a} 78%, #000)`); css.setProperty('--botao2', `color-mix(in srgb, #${a} 55%, #000)`); css.setProperty('--acento', `color-mix(in srgb, #${a} 65%, #fff)`); }
}
pintarTema([...new URLSearchParams(location.search)]);
const [PAG0, SUB0] = location.hash.slice(1).split('/');
const pagina = PAGINAS[PAG0] ? PAG0 : 'mercado';
const lembrar = (k, v) => { try { localStorage.setItem(k, v); } catch { /* não lembra */ } };
const lembrado = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const ABAS = PAGINAS[pagina].subs; const temAba = (id) => ABAS.some(([x]) => x === id);
let sub = temAba(SUB0) ? SUB0 : temAba(lembrado(`aba4-${pagina}`)) ? lembrado(`aba4-${pagina}`) : ABAS[0][0];
let contaSel = Number(lembrado('conta')) || null;
const contaAtual = () => (E.contas.some((c) => c.id === contaSel) ? contaSel : E.contas[0].id);
const minhaConta = () => E.contas.find((c) => c.id === contaAtual());
// Outra página é outra aba do programa: quem troca é ele
function irPara(p, s = null) {
  if (p !== pagina) { app.postMessage({ programa: 'aba', pagina: p, sub: s ?? '' }); return; }
  sub = temAba(s) ? s : ABAS[0][0];
  lembrar(`aba4-${pagina}`, sub);
  sinal(); desenhar(true);
}
function trocarConta(id) { contaSel = Number(id); lembrar('conta', String(id)); sinal(); if (E) desenhar(true); }

function topo() {
  $('#abas').replaceChildren(...ABAS.map(([id, nome]) => h('button', { 'aria-current': sub === id ? 'page' : null, onclick: () => irPara(pagina, id) }, nome)));
  const mostra = PAGINAS[pagina].conta.includes(sub) && E.contas.length > 1;
  $('#contas').hidden = !mostra;
  if (mostra) $('#contas').replaceChildren(...E.contas.map((c) => h('button', { 'aria-pressed': String(c.id === contaAtual()), title: c.conectada ? `${c.nome}: ligada ao jogo` : `${c.nome}: esperando o jogo`, onclick: () => trocarConta(c.id) }, h('span.ponto', { class: c.conectada ? 'on' : '' }), c.nome)));
}

// ---- Desenho ----
let ultima = '';
function desenhar(forca = false) {
  if (!E?.contas?.length) return;
  const corpo = $('#corpo'); const foco = document.activeElement;
  const chave = `${sub}/${contaAtual()}`;
  // enquanto você digita ou escolhe algo, a tela não é redesenhada por baixo
  if (!forca && corpo.contains(foco) && /INPUT|SELECT|TEXTAREA/.test(foco.tagName) && foco.type !== 'checkbox' && ultima === chave) return;
  if (!forca && document.querySelector('#corpo button:active, #topo button:active')) return;
  topo();
  const rolagem = corpo.scrollTop;
  corpo.replaceChildren(PAGINAS[pagina].desenho());
  corpo.scrollTop = ultima === chave ? rolagem : 0;
  pintarBonecos(); pintarNotas();
  ultima = chave;
}
app.addEventListener('message', (ev) => {
  const m = ev.data;
  if (m.canal === 'resposta') { const ok = pendentes.get(m.pedido); pendentes.delete(m.pedido); ok?.(m); } else if (m.canal === 'aviso') recado(m.dados.texto, m.dados.tipo === 'erro' ? 'erro' : 'pvp'); else if (m.canal === 'cores') pintarTema(Object.entries(m.cores)); else if (m.canal === 'ir') { if (temAba(m.sub)) irPara(pagina, m.sub); } else if (m.canal === 'estado') { E = m.dados; if (E.especies) listaEspecies = E.especies; desenhar(); }
});
const sinal = () => mandar('sinal', { pagina, sub, conta: E?.contas?.length ? contaAtual() : contaSel, lucro: contaHist, filtro: sub === 'meus' ? { ver: FM.ver, ordem: FM.ordem, tipo: FM.tipo, busca: FM.busca, mostrar: FM.mostrar } : null, visivel: document.visibilityState !== 'hidden' });
document.addEventListener('visibilitychange', sinal);

// Soltar um arquivo ou apertar Ctrl+V em qualquer lugar
let sobre = 0;
const comArquivo = (e) => [...(e.dataTransfer?.types ?? [])].includes('Files');
document.addEventListener('dragenter', (e) => { if (comArquivo(e)) { e.preventDefault(); sobre++; $('#solte').hidden = false; } });
document.addEventListener('dragover', (e) => { if (comArquivo(e)) e.preventDefault(); });
document.addEventListener('dragleave', (e) => { if (comArquivo(e) && --sobre <= 0) { sobre = 0; $('#solte').hidden = true; } });
document.addEventListener('drop', (e) => { if (!comArquivo(e)) return; e.preventDefault(); sobre = 0; $('#solte').hidden = true; lerArquivos([...e.dataTransfer.files]); });
document.addEventListener('paste', (e) => {
  if (/INPUT|TEXTAREA/.test(document.activeElement?.tagName ?? '') || $('#dlg').open) return;
  const t = e.clipboardData?.getData('text') ?? ''; const f = [...(e.clipboardData?.files ?? [])];
  if (f.length) { e.preventDefault(); lerArquivos(f); } else if (t.trim()) { e.preventDefault(); receberTexto(t); }
});

sinal();
// relógio à parte: com a janela atrás de outra, o relógio da página quase para e o programa acharia que ela travou
try { new Worker('relogio.js').onmessage = sinal; } catch { setInterval(sinal, 4000); }
setTimeout(() => { if (!E) $('#corpo').replaceChildren(h('.vazio', null, 'Ainda abrindo os seus dados. Pode levar até um minuto na primeira vez.')); }, 8000);
