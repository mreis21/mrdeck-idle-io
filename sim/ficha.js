const LER_FICHA = (() => {
'use strict';
// Lê a ficha que o próprio jogo copia como texto (ou o que sobrar dela depois de colada em outro lugar).
// O jogo escreve em português, inglês ou espanhol; os números vêm sempre no mesmo formato (2,263).
// O refino não vem escrito em toda ficha: quando falta, sai da conta do jogo feita ao contrário, a partir do stat atual.
const STATS = ['hp', 'atk', 'def', 'spAtk', 'spDef', 'speed'];
const EXP = [0.95, 0.8, 0.8, 0.8, 0.8, 0.95];
const POT = { 1: 1, 2: 1.05, 3: 1.1, 4: 1.25, 5: 2 };
const LINHAS = [/^hp\b(?! de)/i, /^atk\b/i, /^def\b/i, /^sp\.?\s*atk\b/i, /^sp\.?\s*def\b/i, /^(spd|speed|vel)\b/i];

const inteiro = (s) => (s === undefined || s === null ? null : Number(String(s).replace(/[.,\s](?=\d{3}(?!\d))/g, '')));
const decimal = (s) => (s === undefined || s === null ? null : Number(String(s).replace(',', '.')));

function lerFicha(texto) {
  const t = String(texto ?? '').replace(/\r/g, '').replace(/\*\*|`/g, '').slice(0, 20000);
  const pega = (re) => re.exec(t)?.[1]?.trim();
  const f = { especie: null, nome: null, nivel: null, nota: null, potencia: null, qualidade: null, shiny: null, tmElemental: false, tmAoe: false, ivs: null, refino: 0, confere: null };
  const esp = /^\W*(?:esp[ée]cie|species|especie):?\s*\|?\s*([^\n(#|]+?)?\s*\(?#(\d+)\)?/im.exec(t) ?? /esp[ée]cie:?\s*\|?\s*([^\n(#|]+?)?\s*\(?#(\d+)\)?/i.exec(t) ?? /^#*\s*(\S[^\n]*?)\s*[—–-]\s*(?:ficha d[oe] pok|pok[eé]idle sheet)/im.exec(t);
  if (esp) { f.nome = esp[1]?.trim() || null; f.especie = Number(esp[2]) || null; }
  f.nivel = inteiro(pega(/^\W*(?:n[íi]vel|level):?\s*\|?\s*(\d[\d.,]*)/im) ?? pega(/(?:n[íi]vel|level)\s+(\d[\d.,]*\d|\d)/i));
  f.potencia = Number(pega(/^\W*(?:pot[êe]ncia|potency):?\s*\|?\s*P?\s*([1-5])\b/im)) || null;
  f.qualidade = decimal(pega(/^\W*(?:qualidade|quality|calidad):?\s*\|?\s*(\d+(?:[.,]\d+)?)/im));
  f.nota = decimal(pega(/^\W*(?:nota|calculator score)[^:\n]*:\s*\|?\s*(\d+(?:[.,]\d+)?)/im));
  const sn = (v) => (v === undefined ? null : !/^(n[ãa]o|nenhum|ninguno|none|sem|–|-|no\b)/i.test(v));
  f.shiny = sn(pega(/^\W*shiny:\s*([^\n]+)/im)) ?? false;
  const z = pega(/^\W*z-?move:\s*([^\n]+)/im);
  f.tmElemental = sn(z) ?? false;
  f.zInicial = f.tmElemental && /(?:TM do Inicial|Starter TM|TM del Inicial)/i.test(z); // o dos 300.000 abates: metade do dano
  f.zFisico = f.tmElemental && /^\W*(?:categor[ií]a|category):\s*(?:f[íi]sico|physical)/im.test(t);
  const TIPO = { normal: 'NORMAL', fire: 'FIRE', fogo: 'FIRE', water: 'WATER', 'água': 'WATER', agua: 'WATER', electric: 'ELECTRIC', 'elétrico': 'ELECTRIC', eletrico: 'ELECTRIC', grass: 'GRASS', planta: 'GRASS', grama: 'GRASS', ice: 'ICE', gelo: 'ICE', fighting: 'FIGHTING', lutador: 'FIGHTING', luta: 'FIGHTING', poison: 'POISON', veneno: 'POISON', venenoso: 'POISON', ground: 'GROUND', terra: 'GROUND', terrestre: 'GROUND', flying: 'FLYING', voador: 'FLYING', psychic: 'PSYCHIC', 'psíquico': 'PSYCHIC', psiquico: 'PSYCHIC', bug: 'BUG', inseto: 'BUG', rock: 'ROCK', pedra: 'ROCK', ghost: 'GHOST', fantasma: 'GHOST', dragon: 'DRAGON', 'dragão': 'DRAGON', dragao: 'DRAGON', dark: 'DARK', sombrio: 'DARK', noturno: 'DARK', steel: 'STEEL', 'aço': 'STEEL', aco: 'STEEL', metal: 'STEEL', fairy: 'FAIRY', fada: 'FAIRY' };
  f.zTipo = f.tmElemental ? (pega(/^\W*z-?move:\s*([^\n]+)/im).toLowerCase().match(/[a-zà-ú]+/g) ?? []).map((x) => TIPO[x]).find(Boolean) ?? null : null;
  f.tmAoe = sn(pega(/^\W*tm (?:aoe|em [áa]rea):\s*([^\n]+)/im) ?? pega(/^\W*aoe tm:\s*([^\n]+)/im)) ?? false;

  // A tabela de stats: nome, base (às vezes com +refino), IV e stat atual
  const linhas = t.split('\n').map((l) => l.replace(/^[\s|>*-]+/, ''));
  const cab = linhas.find((l) => /^stat\b/i.test(l) && /iv/i.test(l)) ?? '';
  const refinoNoMeio = cab.search(/refin/i) >= 0 && cab.search(/refin/i) < cab.search(/\biv\b/i);
  const ivs = []; const bases = []; const atual = []; const ref = [];
  STATS.forEach((_, i) => {
    const l = linhas.find((x) => LINHAS[i].test(x) && (x.replace(LINHAS[i], '').match(/\d+/g) ?? []).length >= 2);
    if (!l) return;
    const nums = l.replace(LINHAS[i], '').match(/\+?\s*\d[\d.,]*/g) ?? [];
    const mais = nums.find((x) => x.startsWith('+'));
    const s = nums.filter((x) => !x.startsWith('+')).map(inteiro);
    if (refinoNoMeio && !mais && s.length >= 4) ref[i] = s.splice(1, 1)[0];
    else if (mais) ref[i] = inteiro(mais.slice(1));
    [bases[i], ivs[i], atual[i]] = s;
  });
  const bons = STATS.every((_, i) => ivs[i] >= 1 && ivs[i] <= 32);
  if (bons) f.ivs = Object.fromEntries(STATS.map((k, i) => [k, ivs[i]]));

  const escrito = ref.some((x) => x > 0);
  if (escrito) { f.refino = ref.reduce((s, x) => s + (x || 0), 0); f.refinos = Object.fromEntries(STATS.map((k, i) => [k, ref[i] || 0])); }
  if (bons && f.nivel >= 1 && f.qualidade && f.potencia && STATS.every((_, i) => atual[i] > 0 && bases[i] > 0)) {
    const falta = (lend) => STATS.map((_, i) => atual[i] / ((f.nivel / 100) * f.qualidade ** EXP[i] * POT[f.potencia] * (f.shiny ? 3 : 1) * lend) - bases[i] - 2 * ivs[i]);
    let d = falta(1);
    if (d.every((x, i) => x > 1.5 * (bases[i] + 2 * ivs[i]))) d = falta(4); // lendário e mítico: tudo vezes 4
    const folga = Math.max(0.3, 60 / f.nivel);
    const certo = d.every((x) => x > -folga && x < 60 && (f.nivel < 100 || Math.abs(x - Math.round(x)) < folga));
    f.confere = escrito ? d.every((x, i) => Math.abs(x - (ref[i] || 0)) < folga || Math.abs(x) < folga) : certo;
    if (!escrito && certo && f.nivel >= 100) { f.refinos = Object.fromEntries(STATS.map((k, i) => [k, Math.max(0, Math.round(d[i]))])); f.refino = Object.values(f.refinos).reduce((s, x) => s + x, 0); }
  }
  if (!f.especie && !f.nome) throw new Error('Não achei o nome do Pokémon nesse texto. Cole a ficha inteira, do jeito que o jogo copia.');
  if (!(f.nivel >= 1)) throw new Error('Não achei o nível nesse texto. Cole a ficha inteira, do jeito que o jogo copia.');
  return f;
}

return { lerFicha };
})();
