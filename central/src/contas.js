// As suas contas e os Pokémon que você colou, guardados só neste computador.
// Nada aqui vem do jogo sozinho: cada Pokémon entra quando você copia a ficha dele no jogo e cola no programa.
const { abrir } = require('./guarda');
const { carregar, especieDe, nomeDe, STATS } = require('./motor-pvp');
const { lerFicha } = require('./nucleo-texto');
const J = require('./nota-jogo');

const MAX_CONTAS = 4; // o limite do jogo por pessoa
const NIVEL_MIN_PVP = 150;
const PADRAO = { contas: [], proximo: 1, quietos: {}, rotina: { feitos: {}, minhas: [] }, cfg: { margem: 20, piso: 0 }, itens: {} };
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
  nova(d, nome) { return { id: d.proximo++, nome: String(nome).trim().slice(0, 24) || 'Conta', nivel: null, pokemons: [], time: [], casas: {}, xpHora: null }; }
  achar(id) { const c = this.d.contas.find((x) => x.id === Number(id)); if (!c) throw new Error('Essa conta não existe mais.'); return c; }
  // A conta no formato que as contas do PvP usam
  viva(id) {
    const c = this.achar(id);
    let v = this.vivas.get(c.id);
    if (!v) this.vivas.set(c.id, v = { id: c.id, conectada: true, estado: {}, agoraServidor: () => Date.now() });
    v.estado.level = c.nivel; v.estado.pokemons = c.pokemons;
    return v;
  }
  todas() { return this.d.contas.map((c) => this.viva(c.id)); }
  rotulo(id) { return this.d.contas.find((c) => c.id === Number(id))?.nome ?? `Conta ${id}`; }
  info(id) { const c = this.achar(id); return { time: c.time, casas: c.casas, regras: { nivelMin: NIVEL_MIN_PVP }, rank: null }; }

  criar(nome) { if (this.d.contas.length >= MAX_CONTAS) throw new Error('O jogo deixa no máximo 4 contas por pessoa.'); let id; this.guarda.mudar((d) => { const c = this.nova(d, nome || `Conta ${d.contas.length + 1}`); d.contas.push(c); id = c.id; }); return id; }
  editar(id, { nome, nivel }) { this.achar(id); this.guarda.mudar((d) => { const c = d.contas.find((x) => x.id === Number(id)); if (nome !== undefined && String(nome).trim()) c.nome = String(nome).trim().slice(0, 24); if (nivel !== undefined) c.nivel = nivel === '' || nivel === null ? null : inteiro(nivel, 1, 200000, c.nivel); }); }
  apagar(id) { if (this.d.contas.length < 2) throw new Error('Precisa ficar pelo menos uma conta.'); this.achar(id); this.vivas.delete(Number(id)); this.guarda.mudar((d) => { d.contas = d.contas.filter((x) => x.id !== Number(id)); }); }

  // Cola uma ou várias fichas. O mesmo Pokémon colado de novo só atualiza (nível, evolução, refino).
  colar(id, texto) {
    this.achar(id);
    const partes = separar(texto);
    if (!partes.length) throw new Error('Cole aqui a ficha que o jogo copia.');
    const r = { novos: [], mudados: [], erros: [], avisos: [] };
    const lidas = [];
    for (const [i, p] of partes.entries()) {
      try { const x = doTexto(p, partes.length > 1 ? `Ficha ${i + 1}` : 'Ficha'); if (!x.completa) { r.erros.push(`${x.ficha.nome}: a ficha veio pela metade (${x.avisos.join('; ')}). Copie de novo no jogo.`); continue; } lidas.push(x); } catch (err) { r.erros.push(err.message); }
    }
    if (!lidas.length) throw new Error(r.erros[0]);
    this.guarda.mudar((d) => {
      const c = d.contas.find((x) => x.id === Number(id));
      for (const { ficha, avisos } of lidas) {
        r.avisos.push(...avisos.map((a) => `${ficha.nome}: ${a}`));
        const outra = d.contas.find((x) => x.id !== c.id && x.pokemons.some((y) => y.id === ficha.id)); // mudou de conta: sai da outra
        if (outra) { outra.pokemons = outra.pokemons.filter((y) => y.id !== ficha.id); outra.time = outra.time.filter((y) => y !== ficha.id); }
        const k = c.pokemons.findIndex((y) => y.id === ficha.id);
        const novo = { ...ficha, em: Date.now() };
        if (k >= 0) { c.pokemons[k] = novo; r.mudados.push(ficha.nome); } else { c.pokemons.push(novo); r.novos.push(ficha.nome); }
      }
    });
    return { ...r, ids: lidas.map((x) => x.ficha.id) };
  }
  nivelar(id, pokemon, nivel) { this.achar(id); this.guarda.mudar((d) => { const p = d.contas.find((x) => x.id === Number(id)).pokemons.find((y) => y.id === Number(pokemon)); if (p) { p.level = inteiro(nivel, 1, 200000, p.level); p.em = Date.now(); } }); }
  tirar(id, pokemon) { this.achar(id); this.guarda.mudar((d) => { const c = d.contas.find((x) => x.id === Number(id)); c.pokemons = c.pokemons.filter((y) => y.id !== Number(pokemon)); c.time = c.time.filter((y) => y !== Number(pokemon)); delete c.casas[pokemon]; }); }

  // O time de PvP que você monta aqui: até cinco, cada um numa casa livre
  porNoTime(id, pokemon, casaLivre) {
    const c = this.achar(id); const p = c.pokemons.find((y) => y.id === Number(pokemon));
    if (!p) throw new Error('Esse Pokémon não está nesta conta.');
    if (c.time.includes(p.id)) return;
    if (c.time.length >= 5) throw new Error('O time já tem cinco. Tire um antes.');
    if (p.level < NIVEL_MIN_PVP) throw new Error(`O Ranqueado pede nível ${NIVEL_MIN_PVP}. ${p.nome} está no ${p.level}.`);
    this.guarda.mudar((d) => { const x = d.contas.find((y) => y.id === c.id); x.time.push(p.id); x.casas[p.id] = casaLivre(x, p); });
  }
  tirarDoTime(id, pokemon) { this.achar(id); this.guarda.mudar((d) => { const c = d.contas.find((x) => x.id === Number(id)); c.time = c.time.filter((y) => y !== Number(pokemon)); delete c.casas[pokemon]; }); }
  // Põe um Pokémon numa casa; se ela tem dono, os dois trocam
  mover(id, pokemon, casa) {
    const c = this.achar(id); casa = Number(casa); pokemon = Number(pokemon);
    if (!c.time.includes(pokemon) || !(Number.isInteger(casa) && casa >= 0 && casa < 30)) return;
    this.guarda.mudar((d) => { const x = d.contas.find((y) => y.id === c.id); const dono = x.time.find((y) => y !== pokemon && x.casas[y] === casa); if (dono) x.casas[dono] = x.casas[pokemon]; x.casas[pokemon] = casa; });
  }
  usarTime(id, casas) {
    const c = this.achar(id); const ids = Object.keys(casas).map(Number);
    if (!ids.length || ids.length > 5 || !ids.every((x) => c.pokemons.some((p) => p.id === x))) throw new Error('Um dos Pokémon desse time não está mais nesta conta.');
    this.guarda.mudar((d) => { const x = d.contas.find((y) => y.id === c.id); x.time = ids; x.casas = Object.fromEntries(ids.map((i) => [i, Number(casas[i])])); });
  }
}

module.exports = { Contas, doTexto, porNome, separar, identidade, MAX_CONTAS, NIVEL_MIN_PVP };
