// Os adversários do simulador do site: times que apareceram de verdade no Ranqueado (só espécie, nível e se é shiny, sem nick) e fichas comuns
const fs = require('fs'); const CAMPO = require('../src/campo-notas');
function montar(partidas) {
  const pool = CAMPO.map(([e, p, q, s, ivs, z, f]) => [e, p, q, s ? 1 : 0, ivs.split('.').map(Number), z || 0, f ? 1 : 0]);
  const times = []; for (const c of Object.values(partidas)) for (const x of c.l ?? []) if (x.t?.length === 5 && x.t.every((y) => y[1] >= 50)) times.push(x.t);
  return { pool, times };
}
module.exports = { montar, ler: (arq) => montar(JSON.parse(fs.readFileSync(arq, 'utf8'))) };
