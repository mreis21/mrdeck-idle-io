// As buscas que você tinha no Sniper do MRdeck antigo, escritas do jeito que o Radar do RMT do próprio jogo pede.
// Aqui ninguém compra nada: é a lista do que pôr lá, com o teste de cada uma nas vendas guardadas.
const N = require('./nucleo-mercado');
const { especieDe, nomeDe } = require('./motor-pvp');

const MAX_RADAR = 5; // buscas por conta, no jogo
const TIPO = { Item: 'item', Pokemon: 'pokemon', AnyShiny: 'shiny', AnyP5: 'p5', MinNota: 'nota' };
const nomeItem = (n) => String(n ?? '').trim().replace(/^(Bronze|Silver|Gold) (?=Boss Token$)/, ''); // no jogo de hoje é só Boss Token
const inteiro = (v, max) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Math.min(max, Math.round(Number(v))) : 0);

// Uma regra do Sniper -> uma busca do Radar (null se não dá para traduzir)
function deRegra(r) {
  const tipo = TIPO[r?.tipo];
  if (!tipo) return null;
  const b = { tipo, nome: null, especie: null, notaMin: null, gold: inteiro(r.gold, 1e13), orb: inteiro(r.orb, 1e7), quantos: inteiro(r.quantos, 999) || null, pedra: false };
  if (tipo === 'item') { b.nome = nomeItem(r.nome).slice(0, 60); if (!b.nome) return null; b.pedra = N.ehPedra(b.nome); } else if (tipo === 'pokemon') { const e = Number(r.especie); if (!especieDe(e)) return null; b.especie = e; b.nome = nomeDe(e); } else if (tipo === 'nota') { b.notaMin = Math.min(10, Math.max(0, Number(r.notaMin) || 0)); if (!b.notaMin) return null; b.nome = `Nota ${b.notaMin.toLocaleString('pt-BR', { minimumFractionDigits: 1 })} ou mais`; } else b.nome = tipo === 'p5' ? 'Qualquer P5' : 'Qualquer shiny';
  if (tipo === 'shiny') b.gold = 0; // shiny só é vendido em gemas
  if (!b.gold && !b.orb) return null;
  b.id = chave(b);
  return b;
}
const chave = (b) => [b.tipo, b.especie ?? b.nome, b.p5 ? 'p5' : '', b.shiny ? 's' : '', b.moeda ?? ''].join('|');
// Todas as regras de todas as contas, sem repetir: se a mesma busca aparece duas vezes, vale o maior preço
function deRegras(antigo) {
  const m = new Map();
  for (const k of Array.isArray(antigo) ? antigo : []) for (const r of Array.isArray(k?.regras) ? k.regras : []) {
    const b = deRegra(r);
    if (!b) continue;
    const a = m.get(b.id);
    if (a) { a.gold = Math.max(a.gold, b.gold); a.orb = Math.max(a.orb, b.orb); } else m.set(b.id, b);
  }
  return [...m.values()].slice(0, 60);
}

// Todas as suas regras repartidas pelas contas com VIP (o Radar é do VIP), cinco em cada uma. Cada busca fica numa conta só, para duas contas suas não disputarem o
// mesmo anúncio. O que você já pôs no Radar de uma conta continua nela. Pedra vai por último: comprada, ela não sai mais da conta.
function repartir(buscas, contas, noRadar = {}, semVip = []) {
  const fora = new Set(semVip);
  const vagas = new Map(contas.map((c) => [c, []]));
  const onde = (b) => contas.find((c) => (noRadar[c] ?? []).some((x) => x.chave === b.id));
  const livres = [];
  for (const b of buscas) { const c = onde(b); if (c !== undefined) vagas.get(c).push(b); else livres.push(b); }
  // buscas suas que não eram do Sniper também ocupam vaga
  const usadas = (c) => vagas.get(c).length + (noRadar[c] ?? []).filter((x) => !buscas.some((b) => b.id === x.chave)).length;
  const sobra = [];
  for (const b of [...livres.filter((x) => !x.pedra), ...livres.filter((x) => x.pedra)]) {
    const c = contas.filter((x) => !fora.has(x) && usadas(x) < MAX_RADAR).sort((x, y) => usadas(x) - usadas(y) || contas.indexOf(x) - contas.indexOf(y))[0];
    if (c === undefined) sobra.push(b); else vagas.get(c).push(b);
  }
  return { contas: contas.map((c) => ({ conta: c, buscas: vagas.get(c).map((b) => b.id), livres: fora.has(c) ? 0 : Math.max(0, MAX_RADAR - usadas(c)), semVip: fora.has(c) })), sobra: sobra.map((b) => b.id) };
}

module.exports = { deRegras, deRegra, chave, repartir, MAX_RADAR };
