// O ranking em cartas: os Pokémons mais fortes do jogo, com o dono e, se estiver à venda, o preço.
// De onde vem: o registro de P5 e o de Shiny (que têm todos os do servidor), a vitrine do RMT (qualquer Pokémon à venda) e a lista Pokemon
// Forte. O jogo não mostra em lista nenhuma os P1 a P4 comuns que não estão à venda: esses só aparecem quando alguém anuncia.
// Cada lista vem em páginas, do maior para o menor. Ele lê as primeiras e só pede mais uma se ela ainda puder mudar o que está na tela.
const { nomeDe, especieDe, carregar, STATS } = require('./motor-pvp');
const { abrir } = require('./guarda');
const J = require('./nota-jogo');
const G = require('./nota-geral');
const { pesosDosIvs } = require('./nucleo-ficha');
const { comumDe } = require('./figuras');

const PASSO = 30;
const MAX_GUARDADOS = 30000;
const MAX_SITE = 25000; // mais que isso pesaria no celular de quem abre o site
const CHEIA_VALE = 3 * 3600e3;
const VOLTA_VALE = 6 * 3600e3; // terminou de ler todos os Shiny e P5: só recomeça depois disto
const ANUNCIO_VALE = CHEIA_VALE + 3600e3; // o anúncio vale até a próxima volta cheia; se for vendido antes, sai pela Tabela de preços
const SESSAO_VALE = 10 * 60e3;
const VALE_POS = 48 * 3600e3; // depois disso o nível dos outros já mudou demais para dizer a posição
const VALE_LISTA = 7 * 24 * 3600e3; // Shiny e P5 ficam na lista do jogo para sempre: quem foi visto há poucos dias continua valendo
const MAX_PAGINAS = 12;
// 24 por página. O primeiro grupo de cada volta é o que mais importa
const RMT_CHEIA = [{ nome: 'shiny', soShiny: true, por: 'nivel', paginas: 90 }, { nome: 'p5', soP5: true, por: 'nivel', paginas: 60 }, { nome: 'total', por: 'nivel', paginas: 40 }, { nome: 'total', por: 'nota', paginas: 12 }];
// Por preço, para quem procura no site quanto pode gastar: em cada faixa, os de nível mais alto e os que nasceram melhores. As pontas são as mesmas dos atalhos do site.
const FAIXAS_RMT = [['orb', 1, 100], ['orb', 101, 500], ['orb', 501, 2e3], ['orb', 2001, 1e4], ['gold', 1, 1e7], ['gold', 1e7 + 1, 5e7], ['gold', 5e7 + 1, 2e8], ['gold', 2e8 + 1, 1e9], ['gold', 1e9 + 1, 0]];
const RMT_FAIXAS = FAIXAS_RMT.flatMap(([moeda, precoMin, precoMax]) => [{ nome: null, moeda, precoMin, precoMax, por: 'nivel', paginas: 4 }, { nome: null, moeda, precoMin, precoMax, por: 'nota', paginas: 2 }]);
const RMT_LEVE = [{ nome: 'shiny', soShiny: true, paginas: 10 }, { nome: 'p5', soP5: true, paginas: 8 }, { nome: 'total', paginas: 5 }];
const CAMPOS = ['id', 'speciesId', 'level', 'quality', 'potencia', 'shiny', 'nota', 'poder', 'ivs', 'refino', 'refinoTotal', 'tmElemental', 'tmFisico', 'tmAoe', 'zmoveInicial', 'desmoralizado'];
const tres = (v) => { const k = 10 ** Math.max(0, Math.floor(Math.log10(Math.max(1, v))) - 2); return Math.round(v / k) * k; }; // três algarismos bastam para um valor estimado
const temIvs = (f) => !!f?.ivs && STATS.every((k) => Number(f.ivs[k]) >= 1);
const compacta = (f) => { const o = {}; for (const k of CAMPOS) if (f[k] !== undefined && f[k] !== null && f[k] !== false) o[k] = f[k]; o.speciesId = Number(f.speciesId); o.level = Number(f.level); return o; };
const chaveDe = (f, dono) => (f.id ? `i${f.id}` : `${String(dono).toLowerCase()}|${f.speciesId}|${f.level}`);
// O jogo manda o Pokémon Forte sem número nem IVs. O mesmo Pokémon tem sempre a mesma força (poder ÷ nível), mesmo depois de subir.
const forcaDe = (f) => (J.poderDe(f) ?? 0) / Number(f.level);
const mesmo = (a, b) => { const [x, y] = [forcaDe(a), forcaDe(b)]; return x > 0 && y > 0 && Math.abs(x - y) / y < (a.poder && b.poder ? 0.0015 : 0.004); };
const vale = (x, agora) => agora - x.em < (x.f.shiny || Number(x.f.potencia) >= 5 ? VALE_LISTA : VALE_POS);
const baixo = (s) => String(s).toLowerCase();
const maximos = new Map(); // espécie|potência|shiny → força máxima
const maximo = (e, p, s) => { const k = `${e}|${p}|${s ? 1 : 0}`; if (!maximos.has(k)) maximos.set(k, J.forcaMax(e, p, s)); return maximos.get(k); };
let todas = null;
const especies = () => (todas ??= [...new Set([...carregar().U.SPECIES.values()].map((e) => e.id))]);
// 'geral' é a nota geral; lê do jogo as mesmas páginas que 'forte' (as listas só ordenam por nível, nota de nascença e recentes)
const lei = (f) => (f.ordem === 'geral' ? { ...f, ordem: 'forte' } : f);
const ORDEM = { geral: { de: (x) => x.geral }, forte: { criterio: 'nivel', de: (x) => x.poder, daLista: (f) => Number(f.level) || 0, teto: (nivel) => nivel * 10 }, nota: { criterio: 'nota', de: (x) => x.nota, daLista: (f) => J.notaCerta(f) ?? (Number(f.nota) || 0), teto: (nota) => nota } };

