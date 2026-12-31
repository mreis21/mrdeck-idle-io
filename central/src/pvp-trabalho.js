// Lutas simuladas num processo à parte, para a janela não travar.
const { parentPort } = require('worker_threads');
const { carregar } = require('./motor-pvp');

const { M } = carregar();
let base = null;
let bs = null;

// A luta k joga contra o adversário k % bs.length com o sorteio k; metade das rodadas com você no outro lado, como no Ranqueado.
function ponto(a, k, bs) {
  const b = bs[k % bs.length];
  const troca = (k + Math.floor(k / bs.length)) % 2 === 1; // alterna o lado a cada luta e inverte na volta seguinte
  const semente = (Math.imul(k, 7919) + 12345) >>> 0;
  const r = troca ? M.lutar(b, a, semente) : M.lutar(a, b, semente);
  return r.empate ? 0.5 : r.venceuA !== troca ? 1 : 0;
}

parentPort.on('message', (m) => {
  try {
    if (m.t === 'guia') { parentPort.postMessage({ id: m.id, r: require('./guia-motor').guia(m) }); return; }
    if (m.t === 'preparar') { base = m.base; bs = m.bs; return; }
    if (m.t !== 'avaliar') return;
    const r = m.cands.map((c) => {
      const time = m.times ? c : base.map((u, i) => ({ ...u, casa: c[i] }));
      let s = 0;
      const pl = m.placar ? new Array(m.n) : null;
      for (let i = 0; i < m.n; i++) { const p = ponto(time, m.inicio + i, m.bs ?? bs); s += p; if (pl) pl[i] = p; }
      return { s, pl };
    });
    parentPort.postMessage({ id: m.id, r });
  } catch (err) { parentPort.postMessage({ id: m.id, erro: String(err?.message || err) }); }
});
