// Contas do mercado, sem nada de Electron nem de rede (dá para testar sozinho e rodar dentro da página do jogo).
//   - taxas: quanto sobra de uma venda (conferido em 92 vendas reais da conta: 42 em coins e 50 em gemas);
//   - preço justo: a partir das VENDAS FEITAS da mesma espécie, dando mais peso às mais parecidas e às mais recentes;
//   - decisão de compra: só vale se sobrar lucro depois da taxa de venda, da diária do anúncio e da margem pedida.
(function (raiz) {
  'use strict';

  const DIA_MS = 86400000;

  // Regras do jogo (chegam no `welcome.mercado`; estes são os valores de dezembro de 2026, usados até a mensagem chegar)
  const REGRAS_PADRAO = {
    taxaDiaria: 100000, diasMin: 1, diasMax: 30, precoMinOrb: 2, precoMinGold: 2, taxaGoldPct: 15, taxaOrbPct: 13,
    faixasOrb: [{ ate: 500, pct: 13 }, { ate: 5000, pct: 10 }, { ate: null, pct: 7.5 }],
    cooldownCompraMs: 120000, esperaEditarItemMin: 30, reanuncioMin: 30, maxAnunciosPokemon: 10,
    pokemonMin: { level: 50, nota: 3.5 },
  };

  const num = (x, padrao = 0) => (Number.isFinite(Number(x)) && x !== null && x !== '' ? Number(x) : padrao);

  // O que o vendedor recebe. Coins: 15% fixos. Gemas: por faixas, como imposto de renda (13% até 500, 10% até 5.000, 7,5% acima).
  function liquido(bruto, moeda, regras = REGRAS_PADRAO) {
    bruto = Math.max(0, Math.floor(num(bruto)));
    if (moeda !== 'orb') return Math.floor(bruto * (100 - num(regras.taxaGoldPct, 15)) / 100 + 1e-9);
    const faixas = Array.isArray(regras.faixasOrb) && regras.faixasOrb.length ? regras.faixasOrb : [{ ate: null, pct: num(regras.taxaOrbPct, 13) }];
    let taxa = 0;
    let de = 0;
    for (const f of faixas) {
      const ate = f.ate === null || f.ate === undefined ? Infinity : Number(f.ate);
      if (bruto > de) taxa += (Math.min(bruto, ate) - de) * num(f.pct) / 100;
      de = ate;
      if (bruto <= ate) break;
    }
    return Math.floor(bruto - taxa + 1e-9);
  }

  // As faixas de 13%, 10% e 7,5% são só de Pokémon: item vendido em gemas paga 15% em qualquer valor
  const regrasPara = (tipo, regras = REGRAS_PADRAO) => (tipo === 'item' ? { ...regras, taxaOrbPct: 15, faixasOrb: [{ ate: null, pct: num(regras?.taxaItemOrbPct, 15) }] } : regras ?? REGRAS_PADRAO);

  // Menor preço de venda que deixa pelo menos `alvo` líquido
  function brutoPara(alvo, moeda, regras = REGRAS_PADRAO) {
    alvo = Math.max(0, Math.ceil(num(alvo)));
    let lo = alvo;
    let hi = Math.ceil(alvo * 1.25) + 2;
    while (lo < hi) {
      const meio = Math.floor((lo + hi) / 2);
      if (liquido(meio, moeda, regras) >= alvo) hi = meio; else lo = meio + 1;
    }
    return lo;
  }

  // Uma linha do histórico geral (ou um anúncio, ou um Pokémon da bolsa) no formato usado nas contas
  function deFicha(f, extra = {}) {
    return {
      e: num(f.speciesId), l: num(f.level, 1), n: num(f.nota), p: num(f.potencia, 1), q: num(f.quality, 1), s: f.shiny ? 1 : 0,
      z: f.tmElemental ? 1 : 0, a: f.tmAoe ? 1 : 0, r: num(f.refinoTotal), ...extra,
    };
  }

  // Escalas da semelhança (em cada característica, a diferença que já reduz bem o peso). Ajustadas nas vendas reais.
  const ESCALAS = { nota: 0.2, lnNivel: 0.3, potencia: 1, refino: 3, meiaVidaDias: 4 };

  function peso(alvo, v, agora, k = ESCALAS) {
    if (alvo.s !== v.s || alvo.z !== v.z || alvo.a !== v.a) return 0; // shiny e TMs mudam o preço de patamar
    if ((alvo.p >= 5) !== (v.p >= 5)) return 0; // P5 é outro mercado
    const dn = (alvo.n - v.n) / k.nota;
    const dl = (Math.log(alvo.l) - Math.log(v.l)) / k.lnNivel;
    const dp = (alvo.p - v.p) / k.potencia;
    const dr = (alvo.r - v.r) / k.refino;
    const idade = Math.max(0, agora - v.em) / DIA_MS;
    return Math.exp(-(dn * dn + dl * dl + dr * dr + 0.15 * dp * dp) / 2) * Math.pow(0.5, idade / k.meiaVidaDias);
  }

  function quantilPonderado(pares, q) { // pares: [valor, peso] já ordenados por valor
    const total = pares.reduce((s, x) => s + x[1], 0);
    let soma = 0;
    for (const [v, w] of pares) { soma += w; if (soma >= q * total) return v; }
    return pares.length ? pares[pares.length - 1][0] : null;
  }

  // Preço justo de um Pokémon numa moeda. `vendas`: linhas { e,l,n,p,q,s,z,a,r, m, v, em }.
  // justo = o meio das vendas parecidas; baixo = preço em que 3 de cada 4 saíram igual ou mais caro (é o que o app usa para revender).
  function estimar(alvo, vendas, moeda, agora = Date.now(), k = ESCALAS) {
    const pares = [];
    let s1 = 0;
    let s2 = 0;
    for (const v of vendas) {
      if (v.e !== alvo.e || v.m !== moeda || !(v.v > 0) || v.em > agora) continue;
      const w = peso(alvo, v, agora, k);
      if (w < 0.02) continue;
      pares.push([v.v, w, v]);
      s1 += w;
      s2 += w * w;
    }
    if (!pares.length) return { justo: null, baixo: null, alto: null, n: 0, nEf: 0, dispersao: null, confianca: 'nenhuma', exemplos: [] };
    pares.sort((x, y) => x[0] - y[0]);
    const nEf = s1 * s1 / s2;
    const justo = quantilPonderado(pares, 0.5);
    const baixo = quantilPonderado(pares, 0.25);
    const alto = quantilPonderado(pares, 0.75);
    const dispersao = Math.log(alto / baixo);
    const confianca = nEf >= 8 && dispersao < 0.5 && s1 >= 3 ? 'alta' : nEf >= 4 && dispersao < 0.9 && s1 >= 1.2 ? 'media' : 'baixa';
    const exemplos = [...pares].sort((x, y) => y[1] - x[1]).slice(0, 5).map((x) => x[2]);
    return { justo, baixo, alto, n: pares.length, nEf, dispersao, confianca, exemplos };
  }

  // Preço unitário típico de um item (vendas { nome, q, m, v, em }: v = total da venda). Mesma ideia: o meio e o quarto de baixo.
  function estimarItem(nome, vendas, moeda, agora = Date.now(), meiaVidaDias = 2) {
    const pares = [];
    let s1 = 0;
    let s2 = 0;
    for (const v of vendas) {
      if (v.nome !== nome || v.m !== moeda || !(v.v > 0) || !(v.q > 0) || v.em > agora) continue;
      const w = Math.pow(0.5, (agora - v.em) / DIA_MS / meiaVidaDias);
      if (w < 0.02) continue;
      pares.push([v.v / v.q, w]);
      s1 += w;
      s2 += w * w;
    }
    if (!pares.length) return { justo: null, baixo: null, alto: null, n: 0, nEf: 0, dispersao: null, confianca: 'nenhuma', exemplos: [] };
    pares.sort((x, y) => x[0] - y[0]);
    const nEf = (s1 * s1) / s2;
    const justo = quantilPonderado(pares, 0.5);
    const baixo = quantilPonderado(pares, 0.25);
    const alto = quantilPonderado(pares, 0.75);
    const dispersao = Math.log(alto / baixo);
    return { justo, baixo, alto, n: pares.length, nEf, dispersao, confianca: nEf >= 6 && dispersao < 0.35 ? 'alta' : nEf >= 3 && dispersao < 0.6 ? 'media' : 'baixa', exemplos: [] };
  }

  // Item igual ao de todo mundo só vende depois dos mais baratos. O preço de saída para no ponto em que já há à venda,
  // mais barato que ele, mais de um quarto do que o jogo vende por dia. `linhas`: as outras ofertas do mesmo item.
  function saidaItem(est, linhas, porDia) {
    if (!est || est.baixo === null) return est;
    let unidades = 0;
    for (const l of [...linhas].sort((a, b) => a.preco - b.preco)) {
      unidades += num(l.qtd, 1);
      if (unidades <= num(porDia) / 4) continue;
      return { ...est, baixo: Math.min(est.baixo, l.preco), justo: Math.min(est.justo, l.preco), limitado: l.preco < est.justo };
    }
    return est;
  }

  // Pedras de evolução e afins ("Earth Stone"). Fragmentos ("Shiny Stone Fragment") são outra coisa e se negociam bem.
  const ehPedra = (nome) => /\bstone$/i.test(String(nome ?? '').trim());

  // Comprar em coins e vender em gemas: vale a pena? `est` é o preço em gemas. O lucro sai em coins, pelo câmbio, para comparar com a venda em coins.
  function analisarGemas({ oferta, est, cambio: taxa, regras = REGRAS_PADRAO, cfg = {}, qtd = 1 }) {
    regras = regrasPara(oferta.tipo, regras);
    if (oferta.moeda !== 'gold' || !(taxa > 0) || !est || est.baixo === null) return null;
    const custo = oferta.preco * qtd;
    const diarias = oferta.tipo === 'pokemon' ? num(regras.taxaDiaria, 100000) * num(cfg.diasAnuncio, 2) : 0;
    const receberGemas = liquido(Math.floor(est.baixo) * qtd, 'orb', regras);
    const receber = receberGemas * taxa;
    const lucro = receber - custo - diarias;
    const margem = custo > 0 ? (lucro / custo) * 100 : 0;
    const base = { custo, diarias, receber, receberGemas, lucro, lucroGemas: lucro / taxa, margem, desconto: (1 - oferta.preco / (est.justo * taxa)) * 100, vender: 'orb', cambio: taxa };
    if (Math.floor(est.baixo) < num(regras.precoMinOrb, 2)) return { ...base, ok: false, motivo: 'vale menos que o preço mínimo em gemas' };
    if (NIVEL_CONFIANCA[est.confianca] < NIVEL_CONFIANCA[cfg.confiancaMin ?? 'alta']) return { ...base, ok: false, motivo: `preço em gemas ainda incerto (${est.n} vendas parecidas)` };
    if (margem < num(cfg.margemMin, 25)) return { ...base, ok: false, motivo: 'vender em gemas também não rende o mínimo' };
    return { ...base, ok: true, motivo: '' };
  }
  // Entre vender em coins e em gemas, fica com gemas só se render pelo menos 10% a mais (o câmbio balança)
  const melhorSaida = (coins, gemas) => (gemas?.ok && (!coins.ok || gemas.receber > coins.receber * 1.1) ? gemas : coins);

  // Quantas coins vale uma gema, pelos itens vendidos nas duas moedas (só informação: o programa não troca moeda sozinho)
  function cambio(vendasItens, agora = Date.now()) {
    const nomes = new Set(vendasItens.map((v) => v.nome).filter((x) => !ehPedra(x))); // pedra em gemas é troca combinada, não preço
    const taxas = [];
    for (const nome of nomes) {
      const g = estimarItem(nome, vendasItens, 'gold', agora);
      const o = estimarItem(nome, vendasItens, 'orb', agora);
      if (g.n >= 3 && o.n >= 3 && o.justo >= 3) taxas.push([g.justo / o.justo, Math.min(g.nEf, o.nEf)]);
    }
    if (!taxas.length) return null;
    taxas.sort((a, b) => a[0] - b[0]);
    return quantilPonderado(taxas, 0.5);
  }

  const NIVEL_CONFIANCA = { nenhuma: 0, baixa: 1, media: 2, alta: 3 };

  // Vale a pena comprar esta oferta para revender na mesma moeda? Conta com o preço BAIXO (não com o do meio), para errar para menos.
  // oferta: { tipo, preco (por unidade), qtd, moeda }; cfg: { margemMin (%), confiancaMin, diasAnuncio }
  function analisar({ oferta, est, regras = REGRAS_PADRAO, cfg = {}, qtd = 1 }) {
    regras = regrasPara(oferta.tipo, regras);
    const moeda = oferta.moeda;
    const custo = oferta.preco * qtd;
    const diarias = oferta.tipo === 'pokemon' ? num(regras.taxaDiaria, 100000) * num(cfg.diasAnuncio, 2) : 0; // sempre em coins
    if (!est || est.baixo === null) return { ok: false, motivo: 'sem vendas parecidas para comparar', custo, diarias, lucro: null, margem: null, desconto: null };
    const receber = liquido(Math.floor(est.baixo) * qtd, moeda, regras);
    const lucro = receber - custo - (moeda === 'gold' ? diarias : 0);
    const margem = custo > 0 ? (lucro / custo) * 100 : 0;
    const desconto = (1 - oferta.preco / est.justo) * 100;
    const base = { custo, diarias, receber, lucro, margem, desconto };
    if (NIVEL_CONFIANCA[est.confianca] < NIVEL_CONFIANCA[cfg.confiancaMin ?? 'alta']) return { ...base, ok: false, motivo: `preço justo ainda incerto (${est.n} vendas parecidas)` };
    if (lucro <= 0) return { ...base, ok: false, motivo: 'não sobra lucro depois da taxa' };
    if (margem < num(cfg.margemMin, 25)) return { ...base, ok: false, motivo: `lucro de ${Math.floor(margem)}%, abaixo do mínimo` };
    return { ...base, ok: true, motivo: '' };
  }

  // Quantas unidades cabem nos limites. lim: { porCompra, porDia, reserva }, gasto: já gasto hoje nesta moeda, saldo: o que há na conta.
  function cabe({ preco, qtd = 1, lim, gasto = 0, saldo = 0, diarias = 0 }) {
    const livre = Math.min(num(lim.porCompra), num(lim.porDia) - gasto, saldo - num(lim.reserva) - diarias);
    if (!(preco > 0) || livre < preco) {
      const motivo = preco > num(lim.porCompra) ? 'passa do limite por compra' : preco > num(lim.porDia) - gasto ? 'passa do limite do dia' : 'mexeria na reserva da conta';
      return { qtd: 0, motivo };
    }
    return { qtd: Math.min(qtd, Math.floor(livre / preco)), motivo: '' };
  }

  // Preços de um anúncio: começa no preço justo e nunca desce do piso (custo + diárias + a margem mínima de saída, já com a taxa).
  function precosDeVenda({ custo = 0, moeda, est, regras = REGRAS_PADRAO, margemSaida = 5, diarias = 0 }) {
    const minimo = moeda === 'orb' ? num(regras.precoMinOrb, 2) : num(regras.precoMinGold, 2);
    const piso = Math.max(minimo, brutoPara(custo * (1 + margemSaida / 100) + (moeda === 'gold' ? diarias : 0), moeda, regras));
    const alvo = est && est.justo ? Math.floor(est.justo) : piso;
    return { inicial: Math.max(piso, alvo, minimo), piso };
  }

  // Próximo preço quando o anúncio encalha: desce `passoPct` por vez, até o piso
  function proximoPreco(atual, piso, passoPct = 5) {
    const novo = Math.max(piso, Math.floor(atual * (1 - passoPct / 100)));
    return novo < atual ? novo : atual;
  }

  const api = { DIA_MS, REGRAS_PADRAO, regrasPara, ESCALAS, num, liquido, brutoPara, deFicha, peso, quantilPonderado, estimar, estimarItem, saidaItem, ehPedra, cambio, analisar, analisarGemas, melhorSaida, cabe, precosDeVenda, proximoPreco, NIVEL_CONFIANCA };
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  else raiz.NucleoMercado = api;
})(typeof window === 'object' ? window : globalThis);
