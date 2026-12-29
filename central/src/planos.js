// O caminho de cada Pokémon colado: evoluir para quê, até que nível, com qual pedra, e quanto passa a valer.
// Serve para montar as filas do próprio jogo (XP da Casa e EXP Share): quem entra primeiro e com que alvo de nível.
const J = require('./nota-jogo');
const { nomeDe } = require('./motor-pvp');
const { lendario } = require('./pvp-zmove');
const { horasAte } = require('./nucleo-xp');
const TABELA = require('./evolucoes.json'); // { espécie: [[vira, nível, tipo da pedra]] }, das regras públicas do jogo em 27/12/2026

const PEDRA = { NORMAL: 'Sun', FIRE: 'Fire', WATER: 'Water', GRASS: 'Leaf', ELECTRIC: 'Thunder', ICE: 'Ice', FIGHTING: 'Punch', POISON: 'Venom', GROUND: 'Earth', FLYING: 'Feather', PSYCHIC: 'Enigma', BUG: 'Cocoon', ROCK: 'Rock', GHOST: 'Darkness', DARK: 'Darkness', DRAGON: 'Ancient', STEEL: 'Metal', FAIRY: 'Heart' };
const FOLGA_NOTA = 0.01; // a nossa conta erra até isso: só promete 3,5 com essa folga
const ALVOS = [100, 200, 350, 500, 700, 1000, 1400, 2000, 2800, 4000];

const passos = (especie) => (TABELA[especie] ?? []).map(([id, nivel, tipo]) => ({ id, nome: nomeDe(id), nivel: nivel || 1, pedra: `${PEDRA[tipo] ?? '?'} Stone` }));
function caminhos(especie, vistos = []) {
  return passos(especie).filter((x) => !vistos.includes(x.id)).flatMap((x) => { const r = caminhos(x.id, [...vistos, x.id]); return r.length ? r.map((k) => [x, ...k]) : [[x]]; });
}

// O que falta para ele poder ser anunciado (nível 50 e nota 3,5; shiny só precisa do nível) e o que vem depois
function plano(p) {
  const hoje = J.notaCerta(p);
  const lend = lendario(p.speciesId);
  const chegaNota = (n) => p.shiny || lend || n >= J.APTO.nota;
  const apto = p.level >= J.APTO.nivel && chegaNota(hoje ?? 0);
  let m = null;
  for (const k of caminhos(p.speciesId)) {
    const fim = k[k.length - 1];
    const nota = hoje === null ? null : Math.min(10, Math.max(J.notaDe(p, fim.id) ?? 0, hoje + J.PISO_EVOLUCAO * k.length));
    if (!m || (nota ?? 0) > (m.nota ?? 0)) m = { nota, fim, k };
  }
  const chegaria = m ? chegaNota((m.nota ?? 0) - (p.shiny || lend ? 0 : FOLGA_NOTA)) : false;
  const base = { nota: hoje, apto, lendario: lend, vira: m ? { especie: m.fim.id, nome: m.fim.nome, nota: m.nota, passos: m.k.map((x) => ({ id: x.id, nome: x.nome, nivel: x.nivel, pedra: x.pedra })) } : null };
  if (!apto && !chegaNota(hoje ?? 0) && !chegaria) return { ...base, estado: 'fraco', alvo: null, frase: 'Nem evoluindo chega à nota 3,5. Bom para o NPC ou para o Sacrifício.' };
  if (m) {
    const prox = m.k[0];
    if (p.level >= prox.nivel) return { ...base, estado: 'evoluir', alvo: null, frase: `Já pode virar ${prox.nome}: use uma ${prox.pedra}.` };
    return { ...base, estado: apto ? 'pronto' : 'upar', alvo: prox.nivel, frase: `No nível ${prox.nivel.toLocaleString('pt-BR')} vira ${prox.nome}, com uma ${prox.pedra}.` };
  }
  if (apto) return { ...base, estado: 'pronto', alvo: null, frase: 'Pode ser anunciado agora.' };
  return { ...base, estado: 'upar', alvo: J.APTO.nivel, frase: `Falta chegar ao nível ${J.APTO.nivel} para poder ser anunciado.` };
}

// Quanto ele passa a valer se subir de nível (e evoluir no caminho). porHora: XP por hora da casa, se você informou.
function subir(p, precosDe, porHora = null) {
  const pl = plano(p);
  const evolui = (nivel) => { let x = { ...p, level: nivel }; let e = p.speciesId; for (const s of pl.vira ? caminhos(p.speciesId).find((k) => k[k.length - 1].id === pl.vira.especie) ?? [] : []) if (nivel >= s.nivel) e = s.id; if (e !== p.speciesId) x = { ...x, speciesId: e, nome: nomeDe(e), nota: Math.max(J.notaDe(x, e) ?? 0, p.nota ?? 0) }; return x; };
  const hoje = precosDe(p);
  const linhas = ALVOS.filter((n) => n > p.level * 1.05).slice(0, 6).map((nivel) => { const x = evolui(nivel); const v = precosDe(x); return { nivel, especie: x.speciesId, nome: x.nome, gold: v.gold.justo, orb: v.orb.justo, melhor: v.melhor, confianca: v.melhor ? v[v.melhor].confianca : 'nenhuma', horas: horasAte(p.level, nivel, porHora) }; });
  return { hoje: { gold: hoje.gold.justo, orb: hoje.orb.justo, melhor: hoje.melhor }, linhas };
}

module.exports = { plano, subir, passos, caminhos, PEDRA };