// O Z-Move no site: 1 é o lado físico, 2 é o especial
const ladoDoZ = (f) => { const z = temIvs(f) ? G.zDe(f) : null; return z ? (z === 'F' ? 1 : 2) : 0; };
class Ranking {
  // consultas: quem pergunta ao jogo; meus(): os nicks das suas contas; aoVender(linhas): os anúncios achados; aoMudar(): algo novo na lista
  constructor({ arquivo, consultas, meus = () => [], aoVender = () => {}, aoMudar = () => {}, gravarEm = 0 }) {
    Object.assign(this, { consultas, meus, aoVender, aoMudar, gravarEm });
    this.guarda = abrir(arquivo, { p: {} }, { compacto: true });
    this.sessoes = new Map(); this.versao = 0; this.andando = null; this.leitura = null; this.unir();
  }
  // Com milhares de Pokémons, gravar a cada página pesa no disco: junta e grava de vez em quando
  gravar() { if (!this.gravarEm) { this.guarda.set(this.guarda.get()); return; } this.relogio ??= setTimeout(() => { this.relogio = null; this.guarda.set(this.guarda.get()); }, this.gravarEm); }
  // Poder, nota do jogo e nota geral de cada ficha, feitos uma vez só
  forca(f) { this.contas ??= new WeakMap(); let c = this.contas.get(f); if (!c) { c = { poder: J.poderDe(f), nota: J.notaCerta(f), geral: G.notaGeral(f) }; this.contas.set(f, c); } return c; }
  // Os da mesma espécie e do mesmo dono, sem percorrer todos
  irmaosDe(e, dono) {
    const d = this.guarda.get().p; if (!this.donos) { this.donos = new Map(); for (const [k, x] of Object.entries(d)) this.anotar(k, x); }
    const c = `${e}|${baixo(dono)}`; const l = this.donos.get(c); if (!l) return []; const out = []; for (const k of l) { const x = d[k]; if (x && x.f.speciesId === e && baixo(x.d) === baixo(dono)) out.push([k, x]); else l.delete(k); } return out;
  }
  anotar(k, x) { const c = `${x.f.speciesId}|${baixo(x.d)}`; const l = this.donos.get(c); if (l) l.add(k); else this.donos.set(c, new Set([k])); }
  ver(ficha, dono, { anuncio = null, lista = null, em = Date.now() } = {}) {
    if (!especieDe(ficha?.speciesId) || !(Number(ficha.level) >= 1)) return null;
    const d = this.guarda.get().p; const k = chaveDe(ficha, dono); const a = d[k]; const f = compacta(ficha);
    // a linha do Pokémon Forte vem sem número: se for um que já conheço (mesmo dono, espécie e força), atualiza ele em vez de repetir
    const irmaos = this.irmaosDe(f.speciesId, dono).filter(([q, x]) => q !== k && (x.f.level === f.level || mesmo(x.f, f)));
    if (f.id) { for (const [q, x] of irmaos) if (!x.f.id) delete d[q]; }
    else { const igual = irmaos.find(([, x]) => x.f.id); if (igual) { if (f.poder && f.level >= igual[1].f.level) { igual[1].f = { ...igual[1].f, level: f.level, poder: f.poder }; } igual[1].em = em; return igual[0]; } for (const [q] of irmaos) delete d[q]; }
    d[k] = { f: a && temIvs(a.f) && !temIvs(f) ? { ...a.f, level: f.level, ...(f.poder ? { poder: f.poder } : {}) } : f, d: dono ?? a?.d ?? null, em, ...(anuncio ? { a: anuncio } : {}), l: [...new Set([...(a?.l ?? []), ...(lista ? [lista] : [])])] };
    if (d[k].f !== f && !f.poder) delete d[k].f.poder; // o poder guardado era de outro nível
    this.anotar(k, d[k]);
    return k;
  }
  // Tira os repetidos guardados por versões antigas
  unir() {
    const d = this.guarda.get().p; const por = new Map();
    for (const [k, x] of Object.entries(d)) { const g = `${baixo(x.d)}|${x.f.speciesId}`; const l = por.get(g); if (l) l.push([k, x]); else por.set(g, [[k, x]]); }
    for (const l of por.values()) for (const [k, x] of l) if (!x.f.id && l.some(([q, y]) => q !== k && d[q] && (y.f.id || y.em > x.em) && (y.f.level === x.f.level || mesmo(y.f, x.f)))) delete d[k];
  }
  // f: { busca, nomes, tipo, ordem: 'geral' | 'forte' | 'nota', venda, quais: 'todos' | 'p5' | 'shiny' }
  limpo(f = {}) {
    const nomes = [...new Set((Array.isArray(f.nomes) && f.nomes.length ? f.nomes : [f.busca ?? '']).map((x) => String(x).trim().slice(0, 32)))].slice(0, 6);
    return { nomes: nomes.length ? nomes : [''], tipo: /^[A-Z]{3,10}$/.test(f.tipo ?? '') ? f.tipo : '', ordem: ['geral', 'nota'].includes(f.ordem) ? f.ordem : 'forte', venda: !!f.venda, quais: ['p5', 'shiny'].includes(f.quais) ? f.quais : 'todos' };
  }
  serve(x, f) {
    const n = (nomeDe(x.f.speciesId) ?? '').toLowerCase();
    return (!f.nomes[0] || f.nomes.some((y) => n.includes(y.toLowerCase()))) && (!f.tipo || especieDe(x.f.speciesId).t.includes(f.tipo)) && (f.quais !== 'p5' || Number(x.f.potencia) >= 5) && (f.quais !== 'shiny' || x.f.shiny);
  }
  achados(f) {
    const agora = Date.now(); const s = this.sessoes.get(JSON.stringify(lei(f))); const meus = new Set(this.meus().map((x) => String(x).toLowerCase())); const l = [];
    for (const [k, x] of Object.entries(this.guarda.get().p)) {
      if (!this.serve(x, f)) continue;
      const a = x.a && agora - x.em < ANUNCIO_VALE ? x.a : null;
      if (f.venda && (!a || (s?.pronta && x.em < s.em))) continue;
      const c = this.forca(x.f); const nota = c.nota ?? x.f.nota ?? null; const poder = c.poder;
      l.push({ k, f: x.f, dono: x.d, em: x.em, anuncio: a, nota, poder, geral: c.geral, meu: meus.has(String(x.d).toLowerCase()) });
    }
    const v = ORDEM[f.ordem].de;
    return l.filter((x) => v(x) !== null && v(x) !== undefined).sort((p, q) => v(q) - v(p) || (q.nota ?? 0) - (p.nota ?? 0) || q.f.level - p.f.level);
  }
  // O que há para mostrar agora. Se a leitura ainda não foi feita (ou já é antiga), começa em segundo plano.
  top(pedido, { mostrar = PASSO, novo = false } = {}) {
    const f = this.limpo(pedido); const alvo = Math.min(300, Math.max(PASSO, Number(mostrar) || PASSO)); const s = this.sessao(f, novo);
    if (alvo > s.alvo) { s.alvo = alvo; s.pronta = false; }
    if (!s.pronta && !s.erro) this.andar(s);
    const l = this.achados(f);
    return { em: s.em, pronta: s.pronta, erro: s.erro, totais: Object.fromEntries(s.fontes.filter((x) => x.total !== null && !x.busca).map((x) => [x.lista, x.total])), achados: l.length, mais: l.length > alvo || s.fontes.some((x) => !x.fim), linhas: l.slice(0, alvo).map((x, i) => ({ pos: i + 1, posicoes: this.posicoes(x.f, x.k), k: x.k, dono: x.dono, meu: x.meu, anuncio: x.anuncio, em: x.em, nota: x.nota, poder: x.poder, especie: x.f.speciesId, nome: nomeDe(x.f.speciesId), tipos: especieDe(x.f.speciesId).t, shiny: !!x.f.shiny, potencia: Number(x.f.potencia) || null, nivel: x.f.level, temIvs: temIvs(x.f) })) };
  }
  sessao(pedida, novo) {
    const f = lei(pedida); const k = JSON.stringify(f); const a = this.sessoes.get(k);
    if (a && !novo && !(a.erro && Date.now() - a.em > 20e3) && Date.now() - a.em < SESSAO_VALE) return a;
    const listas = f.quais === 'todos' ? ['p5', 'shiny', 'rmt'] : [f.quais];
    const s = { f, em: Date.now(), alvo: PASSO, pronta: false, erro: null, indo: false, novo, fontes: [
      ...(f.ordem === 'forte' && !f.nomes[0] && !f.venda && f.quais === 'todos' ? [{ lista: 'forte', busca: '', pag: 0, fim: false, ultimo: null, total: null }] : []),
      ...f.nomes.flatMap((busca) => listas.map((lista) => ({ lista, busca, pag: 0, fim: false, ultimo: null, total: null })))] };
    this.sessoes.set(k, s); if (this.sessoes.size > 60) this.sessoes.delete(this.sessoes.keys().next().value);
    return s;
  }
  // A próxima página que ainda pode mudar o que está na tela, ou null
  proxima(s) {
    const o = ORDEM[s.f.ordem]; const l = this.achados(s.f).filter((x) => x.em >= s.em); const corte = l.length >= s.alvo ? o.de(l[s.alvo - 1]) : -1; const max = MAX_PAGINAS + 2 * Math.ceil(s.alvo / PASSO);
    const nivel = (lista, busca) => { const x = s.fontes.find((y) => y.lista === lista && y.busca === busca); return !x ? Infinity : x.fim ? 0 : x.ultimo ?? Infinity; };
    const teto = (x) => (x.fim ? 0 : x.ultimo === null ? Infinity : s.f.ordem === 'nota' ? o.teto(x.ultimo) : this.tetoDa(x.lista, { p5: nivel('p5', x.busca), shiny: nivel('shiny', x.busca), rmt: nivel('rmt', x.busca) }, s.f.quais, (e) => (!s.f.tipo || especieDe(e).t.includes(s.f.tipo)) && (!x.busca || baixo(nomeDe(e)).includes(baixo(x.busca)))));
    return s.fontes.filter((x) => !x.fim && x.pag < max && teto(x) > corte).sort((a, b) => teto(b) - teto(a) || a.pag - b.pag)[0] ?? null;
  }
  // O maior poder que ainda pode estar escondido numa lista lida até o nível n: nível × 10 × a força máxima de quem só ela mostraria
  tetoDa(lista, n, quais, serve) {
    const vezes = (nivel, p, s) => (nivel ? nivel * 10 * this.maiorForca(p, s, serve) : 0);
    if (lista === 'p5') return Math.max(vezes(n.p5, 5, false), quais === 'p5' || n.p5 <= n.shiny ? vezes(n.p5, 5, true) : 0);
    if (lista === 'shiny') return quais === 'shiny' ? vezes(n.shiny, 5, true) : Math.max(vezes(n.shiny, 4, true), n.shiny < n.p5 ? vezes(n.shiny, 5, true) : 0);
    return lista === 'rmt' ? vezes(n.rmt, 4, false) : Infinity;
  }
  maiorForca(p, s, serve) { let m = 0; for (const e of especies()) if (serve(e)) m = Math.max(m, maximo(e, p, s)); return m; }
  async andar(s) {
    if (s.indo) return;
    s.indo = true; this.andando = s;
    try {
      for (let x = this.proxima(s); x; x = this.proxima(s)) {
        if (this.andando !== s) return; // você pediu outra coisa: esta fica guardada pela metade
        await this.lerPagina(s, x);
      }
      s.pronta = true; s.novo = false; this.sumiram(s);
    } catch (e) { s.erro = e.message; } finally { s.indo = false; if (this.andando === s) this.andando = null; this.enxugar(); this.gravar(); this.mudou(); }
  }
  async lerPagina(s, x) {
        const o = ORDEM[s.f.ordem]; const r = await this.consultas.lista(x.lista === 'forte' ? { lista: 'forte' } : { lista: x.lista, busca: x.busca, tipos: s.f.tipo ? [s.f.tipo] : [], soAVenda: s.f.venda, ordem: 'recentes', criterios: [o.criterio], pagina: x.pag }, s.novo);
        const vendas = [];
        for (const y of r.linhas) { this.ver(x.lista === 'forte' ? { ...y, poder: Number(y.valor) || undefined } : x.lista === 'p5' ? { ...y, potencia: y.potencia ?? 5 } : x.lista === 'shiny' ? { ...y, shiny: true } : y, y.dono, { anuncio: y.anuncio, lista: x.lista }); if (y.anuncio) vendas.push(y); }
        if (vendas.length) this.aoVender(vendas);
        x.pag++; x.total = r.total || x.total; x.fim = x.lista === 'forte' || !r.linhas.length || r.linhas.length < r.porPagina || x.pag * r.porPagina >= r.total;
        if (r.linhas.length) x.ultimo = Math.min(...r.linhas.map((y) => o.daLista(y)));
        if (x.lista === 'forte' && r.linhas.length) x.menor = Math.min(...r.linhas.map((y) => Number(y.valor) || 0));
        // até onde cada lista foi lida: é o que permite dizer uma posição com certeza
        if (x.lista === 'forte' && x.menor) this.leu('forte||', x.menor, s.em);
        if (x.lista !== 'forte' && s.f.ordem === 'forte' && !s.f.venda) this.leu(`${x.lista}|${s.f.tipo}|${baixo(x.busca)}`, x.fim ? 0 : x.ultimo, s.em);
        this.mudou();
  }
  // Uma leitura nova e curta não apaga uma mais funda que ainda vale
  leu(k, n, em) { const c = (this.guarda.get().c ??= {}); c[k] = [{ n, em }, ...(c[k] ?? []).filter((y) => y.em !== em && y.n < n && em - y.em < VALE_POS)].slice(0, 4); for (const q of Object.keys(c)) if (em - c[q][0].em > VALE_POS && !c[q].some((y) => em - y.em < VALE_POS)) delete c[q]; }
  mudou() { this.versao++; this.aoMudar(); }
  // Quem estava guardado e deveria ter aparecido nas páginas lidas agora, mas não apareceu: subiu de nível, evoluiu, foi vendido ou solto
  sumiram(s) {
    const d = this.guarda.get().p; const o = ORDEM[s.f.ordem];
    // anúncio que deveria ter aparecido e não apareceu: foi vendido ou tirado. Quem só existia aqui pelo anúncio sai junto.
    for (const x of s.fontes) if (x.lista === 'rmt') for (const [k, y] of Object.entries(d)) if (y.a && y.em < s.em && this.serve(y, { ...s.f, nomes: [x.busca] }) && (x.fim || (x.ultimo !== null && o.daLista(y.f) > x.ultimo))) { delete y.a; if (y.l?.every((q) => q === 'rmt')) delete d[k]; }
    if (s.f.venda) return;
    for (const x of s.fontes) if (x.lista === 'forte' && x.menor) for (const [k, y] of Object.entries(d)) if (!y.f.id && y.em < s.em && (y.f.poder ?? 0) >= x.menor) delete d[k];
    for (const x of s.fontes) if (x.lista === 'p5' || x.lista === 'shiny') for (const [k, y] of Object.entries(d)) if (y.em < s.em && y.l?.includes(x.lista) && this.serve(y, { ...s.f, nomes: [x.busca] }) && (x.fim || (x.ultimo !== null && o.daLista(y.f) > x.ultimo))) delete d[k];
  }
  enxugar() {
    const d = this.guarda.get().p; const ks = Object.keys(d); if (ks.length <= MAX_GUARDADOS) return;
    const agora = Date.now(); const velho = (x) => !vale(x, agora); const g = this.guarda.get(); const peso = (x) => (velho(x) ? 2 : x.a && agora - x.em < ANUNCIO_VALE ? 0 : Number(x.f.potencia) >= 5 ? 0.5 : 1);
    // primeiro os que já não contam para posição; depois os de nota mais baixa fora do RMT, e daí para baixo a posição deixa de ser certa
    for (const k of ks.sort((a, b) => peso(d[b]) - peso(d[a]) || (this.forca(d[a].f).geral ?? 0) - (this.forca(d[b].f).geral ?? 0)).slice(0, ks.length - MAX_GUARDADOS * 0.9)) { if (!velho(d[k])) g.fora = { nota: Math.max(this.forca(d[k].f).geral ?? 0, agora - (g.fora?.em ?? 0) < VALE_POS ? g.fora.nota ?? Infinity : 0), em: agora }; delete d[k]; }
  }
  // ---- Posições: geral, por tipo e por Pokémon, entre todos os que o jogo mostra (P5, Shiny, à venda e os 50 do Pokémon Forte) ----
  // Até que nível cada lista foi lida para este recorte. Uma leitura geral também vale para um tipo ou uma espécie.
  lidos({ tipo = null, especie = null } = {}, desde = 0) {
    const agora = Date.now(); const c = this.guarda.get().c ?? {}; const ts = especie ? especieDe(especie).t : tipo ? [tipo] : []; const nome = especie ? baixo(nomeDe(especie)) : null; const n = { p5: Infinity, shiny: Infinity, rmt: Infinity, forte: Infinity };
    for (const [k, l] of Object.entries(c)) { const [lista, t, b] = k.split('|'); if (!(lista in n) || (t && !ts.includes(t)) || (b && !(nome && nome.includes(b)))) continue; for (const x of l) if (agora - x.em < VALE_POS && x.em > desde) n[lista] = Math.min(n[lista], x.n); }
    return n;
  }
  // Quem ainda não foi lido, no melhor nascimento possível: até que nota ele chegaria. Separado pela lista que o mostraria.
  escondidos(n, serve) {
    const e = Math.max(0, ...especies().filter(serve).map(G.daEspecie)); const ate = (nivel, p, shiny) => (nivel > 0 ? G.doNivel(nivel) + e + G.melhorNascimento(p, shiny) : 0);
    return { p5: Math.max(ate(n.p5, 5, false), n.p5 <= n.shiny ? ate(n.p5, 5, true) : 0), shiny: Math.max(ate(n.shiny, 4, true), n.shiny < n.p5 ? ate(n.shiny, 5, true) : 0), rmt: ate(n.rmt, 4, false) };
  }
  // Acima desta nota não falta ninguém: a posição é certa
  certezaDe(escopo = {}) {
    const serve = (e) => (escopo.especie ? especieDe(e).id === especieDe(escopo.especie).id : !escopo.tipo || especieDe(e).t.includes(escopo.tipo));
    // sem a lista Pokémon Forte, pode faltar um comum de nível alto que não está à venda
    const ate = (n) => (n.forte === Infinity ? Infinity : Math.max(...Object.values(this.escondidos(n, serve))));
    // quem foi esquecido por falta de espaço tem até fora.nota; o que foi lido depois disso já trouxe todos de volta
    const { fora } = this.guarda.get(); const tudo = ate(this.lidos(escopo)); if (!fora || Date.now() - fora.em >= VALE_POS) return tudo;
    return Math.max(tudo, Math.min(fora.nota ?? Infinity, ate(this.lidos(escopo, fora.em))));
  }
  // Os que valem para posição, da maior nota geral para a menor. Refeito só quando a lista muda.
  ordenados() {
    if (this.guardado?.v === this.versao && Date.now() - this.guardado.em < 60e3) return this.guardado;
    const agora = Date.now(); const l = Object.entries(this.guarda.get().p).filter(([, x]) => vale(x, agora)).map(([k, x]) => ({ k, x, e: especieDe(x.f.speciesId).id, t: especieDe(x.f.speciesId).t, poder: this.forca(x.f).poder, geral: this.forca(x.f).geral })).filter((y) => y.poder && y.geral !== null).sort((a, b) => b.geral - a.geral || b.poder - a.poder || String(a.k).localeCompare(b.k));
    return (this.guardado = { v: this.versao, em: agora, l, certeza: new Map() });
  }
  certo(escopo) { const g = this.ordenados(); const k = `${escopo.tipo ?? ''}|${escopo.especie ?? ''}`; if (!g.certeza.has(k)) g.certeza.set(k, this.certezaDe(escopo)); return g.certeza.get(k); }
  // Vale para qualquer ficha: a de um ranking, a de um treinador ou a sua. Quem não está nas listas recebe a posição que a nota dele teria.
  posicoes(ficha, k = null) {
    const poder = J.poderDe(ficha); const nota = G.notaGeral(ficha); const e = especieDe(ficha?.speciesId); if (!poder || nota === null || !e) return null;
    const { l } = this.ordenados(); const eu = k ?? (ficha.id ? `i${ficha.id}` : null); const i = l.findIndex((x) => x.k === eu); const antes = i >= 0 ? l.slice(0, i) : l.filter((x) => x.geral > nota);
    const em = (escopo, serve) => ({ pos: antes.filter(serve).length + 1, certa: nota > this.certo(escopo) });
    return { poder, ger: Math.max(1, Math.round(nota)), pontos: G.inteiros(ficha), fora: i < 0, geral: em({}, () => true), tipos: e.t.map((t) => ({ tipo: t, ...em({ tipo: t }, (x) => x.t.includes(t)) })), especie: { nome: nomeDe(e.id), ...em({ especie: e.id }, (x) => x.e === e.id) } };
  }
  // Lê o que falta para dizer a posição deste Pokémon entre os da espécie dele. A geral e a do tipo pedem as listas inteiras do jogo, que a leitura aos poucos traz.
  async confirmar(ficha, k = null) {
    const p = this.posicoes(ficha, k); if (p && !p.especie.certa) await this.lerAte(this.limpo({ nomes: [nomeDe(ficha.speciesId)] }), G.notaGeral(ficha));
    return this.posicoes(ficha, k);
  }
  // Lê um recorte até não poder faltar ninguém com nota acima de `nota` (ou, sem ela, até os `alvo` mais fortes)
  async lerAte(f, nota = 0, alvo = PASSO, antes = async () => {}) {
    const s = { ...this.sessao(f, true), novo: true, alvo }; this.sessoes.set(JSON.stringify(lei(f)), s);
    const escopo = f.tipo ? { tipo: f.tipo } : {}; const serve = (e) => (!f.tipo || especieDe(e).t.includes(f.tipo)) && (!f.nomes[0] || baixo(nomeDe(e)).includes(baixo(f.nomes[0])));
    const falta = () => { const n = this.lidos(escopo); for (const x of s.fontes) if (x.lista in n) n[x.lista] = Math.min(n[x.lista], x.fim ? 0 : x.ultimo ?? Infinity); const e = this.escondidos(n, serve); return s.fontes.filter((x) => !x.fim && x.pag < MAX_PAGINAS + 2 && (e[x.lista] ?? 0) > nota).sort((a, b) => e[b.lista] - e[a.lista] || a.pag - b.pag)[0] ?? null; };
    const prox = () => (nota ? falta() : this.proxima(s)); for (let x = prox(); x; x = prox()) { await antes(); await this.lerPagina(s, x); }
    s.pronta = true; s.novo = false; this.sumiram(s); this.enxugar(); this.gravar(); this.mudou();
  }
  // ---- Leitura completa, para o site: o geral, os 18 tipos e os Pokémons que mais aparecem. Devagar, deixando folga para você. ----
  async lerTudo({ tipos, porEspecie = 40, soRmt = false, cheia = null }) {
    if (this.leitura) throw new Error('A leitura já está em andamento.');
    const j = (this.leitura = { feito: 0, total: soRmt ? 1 : 2 + tipos.length + porEspecie, o: 'geral', parar: false }); this.mudou();
    try {
      const passo = async () => { if (!j.parar) await this.consultas.folga?.(20, () => j.parar); if (j.parar) throw Object.assign(new Error('parou'), { parou: true }); };
      // uma janela aberta no jogo ou uma queda não perde o que já foi lido: espera e tenta de novo
      const anda = async (o, f, alvo, nota = 0) => { j.o = o; this.mudou(); for (let vez = 1; ; vez++) { try { await this.lerAte(this.limpo(f), nota, alvo, passo); break; } catch (e) { if (e.parou || vez >= 6) throw e; j.aviso = e.message; this.mudou(); for (let i = 0; i < 20; i++) { if (j.parar) break; await new Promise((ok) => setTimeout(ok, this.pausa ?? 1000)); } } } j.aviso = null; j.feito++; };
      j.o = 'rmt'; this.mudou(); await this.lerRmt(() => j.parar, { cheia }); j.feito++; if (j.parar) return false; if (soRmt) return true;
      await anda('geral', {}, 100);
      for (const t of tipos) await anda(t, { tipo: t }, PASSO);
      const conta = new Map(); for (const x of this.ordenados().l) conta.set(x.e, (conta.get(x.e) ?? 0) + 1);
      const faltam = [...conta].filter(([e]) => { const t = this.top5De(e); return t.certos < Math.min(5, t.total); }).sort((a, b) => b[1] - a[1]).slice(0, porEspecie); j.total = 2 + tipos.length + faltam.length;
      for (const [e] of faltam) await anda(nomeDe(e), { nomes: [nomeDe(e)] }, 5, this.ordenados().l.filter((x) => x.e === e)[4]?.geral ?? 0);
      return true;
    } catch (e) { if (e.parou) return false; throw e; } finally { this.leitura = null; this.mudou(); }
  }
  top5De(e) { const l = this.ordenados().l.filter((x) => x.e === e); const c = this.certo({ especie: e }); return { total: l.length, certos: l.filter((x) => x.geral > c).length }; }
  // ---- O RMT que interessa. São mais de 17 mil anúncios, 24 por página: ler tudo pesaria no servidor e no computador.
  // A volta cheia lê todos os shiny, todos os P5 e os comuns de nível e nota mais altos; quem não aparece mais nesses grupos saiu da venda.
  // Junto com ela vai a volta por preço, dos baratos aos caros, em gemas e em coins.
  // Entre uma e outra, a volta leve lê só os anúncios novos, até chegar nos que já conhecia. Quem é vendido sai pela Tabela de preços. ----
  async lerRmt(parar = () => false, { cheia = null } = {}) {
    if (this.lendoRmt) return null; this.lendoRmt = true;
    try {
      const em = Date.now(); const porPreco = cheia === 'precos'; const toda = porPreco || (cheia ?? this.faltaCheia()); const antes = this.guarda.get().rmt ?? {}; const info = { ...antes, em, toda: porPreco ? antes.toda : toda, vistos: 0 }; let esperado = 0; let completo = true;
      for (const g of porPreco ? RMT_FAIXAS : toda ? RMT_CHEIA : RMT_LEVE) {
        let fim = false; let ultimo = null; let total = 0; const serve = (f, a) => (!g.soShiny || !!f.shiny) && (!g.soP5 || Number(f.potencia) >= 5) && (!g.moeda || (a?.moeda === g.moeda && a.preco >= g.precoMin && (!g.precoMax || a.preco <= g.precoMax)));
        for (let pag = 0; pag < g.paginas && !fim; pag++) {
          await this.consultas.folga?.(30, parar); if (parar()) return null;
          const r = await this.consultas.lista({ lista: 'rmt', busca: '', tipos: [], soAVenda: false, ordem: 'recentes', criterios: g.por ? [g.por] : [], ...(g.soShiny ? { soShiny: true } : {}), ...(g.soP5 ? { soP5: true } : {}), ...(g.moeda ? { moeda: g.moeda, precoMin: g.precoMin, precoMax: g.precoMax } : {}), pagina: pag }, true);
          const v = r.linhas.filter((y) => y.anuncio); const novos = v.filter((y) => { const x = this.guarda.get().p[chaveDe(y, y.dono)]; return !x?.a || x.a.id !== y.anuncio.id || x.a.preco !== y.anuncio.preco; }).length;
          for (const y of r.linhas) this.ver(y, y.dono, { anuncio: y.anuncio, lista: 'rmt' }); if (v.length) this.aoVender(v);
          total = r.total || total; if (!pag) { esperado += Math.min(total, g.paginas * 24); if (g.nome) info[g.nome] = total; }
          info.vistos += r.linhas.length; fim = !r.linhas.length || r.linhas.length < r.porPagina || (pag + 1) * r.porPagina >= r.total; if (g.por === 'nivel' && r.linhas.length) ultimo = Math.min(...r.linhas.map((y) => Number(y.level) || 0));
          if (this.leitura) this.leitura.rmt = [info.vistos, Math.max(esperado, info.vistos)]; if (pag % 5 === 4 || !pag) this.mudou();
          if (!toda && !novos) break;
        }
        if (!toda || g.por !== 'nivel') continue;
        if (!g.moeda && !g.soShiny && !g.soP5) this.leu('rmt||', fim ? 0 : ultimo ?? Infinity, em); else if (!g.moeda && !fim) completo = false;
        for (const x of Object.values(this.guarda.get().p)) if (x.a && x.em < em && serve(x.f, x.a) && (fim || x.f.level > ultimo)) this.saiu(x);
      }
      const d = this.guarda.get().p; for (const k of Object.keys(d)) if (d[k].saiu) delete d[k]; // só era conhecido pelo anúncio
      this.guarda.get().rmt = { ...info, ...(porPreco ? { precos: em } : toda ? { cheia: em, inteiro: completo } : {}) }; this.enxugar(); this.gravar(); this.mudou();
      return this.guarda.get().rmt;
    } finally { this.lendoRmt = false; }
  }
  // ---- Todos os Shiny e P5 do servidor, aos poucos: as duas listas do jogo de ponta a ponta, algumas páginas por vez, sempre de onde parou.
  // Quem não aparece em duas voltas seguidas saiu da lista (foi solto ou evoluiu). ----
  async varrer(paginas, parar = () => false) {
    if (this.varrendo) return null; this.varrendo = true;
    try {
      const g = this.guarda.get(); const v = (g.varredura ??= { lista: 'shiny', pag: 0, em: Date.now(), antes: {}, totais: {}, feitas: {} }); let lidas = 0;
      const pagina = async (lista, pag) => {
        await this.consultas.folga?.(30, parar); if (parar()) return null;
        const r = await this.consultas.lista({ lista, busca: '', tipos: [], soAVenda: false, ordem: 'recentes', criterios: [], pagina: pag }, true); const vendas = [];
        for (const y of r.linhas) { this.ver(lista === 'p5' ? { ...y, potencia: y.potencia ?? 5 } : { ...y, shiny: true }, y.dono, { anuncio: y.anuncio, lista }); if (y.anuncio) vendas.push(y); }
        if (vendas.length) this.aoVender(vendas); v.totais[lista] = r.total || v.totais[lista] || 0; lidas++; return r;
      };
      // os que chegaram depois do começo da volta estão no topo
      for (const l of ['shiny', 'p5']) if ((l !== v.lista || v.pag > 0) && !await pagina(l, 0)) return null;
      while (lidas < paginas) {
        const r = await pagina(v.lista, v.pag); if (!r) return null; v.pag++;
        if (r.linhas.length && r.linhas.length >= r.porPagina && v.pag * r.porPagina < r.total) continue;
        const d = g.p; const antes = v.antes[v.lista]; const serve = (x) => (v.lista === 'shiny' ? x.f.shiny : !x.f.shiny && Number(x.f.potencia) >= 5);
        if (antes) for (const [k, x] of Object.entries(d)) if (x.em < antes && serve(x)) delete d[k];
        this.leu(`${v.lista}||`, 0, v.em); v.feitas[v.lista] = Date.now(); v.antes[v.lista] = v.em; v.lista = v.lista === 'shiny' ? 'p5' : 'shiny'; v.pag = 0; v.em = Date.now();
        if (lidas > 2 && Object.values(v.feitas).length === 2 && Math.min(...Object.values(v.feitas)) > Date.now() - VOLTA_VALE) break; // as duas listas acabaram de ser lidas: descansa
      }
      return { lidas, ...v };
    } finally { this.varrendo = false; this.enxugar(); this.gravar(); this.mudou(); }
  }
  // As duas listas inteiras já foram lidas há menos de um dia
  varreu() { const f = this.guarda.get().varredura?.feitas ?? {}; return Math.min(f.shiny ?? 0, f.p5 ?? 0) > Date.now() - 24 * 3600e3; }
  // Quantos dos Shiny e P5 do servidor já são conhecidos, para mostrar na tela
  quantos() {
    const g = this.ordenados(); const t = this.guarda.get().varredura?.totais ?? {}; if (!t.shiny && !t.p5) return null;
    return (g.quantos ??= { lidos: g.l.filter(({ x }) => x.f.shiny || Number(x.f.potencia) >= 5).length, total: (t.shiny ?? 0) + (t.p5 ?? 0), completo: this.varreu() });
  }
  descansa() { const f = this.guarda.get().varredura?.feitas ?? {}; return Math.min(f.shiny ?? 0, f.p5 ?? 0) > Date.now() - VOLTA_VALE; }
  faltaCheia() { return !(Date.now() - (this.guarda.get().rmt?.cheia ?? 0) < CHEIA_VALE); }
  faltaPrecos() { return !(Date.now() - (this.guarda.get().rmt?.precos ?? 0) < CHEIA_VALE); }
  saiu(x) { delete x.a; if (x.l?.every((q) => q === 'rmt')) x.saiu = true; }
  // Vendas novas da Tabela de preços: quem foi vendido depois de visto não está mais no RMT
  vendidos(linhas) {
    const d = this.guarda.get().p; let n = 0;
    for (const l of linhas) { const k = `i${l?.pokemonId}`; const x = l?.pokemonId ? d[k] : null; if (!x?.a || !(Number(l.em) > x.em)) continue; this.saiu(x); if (x.saiu) delete d[k]; n++; }
    if (n) { this.gravar(); this.mudou(); } return n;
  }
  // O que vai para o site: cada Pokémon com dono, números e preço, e até onde cada ranking é certo
  // Dois arquivos: "dados" abre o site rápido, com o topo de cada ranking; "todos" chega logo depois, com o resto (todos os Shiny, todos os P5 e quem está à venda)
  // junto: tudo num arquivo só, para quem envia à mão
  paraSite(preco, figura = () => null, { junto = false } = {}) {
    const { l } = this.ordenados();
    const agora = Date.now(); const aVenda = (x) => x.a && agora - x.em < ANUNCIO_VALE; const conta = {}; const cabe = (k, n) => (conta[k] = (conta[k] ?? 0) + 1) <= n;
    const topo = []; const resto = []; for (const x of l) ([junto, cabe('g', 300), ...x.t.map((t) => cabe(t, 100)), cabe(x.e, 10)].some(Boolean) ? topo : resto).push(x);
    const cabem = MAX_SITE - topo.length; const vao = resto.length <= cabem ? resto : resto.map((x) => [aVenda(x.x) ? 0 : Number(x.x.f.potencia) >= 5 ? 1 : 2, x]).sort((a, b) => a[0] - b[0]).slice(0, cabem).map((x) => x[1]);
    const em = l.reduce((m, x) => Math.max(m, x.x.em), 0); const jaTem = { nomes: {}, figs: {} };
    const monta = (lista) => {
      const nomes = {}; const figs = {}; const linhas = lista.map(({ x, e, t, poder }) => {
        if (!jaTem.nomes[e]) { const w = pesosDosIvs(e); const comum = comumDe(e); jaTem.nomes[e] = nomes[e] = [nomeDe(e), t, J.ehMega(e) ? 2 : J.caminhos(e).length ? 1 : 0, J.familia(comum)[0] ?? comum, w?.pesos ?? null, w?.especial ? 1 : 0, especieDe(e).b.slice(0, 6), J.quadruplo(e) ? 4 : 1]; }
        const s = x.f.shiny ? 's' : ''; if (!(`${e}${s}` in jaTem.figs)) jaTem.figs[`${e}${s}`] = figs[`${e}${s}`] = figura(e, !!x.f.shiny) ?? null; const p = temIvs(x.f) ? preco(x.f, lista === vao && !aVenda(x)) : null; const m = p?.melhor; const { nota } = this.forca(x.f);
        const v = m ? [m === 'orb' ? 1 : 0, tres(p[m].justo), tres(p[m].baixo), tres(p[m].alto), p[m].raro ? 2 : p[m].confianca === 'baixa' ? 1 : 0] : 0; const u = m && p[m].propria ? [p[m].propria.m === 'orb' ? 1 : 0, p[m].propria.v, p[m].propria.dito ? 0 : p[m].propria.em] : 0; const venda = aVenda(x); const naMoeda = venda ? p?.[x.a.moeda] : null;
        return { e, d: x.d ?? 0, n: x.f.level, o: nota === null ? 0 : Math.round(nota * 1000) / 1000, w: Math.round(poder), p: Number(x.f.potencia) || 0, s: x.f.shiny ? 1 : 0, r: x.f.refinoTotal || 0, z: ladoDoZ(x.f), i: temIvs(x.f) ? STATS.map((q) => Number(x.f.ivs[q])) : 0, q: temIvs(x.f) ? Math.round(x.f.quality * 1000) / 1000 || 0 : 0, v, u, a: venda ? [x.a.moeda === 'orb' ? 1 : 0, x.a.preco, Math.round(x.em / 60e3) * 60e3] : 0, j: naMoeda?.justo ? [tres(naMoeda.justo), naMoeda.confianca === 'baixa' ? 1 : 0] : 0, h: Math.floor((em - x.em) / 3600e3) };
      });
      // em colunas pesa bem menos do que repetir o nome de cada campo em milhares de linhas; 0 é "não tem"
      return { nomes, figs, col: Object.fromEntries(['e', 'd', 'n', 'o', 'w', 'p', 's', 'r', 'z', 'i', 'q', 'v', 'u', 'a', 'j', 'h'].map((k) => [k, linhas.map((x) => x[k])])) };
    };
    const { totais = {}, feitas = {} } = this.guarda.get().varredura ?? {};
    const dados = { versao: 3, em, rmt: this.guarda.get().rmt ?? null, listas: { shiny: totais.shiny ?? 0, p5: totais.p5 ?? 0, feitas }, todos: vao.length, ...monta(topo) };
    return { dados, todos: { versao: 3, em, ...monta(vao) } };
  }
  todosAnuncios() { return Object.values(this.guarda.get().p).filter((x) => x.a && Date.now() - x.em < ANUNCIO_VALE && temIvs(x.f)).map((x) => ({ f: x.f, preco: x.a.preco, moeda: x.a.moeda })); }
  // Os anúncios de uma espécie que estavam no RMT na última leitura
  anunciosDe(e) {
    if (this.idxAnuncios?.v !== this.versao) { const m = new Map(); for (const x of Object.values(this.guarda.get().p)) if (x.a && Date.now() - x.em < ANUNCIO_VALE) { const l = m.get(x.f.speciesId); const y = { f: x.f, preco: x.a.preco, moeda: x.a.moeda }; if (l) l.push(y); else m.set(x.f.speciesId, [y]); } this.idxAnuncios = { v: this.versao, m }; }
    return this.idxAnuncios.m.get(Number(e)) ?? [];
  }
  achar(k) { const x = this.guarda.get().p[k]; return x ? { k, ficha: { ...x.f, nome: nomeDe(x.f.speciesId) }, dono: x.d, em: x.em, anuncio: x.a && Date.now() - x.em < ANUNCIO_VALE ? x.a : null, meu: this.meus().some((n) => String(n).toLowerCase() === String(x.d).toLowerCase()) } : null; }
  doDono(nick) { const n = String(nick).toLowerCase(); return Object.entries(this.guarda.get().p).filter(([, x]) => String(x.d).toLowerCase() === n).map(([k, x]) => ({ k, especie: x.f.speciesId, nome: nomeDe(x.f.speciesId), shiny: !!x.f.shiny, potencia: Number(x.f.potencia) || null, nivel: x.f.level, nota: J.notaCerta(x.f) ?? x.f.nota ?? null, poder: J.poderDe(x.f), geral: G.notaGeral(x.f), anuncio: x.a && Date.now() - x.em < ANUNCIO_VALE ? x.a : null, em: x.em, posicoes: this.posicoes(x.f, k) })).sort((a, b) => (b.geral ?? 0) - (a.geral ?? 0)); }
}

module.exports = { Ranking, PASSO, VALE_POS, compacta, temIvs };
