// Lê a planilha que o próprio jogo exporta (RMT → Tabela de preços → Exportar planilha), em português, inglês ou espanhol.
// Devolve as vendas no formato guardado aqui e, quando o vendedor ou o comprador é uma conta sua, a linha do seu histórico.
const { porNome } = require('./contas');
const N = require('./nucleo-mercado');

const limpo = (s) => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
const COLUNAS = {
  data: ['data', 'date', 'fecha'], tipo: ['tipo', 'type'], item: ['item', 'articulo'], qtd: ['quantidade', 'quantity', 'cantidad'], moeda: ['moeda', 'currency', 'moneda'],
  total: ['valor total', 'total amount', 'total'], unitario: ['valor unitario', 'unit amount', 'unit price'], vendedor: ['vendedor', 'seller'], comprador: ['comprador', 'buyer'],
  nivel: ['nivel', 'level'], shiny: ['shiny'], nota: ['nota', 'score'], iv: ['iv total', 'total iv', 'iv'], potencia: ['potencia', 'power tier', 'potency', 'power'], qualidade: ['qualidade', 'quality', 'calidad'],
};
const LEILAO = /\s*·\s*(leilao banidos|banned auction|subasta de baneados)\s*$/;

// Uma linha de CSV, com aspas e aspas dobradas; a célula entre aspas pode ter quebra de linha
function tabela(texto, sep) {
  const out = []; let linha = []; let cel = ''; let dentro = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (dentro) { if (c === '"') { if (texto[i + 1] === '"') { cel += '"'; i++; } else dentro = false; } else cel += c; } else if (c === '"') dentro = true;
    else if (c === sep) { linha.push(cel); cel = ''; } else if (c === '\n') { linha.push(cel); out.push(linha); linha = []; cel = ''; } else if (c !== '\r') cel += c;
  }
  if (cel || linha.length) { linha.push(cel); out.push(linha); }
  return out;
}
// 2026-12-27 13:05, como o jogo escreve, ou 27/12/2026 13:05, como o Excel em português regrava
const dataDe = (s) => { const t = String(s).trim(); const m = /^(\d{4})-(\d\d)-(\d\d)[ T](\d\d?):(\d\d)/.exec(t); if (m) return new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5]).getTime(); const b = /^(\d\d?)\/(\d\d?)\/(\d{4}) (\d\d?):(\d\d)/.exec(t); return b ? new Date(+b[3], b[2] - 1, +b[1], +b[4], +b[5]).getTime() : null; };
// Quem é este Pokémon, para ligar a compra à venda: o nascimento não muda, mesmo que ele suba de nível no meio
function digital(especie, x) { let h = 7; for (const c of `${especie}|${x.iv}|${x.q}|${x.p}|${x.s}`) h = (Math.imul(h, 131) + c.charCodeAt(0)) >>> 0; return -(h + 1); }

const parecePlanilha = (texto) => /^\uFEFF?\s*"?(data|date|fecha)"?[;,\t]/i.test(String(texto ?? '').slice(0, 200));

function lerPlanilha(texto, nicks = []) {
  const t = String(texto ?? '').replace(/^\uFEFF/, '').replace(/^\s+/, '');
  const topo = t.slice(0, t.indexOf('\n') < 0 ? t.length : t.indexOf('\n'));
  const sep = topo.includes(';') ? ';' : topo.includes('\t') ? '\t' : ',';
  const linhas = tabela(t, sep);
  const cab = (linhas.shift() ?? []).map(limpo);
  const col = Object.fromEntries(Object.entries(COLUNAS).map(([k, nomes]) => [k, cab.findIndex((c) => nomes.includes(c))]));
  if (['data', 'item', 'moeda', 'total'].some((k) => col[k] < 0)) {
    if (cab.includes('usdt')) throw new Error('Essa é a planilha de depósitos e saques. Baixe a da aba Tudo, Pokemon ou Itens da Tabela de preços.');
    if (cab.includes('dex')) throw new Error('Essa é a planilha da Pokedex. A que serve aqui é a da Tabela de preços do RMT.');
    throw new Error('Não reconheci esse arquivo. Baixe no jogo, em RMT, Tabela de preços, botão Exportar planilha.');
  }
  // em português e espanhol a vírgula é o decimal; em inglês, o ponto. Abrir e salvar no Excel pode pôr separador de milhar.
  const num = (s) => { let x = String(s ?? '').replace(/\s/g, ''); if (sep === ';' || (x.includes(',') && !x.includes('.'))) x = x.replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'); else x = x.replace(/,(?=\d{3}(\D|$))/g, ''); const v = Number(x); return x && Number.isFinite(v) ? v : null; };
  const meus = new Map(nicks.map((n) => [limpo(n.nick), n.id]));
  const r = { vendas: [], minhas: [], lidas: 0, leilao: 0, puladas: 0, desconhecidos: new Set(), de: null, ate: null };
  for (const c of linhas) {
    if (c.length < 5) continue;
    const v = (k) => (col[k] < 0 ? '' : c[col[k]] ?? '');
    const em = dataDe(v('data')); const bruto = num(v('total'));
    const moeda = /^(coin|gold|moeda)/.test(limpo(v('moeda'))) ? 'gold' : /^(gem|orb)/.test(limpo(v('moeda'))) ? 'orb' : null;
    if (!em || !(bruto > 0) || !moeda) { r.puladas++; continue; }
    r.lidas++;
    r.de = Math.min(r.de ?? em, em); r.ate = Math.max(r.ate ?? em, em);
    let nome = String(v('item')).trim();
    if (LEILAO.test(limpo(nome))) { r.leilao++; continue; } // leilão de conta banida não é preço de mercado
    const tipo = limpo(v('tipo'));
    const base = { m: moeda, v: Math.round(bruto), em };
    let minha;
    if (/^pok/.test(tipo) || (num(v('nivel')) > 0 && !/^item/.test(tipo))) {
      nome = nome.replace(/^✨?\s*(shiny\s+)?/i, '').replace(/\s+(?:nv|lv|n[ií]vel|level)\.?\s*[\d.,]+\s*$/i, '').trim();
      const e = porNome(nome);
      const l = num(v('nivel')); const n = num(v('nota'));
      if (!e || !(l > 0)) { if (!e) r.desconhecidos.add(nome); r.puladas++; continue; }
      const x = { e, l, n: n ?? 0, p: num(v('potencia')) || 1, q: num(v('qualidade')) || 1, s: limpo(v('shiny')) ? 1 : 0, z: 0, a: 0, r: 0 };
      if (n !== null) r.vendas.push({ ...x, ...base, pid: null });
      minha = { tipo: 'pokemon', nome, qtd: 1, pid: digital(e, { ...x, iv: num(v('iv')) }), nivel: l };
    } else if (/^item/.test(tipo)) {
      const q = num(v('qtd')) || 1;
      r.vendas.push({ ...base, nome, q });
      minha = { tipo: 'item', nome, qtd: q, pid: null, nivel: null };
    } else continue; // diamantes
    for (const [k, lado] of [['vendedor', 'venda'], ['comprador', 'compra']]) {
      const id = meus.get(limpo(v(k)));
      if (id === undefined) continue;
      r.minhas.push({ ...minha, conta: id, em, lado, moeda, bruto: base.v, valor: lado === 'venda' ? N.liquido(base.v, moeda, N.regrasPara(minha.tipo)) : base.v });
    }
  }
  r.desconhecidos = [...r.desconhecidos].slice(0, 8);
  if (!r.lidas) throw new Error('A planilha veio sem nenhuma venda.');
  return r;
}

module.exports = { lerPlanilha, parecePlanilha, digital };
