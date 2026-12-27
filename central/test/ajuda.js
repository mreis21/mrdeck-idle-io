// Escreve a ficha do jeito que o jogo copia e a planilha do jeito que ele exporta, para os testes.
const { carregar, entrada, especieDe } = require('../src/motor-pvp');
const n = (v) => Math.round(v).toLocaleString('en-US');
const ROT = [['hp', 'HP'], ['atk', 'ATK'], ['def', 'DEF'], ['spAtk', 'SP.ATK'], ['spDef', 'SP.DEF'], ['speed', 'SPD']];
function textoDaFicha(f) {
  const e = entrada(f); const esp = especieDe(f.speciesId); const s = carregar().U.statsOf(e, e.nivel);
  const ref = f.refino && ROT.some(([k]) => f.refino[k] > 0);
  const soma = ROT.reduce((t, [k]) => t + f.ivs[k], 0);
  return [`# ${esp.n} — ficha do PokeIdle`, '', 'Ficha de um pokemon do PokeIdle, um MMO idle de pokemon.', '', '## O pokemon', '', `- Espécie: ${esp.n} (#${f.speciesId % 1000}) — ${esp.t.join(' / ')}`, `- Shiny: ${f.shiny ? 'sim' : 'não'}`, `- Nível: ${n(f.level)}`, `- Potência: P${f.potencia} (sem bônus)`, `- Qualidade: ${Number(f.quality.toFixed(3))} (melhor que 50% dos nascimentos)`, `- IV somado: ${soma} de 192`, ...(f.nota ? [`- Nota da Calculadora: ${Number(f.nota.toFixed(3))} de 10 (Bom)`] : []), '- Poder (⚔): 10,799', '', '## Stats', '',
    `| Stat | Base da espécie |${ref ? ' Refino |' : ''} IV (1–32) | Stat atual (nível ${n(f.level)}) |`, '|---|---|---|---|', ...ROT.map(([k, r], i) => `| ${r} | ${esp.b[i]} |${ref ? ` ${f.refino[k] ? `+${f.refino[k]}` : '0'} |` : ''} ${f.ivs[k]} | ${n(s[k])} |`), '', '## TMs e Z-Move', '',
    ...(f.tmElemental ? [`- Z-Move: Z-Move ${f.tmElemental} (o TM elemental de ${f.tmElemental}: golpe permanente, a mais dos golpes da espécie)${f.zmoveInicial ? ' — é o TM do Inicial (o dos 300.000 abates)' : ''}`, `- Categoria: ${f.tmFisico ? 'Físico — o dano usa o ATK' : 'Especial — o dano usa o SP.ATK'}`] : ['- Z-Move: nenhum (sem TM elemental)']), `- TM AoE: ${f.tmAoe ? 'sim — na hunt, todos os golpes deste pokemon acertam em área' : 'não'}`, '', '## Como o jogo calcula', '', '- Stat = (base + refino + 2 × IV) × (nível ÷ 100)', '- IV: de 1 a 32 em cada stat (6 a 192 somados) · Qualidade: de 0.8 a 1.8'].join('\n');
}
const p2 = (v) => String(v).padStart(2, '0');
const dataCsv = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}`; };
const br = (v, c = 0) => String(Number(Number(v).toFixed(c))).replace('.', ',');
// l: [{ em, tipo, item, qtd, moeda, total, vendedor, comprador, nivel, shiny, nota, iv, potencia, qualidade }]
const planilha = (l) => `\uFEFF${[['Data', 'Tipo', 'Item', 'Quantidade', 'Moeda', 'Valor total', 'Valor unitário', 'Vendedor', 'Comprador', 'Nível', 'Shiny', 'Nota', 'IV total', 'Potência', 'Qualidade'].join(';'), ...l.map((x) => [dataCsv(x.em), x.tipo, x.item, x.qtd ?? 1, x.moeda === 'orb' ? 'Gemas' : 'Coins', x.total, br(x.total / (x.qtd ?? 1), 2), x.vendedor ?? 'fulano', x.comprador ?? 'sicrano', ...(x.nivel ? [x.nivel, x.shiny ? 'sim' : '', br(x.nota, 3), x.iv, x.potencia, br(x.qualidade, 3)] : ['', '', '', '', '', ''])].join(';'))].join('\n')}\n`;
module.exports = { textoDaFicha, planilha, dataCsv };
