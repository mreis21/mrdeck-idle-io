// ---- A moldura: menu à esquerda, abas em cima, e o que chega do motor ----
const IC = (d) => { const NS = 'http://www.w3.org/2000/svg'; const s = document.createElementNS(NS, 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'ic'); s.setAttribute('aria-hidden', 'true'); const p = document.createElementNS(NS, 'path'); p.setAttribute('d', d); s.append(p); return s; };
const PAGINAS = {
  inicio: { nome: 'Início', ic: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z', desenho: telaInicio },
  meus: { nome: 'Meus Pokémon', ic: 'M5 4h9v14H5zM16 7l4 1-3 13-9-2M8 8h3M8 11h3', desenho: telaMeus },
  mercado: { nome: 'Mercado', ic: 'M4 20V10M10 20V4M16 20v-7M22 20H2M20 8l-3-3-3 3', desenho: telaMercado, subs: [['radar', 'O que comprar'], ['vender', 'Por quanto vender'], ['precificador', 'Precificador'], ['lucro', 'Lucro'], ['monitor', 'Preços'], ['nivel', 'Nível e preço']] },
  pvp: { nome: 'PvP', ic: 'M4 4l10 10M4 4v4M4 4h4M20 4L10 14M20 4v4M20 4h-4M8 16l-4 4M16 16l4 4M6 14l4 4M18 14l-4 4', desenho: telaPvp, subs: [['time', 'Meu time'], ['formacoes', 'Formações'], ['forca', 'Força'], ['zmove', 'Z-Move'], ['rivais', 'Adversários'], ['comparar', 'Testar e comparar']] },
  auto: { nome: 'Automações', ic: 'M12 8a4 4 0 100 8 4 4 0 000-8zM12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2', desenho: telaAuto },
  rotina: { nome: 'Rotina', ic: 'M5 5h14v15H5zM8 3v4M16 3v4M8 12l3 3 5-6', desenho: telaRotina },
};
const lembrar = (k, v) => { try { localStorage.setItem(k, v); } catch { /* não lembra */ } };
const lembrado = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
let pagina = 'inicio'; let sub = null; let contaSel = Number(lembrado('conta')) || null;
const contaAtual = () => (E.contas.some((c) => c.id === contaSel) ? contaSel : E.contas[0].id);
const primeiroSub = (p) => { const l = PAGINAS[p].subs; if (!l) return null; const g = lembrado(`sub-${p}`); return l.some(([id]) => id === g) ? g : l[0][0]; };
{ const [p, s] = location.hash.slice(1).split('/'); if (PAGINAS[p]) { pagina = p; sub = PAGINAS[p].subs?.some(([id]) => id === s) ? s : primeiroSub(p); } }
function irPara(p, s = null) {
  pagina = p; sub = s ?? primeiroSub(p);
  if (sub) lembrar(`sub-${p}`, sub);
  rivalCartas = null; escolhido = null;
  sinal(); desenhar(true);
}
function trocarConta(id) { contaSel = Number(id); lembrar('conta', String(id)); escolhido = null; verBanco = false; rivalCartas = null; sinal(); if (E) desenhar(true); }

function lateral() {
  const p = estadoDosPrecos();
  $('#lado').replaceChildren(
    h('.marcal', null, h('img', { src: 'logo.png', alt: '' }), h('div', null, h('b', null, 'MRdeck'), h('small', null, 'Idle IO'))),
    h('nav', { 'aria-label': 'Telas' }, Object.entries(PAGINAS).map(([k, x]) => h('button.nav', { 'aria-current': pagina === k ? 'page' : null, title: x.nome, onclick: () => irPara(k) }, IC(x.ic), h('span', null, x.nome)))),
    h('.contasl', null, h('small.fraco', null, 'Conta marcada'), E.contas.map((c) => h('button.contal', { 'aria-pressed': String(c.id === contaAtual()), title: `${c.nome}: ${c.total} fichas`, onclick: () => trocarConta(c.id) }, h('span.nomel', null, c.nome), h('small', null, String(c.total)))),
      E.contas.length < E.maxContas ? h('button.liso.maisc', { onclick: () => editarConta(null) }, '+ conta') : null),
    h('.pel', null, h('button.precosl', { class: p.cls, title: `${p.titulo}. Clique para escolher a planilha.`, onclick: seletorDeArquivo }, h('span.ponto', { class: p.cls === 'bom' ? 'on' : '' }), h('span', null, p.titulo)),
      h('button.apoio', { onclick: abrirApoio, title: 'Me pague um energético' }, h('img', { src: 'energetico.png', alt: '' }), h('span', null, 'Me pague um energético')), h('small.fraco.versao', null, versaoTexto())));
}
let VERSAO = null; // { atual, nova: { versao, texto } }
const versaoTexto = () => (VERSAO?.atual ? `versão ${VERSAO.atual}` : '');
function abrirApoio() {
  const d = $('#dlg');
  d.replaceChildren(h('h1', null, 'Me pague um energético'), h('p', null, 'O MRdeck é grátis. Se ele te ajudou, um Pix de qualquer valor ajuda a continuar.'), h('.pixq', null, h('img', { src: 'pix.png', alt: 'QR code do Pix', width: 230, height: 230 })), h('p', { style: 'text-align:center' }, 'Chave Pix: ', h('b', null, 'mreis2122@gmail.com')), h('.linha', null, h('button', { onclick: () => copiarChave() }, 'Copiar a chave'), h('button.forte', { onclick: () => d.close() }, 'Fechar')));
  d.oncancel = null; d.showModal();
}
async function copiarChave() { try { await navigator.clipboard.writeText('mreis2122@gmail.com'); recado('Chave Pix copiada.', 'venda'); } catch { recado('Não consegui copiar. A chave é mreis2122@gmail.com.', 'atencao'); } }

function topo() {
  const l = PAGINAS[pagina].subs ?? [];
  $('#topo').hidden = !l.length;
  document.body.classList.toggle('semabas', !l.length);
  $('#abas').replaceChildren(...l.map(([id, nome]) => h('button', { 'aria-current': sub === id ? 'page' : null, onclick: () => irPara(pagina, id) }, nome)));
}
const faixaNova = () => (VERSAO?.nova ? h('.aviso.ok', null, h('.linha.entre', null, h('span', null, h('b', null, `Saiu a versão ${VERSAO.nova.versao}. `), VERSAO.nova.texto ?? ''), h('button.forte', { onclick: () => programa('nova') }, 'Baixar'))) : null);

// ---- Desenho ----
let ultima = '';
function desenhar(forca = false) {
  if (!E) return;
  const corpo = $('#corpo');
  const foco = document.activeElement;
  const chave = `${pagina}/${sub}/${contaAtual()}`;
  // enquanto você digita ou escolhe algo, a tela não é redesenhada por baixo
  if (!forca && corpo.contains(foco) && /INPUT|SELECT|TEXTAREA/.test(foco.tagName) && foco.type !== 'checkbox' && ultima === chave) return;
  if (!forca && document.querySelector('#corpo button:active, #lado button:active')) return;
  lateral(); topo();
  // chegou outra página do motor: espera os dados dela para não mostrar os da anterior
  const rolagem = corpo.scrollTop;
  const x = PAGINAS[pagina].desenho();
  if (VERSAO?.nova && pagina === 'inicio') x.prepend(faixaNova());
  corpo.replaceChildren(x);
  corpo.scrollTop = ultima === chave ? rolagem : 0;
  pintarBonecos();
  pintarNotas();
  ultima = chave;
}
app.addEventListener('message', (ev) => {
  const m = ev.data;
  if (m.canal === 'resposta') { const ok = pendentes.get(m.pedido); pendentes.delete(m.pedido); ok?.(m); } else if (m.canal === 'versao') { VERSAO = m.dados; if (E) desenhar(); } else if (m.canal === 'arquivo') receberTexto(m.texto, m.nome); else if (m.canal === 'estado') { E = m.dados; if (E.especies) listaEspecies = E.especies; desenhar(); }
});
const sinal = () => mandar('sinal', { pagina, sub, conta: pagina === 'mercado' && sub === 'lucro' ? contaHist : E ? contaAtual() : contaSel, visivel: document.visibilityState !== 'hidden' });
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
// relógio à parte: com a janela atrás de outra, o relógio da página quase para e o motor acharia que ela travou
try { new Worker('relogio.js').onmessage = sinal; } catch { setInterval(sinal, 4000); }
setTimeout(() => { if (!E) $('#corpo').replaceChildren(h('.vazio', null, 'Ainda abrindo os seus dados. Pode levar até um minuto na primeira vez.')); }, 8000);
