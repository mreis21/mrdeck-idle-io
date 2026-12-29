// As suas contas e os Pokémons de cada uma, guardados só neste computador.
// Com a conta aberta no programa, os Pokémons, o time e as casas são os que o jogo mostra na hora. Fechada, vale a última foto dela.
const { abrir } = require('./guarda');
const { carregar, especieDe, nomeDe, STATS } = require('./motor-pvp');
const { lerFicha } = require('./nucleo-texto');
const J = require('./nota-jogo');

const MAX_CONTAS = 4; // o limite do jogo por pessoa
const NIVEL_MIN_PVP = 150;
const FOTO_MS = 5 * 60e3; // de quanto em quanto tempo a foto da conta vai para o disco
const FOTO_MAX = 80; // fora do time e da Equipe, só os de maior nível: a conta inteira passa de mil
const PADRAO = { contas: [], proximo: 1, quietos: {}, rotina: { feitos: {}, minhas: [] }, cfg: { margem: 20, piso: 0 }, itens: {} };
const PERFIL = /^[A-Za-z0-9_-]{1,32}$/;
const inteiro = (v, min, max, padrao) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? Math.min(max, Math.max(min, Math.round(Number(v)))) : padrao);

const limpo = (n) => String(n ?? '').toLowerCase().replace(/[^a-z0-9♀♂]+/g, ' ').trim();
const porNome = (nome) => { const n = limpo(nome); return n ? [...carregar().U.SPECIES.values()].find((e) => limpo(e.n) === n)?.id ?? null : null; };
// O nascimento não muda: IVs, qualidade, potência e shiny dizem quem é o Pokémon, mesmo depois de upar ou evoluir
function identidade(f) {
  const t = [...STATS.map((k) => Math.round(f.ivs[k])), Math.round(f.quality * 1000), f.potencia, f.shiny ? 1 : 0].join('.');
  let a = 0xdeadbeef; let b = 0x41c6ce57;
  for (let i = 0; i < t.length; i++) { const c = t.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return 4294967296 * (2097151 & b) + (a >>> 0) || 1;
}
// Ficha colada -> o formato do jogo, com o que faltou preenchido pelo meio e avisado
function doTexto(texto, qual = 'Ficha') {
  let f;
  try { f = lerFicha(texto); } catch (err) { throw new Error(`${qual}: ${err.message}`); }
  // o número que vem na ficha é o da Pokedex (Alolan Raichu sai como #26): quem diz a forma é o nome
  const especie = porNome(f.nome) ?? f.especie;
  if (!especie || !especieDe(especie)) throw new Error(`${qual}: não conheço ${f.nome ?? 'esse Pokémon'} ainda.`);
  const avisos = [];
  if (!f.ivs) avisos.push('sem os IVs: usei 16 em todos');
  if (!f.qualidade) avisos.push('sem a qualidade: usei 1,4');
  if (!f.potencia) avisos.push('sem a potência: usei P1');
  if (f.tmElemental && !f.zTipo) avisos.push('não entendi o tipo do Z-Move: fiz a conta sem ele');
  const ficha = { speciesId: especie, nome: nomeDe(especie), level: f.nivel, quality: f.qualidade ?? 1.4, potencia: f.potencia ?? 1, shiny: !!f.shiny, ivs: f.ivs ?? Object.fromEntries(STATS.map((k) => [k, 16])),
    refino: f.refinos ?? {}, refinoTotal: f.refino || 0, tmElemental: f.zTipo ?? null, tmFisico: f.zFisico === true, zmoveInicial: f.zInicial === true, tmAoe: !!f.tmAoe };
  ficha.nota = f.nota ?? J.notaDe(ficha) ?? 3.6;
  ficha.id = identidade(ficha);
  return { avisos, ficha, completa: !!f.ivs && !!f.qualidade && !!f.potencia };
}
// Várias fichas coladas de uma vez: cada uma começa no título "# Nome — ficha do PokeIdle"
function separar(texto) {
  const t = String(texto ?? '').replace(/\r/g, '');
  const cortes = [...t.matchAll(/^#+\s*\S[^\n]*[—–-]\s*(?:ficha do pok|pok[eé]idle (?:sheet|card)|ficha de pok)[^\n]*/gim)].map((m) => m.index);
  if (cortes.length < 2) return t.trim() ? [t] : [];
  return cortes.map((c, i) => t.slice(c, cortes[i + 1] ?? t.length));
}

class Contas {
  constructor(arquivo, inicial = []) {
    this.guarda = abrir(arquivo, PADRAO);
    if (!this.d.contas.length) this.guarda.mudar((d) => { for (const nome of inicial.length ? inicial.slice(0, MAX_CONTAS) : ['Minha conta']) d.contas.push(this.nova(d, nome)); });
    this.vivas = new Map();
  }
  get d() { return this.guarda.get(); }
  nova(d, nome) { return { id: d.proximo++, nome: String(nome).trim().slice(0, 24) || 'Conta', nivel: null, pokemons: [], time: [], casas: {}, xpHora: null, perfil: null, aberta: true }; }
  // As contas abertas no programa: [{ id, nome, perfil }]. O perfil é o do navegador da conta e nunca muda, então é ele que diz quem é quem.
  ligar(lista) {
    const abertas = (Array.isArray(lista) ? lista : []).filter((x) => PERFIL.test(x?.perfil ?? '')).slice(0, MAX_CONTAS);
    const chave = JSON.stringify(abertas.map((x) => [x.id, x.nome, x.perfil]));
    if (chave === this.ligadas) return false;
    this.ligadas = chave;
    this.guarda.mudar((d) => {
      const livre = (c) => !abertas.some((x) => x.perfil === c.perfil);
      for (const x of abertas) {
        let c = d.contas.find((y) => y.perfil === x.perfil) ?? d.contas.find((y) => livre(y) && limpo(y.nome) === limpo(x.nome)) ?? d.contas.find((y) => !y.perfil && y.nome === 'Minha conta' && !y.pokemons.length);
        if (!c) { if (d.contas.length >= MAX_CONTAS) d.contas.splice(d.contas.findIndex(livre), 1); d.contas.push(c = this.nova(d, x.nome)); }
        c.perfil = x.perfil; c.nome = String(x.nome).trim().slice(0, 24) || c.nome;
      }
      for (const c of d.contas) c.aberta = !livre(c);
      d.contas.sort((p, q) => { const o = (c) => { const i = abertas.findIndex((x) => x.perfil === c.perfil); return i < 0 ? 99 : i; }; return o(p) - o(q); });
    });
    this.doPrograma = new Map(abertas.map((x) => [Number(x.id), this.d.contas.find((c) => c.perfil === x.perfil).id]));
    for (const id of [...this.vivas.keys()]) if (!this.d.contas.some((c) => c.id === id)) this.vivas.delete(id);
    return true;
  }
  // O número que o programa dá à conta -> o número dela aqui (o histórico e o PvP são guardados por este)
  daqui(id) { return this.doPrograma?.get(Number(id)) ?? null; }
  noPrograma(id) { return [...(this.doPrograma ?? [])].find(([, c]) => c === Number(id))?.[0] ?? null; }
  visiveis() { const l = this.d.contas.filter((c) => c.aberta !== false); return l.length ? l : this.d.contas; }
  achar(id) { const c = this.d.contas.find((x) => x.id === Number(id)); if (!c) throw new Error('Essa conta não existe mais.'); return c; }
  // A conta no formato que as contas do PvP usam. Ligada: o que o jogo mostra agora. Desligada: a última foto.
  viva(id) {
    const c = this.achar(id);
    let v = this.vivas.get(c.id);
    if (!v) this.vivas.set(c.id, v = { id: c.id, conectada: false, estado: { level: c.nivel, pokemons: c.pokemons }, agoraServidor: () => Date.now() });
    if (!v.conectada) { v.estado.level = c.nivel; v.estado.pokemons = c.pokemons; }
    return v;
  }
  pokemons(id) { return this.viva(id).estado.pokemons ?? []; }
  // Chegou o estado da conta, lido da conexão que o jogo abriu
  aoVivo(id, e, agora = Date.now()) {
    const c = this.achar(id); const v = this.viva(id);
    const primeira = !v.conectada;
    v.conectada = true;
    const lista = (e.pokemons ?? []).filter((p) => especieDe(p.speciesId)).map((p) => { const nome = nomeDe(p.speciesId) ?? p.nome; return { ...p, nome }; });
    v.estado = { ...e, pokemons: lista };
    if (primeira && c.time.length) { // time montado com fichas coladas na 3.1: o número era outro
      const tem = new Set(lista.map((p) => p.id));
      if (c.time.some((x) => !tem.has(x))) {
        const m = new Map(lista.filter((p) => p.ivs).map((p) => [identidade(p), p.id]));
        this.guarda.mudar((d) => { const x = d.contas.find((y) => y.id === c.id); const casas = {}; const time = []; for (const t of x.time) { const n = tem.has(t) ? t : m.get(t); if (n) { time.push(n); casas[n] = x.casas[t]; } } x.time = time; x.casas = casas; });
      }
    }
    if (primeira || agora - (v.fotoEm ?? 0) > FOTO_MS || c.nivel !== e.level) { v.fotoEm = agora; this.foto(c.id); }
    return primeira;
  }
  foto(id) {
    const v = this.vivas.get(Number(id)); if (!v?.conectada) return;
    const time = new Set(this.achar(id).time);
    const l = [...v.estado.pokemons].sort((a, b) => Number(time.has(b.id)) - Number(time.has(a.id)) || Number(b.slot != null) - Number(a.slot != null) || b.level - a.level).slice(0, FOTO_MAX);
    this.guarda.mudar((d) => { const c = d.contas.find((x) => x.id === Number(id)); c.pokemons = l; c.nivel = v.estado.level ?? c.nivel; if (v.estado.nick) c.nick = v.estado.nick; });
  }
  caiu(id) { const v = this.vivas.get(Number(id)); if (v?.conectada) { this.foto(id); v.conectada = false; } }
  // O time de PvP como está no jogo: veio da tela do PvP ou de uma partida
  timeDoJogo(id, ids, casas, extra = {}) {
    const c = this.achar(id); const tem = new Set(this.pokemons(id).map((p) => p.id));
    const time = (ids ?? []).map(Number).filter((x) => tem.has(x)).slice(0, 5);
    if (!time.length) return false;
    const k = Object.fromEntries(time.map((x) => [x, Number(casas?.[x] ?? c.casas[x] ?? 0)]));
    const igual = time.join() === c.time.join() && time.every((x) => c.casas[x] === k[x]);
    if (igual && !Object.keys(extra).length) return false;
    this.guarda.mudar((d) => { const x = d.contas.find((y) => y.id === c.id); x.time = time; x.casas = k; x.timeEm = Date.now(); Object.assign(x, extra); });
    return !igual;
  }
  todas() { return this.visiveis().map((c) => this.viva(c.id)); }
  rotulo(id) { return this.d.contas.find((c) => c.id === Number(id))?.nome ?? `Conta ${id}`; }
  info(id) { const c = this.achar(id); return { time: c.time, casas: c.casas, regras: { nivelMin: NIVEL_MIN_PVP }, rank: c.rank ?? null, palpite: !!c.palpite }; }

}

module.exports = { Contas, doTexto, porNome, separar, identidade, MAX_CONTAS, NIVEL_MIN_PVP };
