// O tracker público do PvP (pokeidle.io/tracker): o que mais se usa no Ranqueado, quem usa e o placar dos treinadores.
const { especieDe, nomeDe } = require('./motor-pvp');
const PAGINAS_META = 5; // 200 Pokémons mais usados: dali para baixo é partida de menos para dizer alguma coisa
const FAIXAS = ['todas', 'baixo', 'alto', 'bronze', 'prata', 'ouro', 'platina', 'diamante', 'mestre'];
const faixaDe = (f) => (FAIXAS.includes(f) ? f : 'todas');
const linha = (x) => ({ especie: Number(x.id), nome: nomeDe(x.id) ?? String(x.nome ?? '').slice(0, 40), tipos: (especieDe(x.id)?.t ?? x.tipos ?? []).slice(0, 2), partidas: Number(x.partidas) || 0, vence: Number(x.winrate) || 0, dano: Number(x.danoPorEntrada) || 0, recebe: Number(x.recebidoPorEntrada) || 0, abates: Number(x.abatesPorEntrada) || 0, vive: Number(x.sobrevivencia) || 0 });
const contra = (l) => (Array.isArray(l) ? l : []).filter((x) => Number(x.partidas) >= 30).slice(0, 8).map((x) => ({ especie: Number(x.id), nome: nomeDe(x.id) ?? x.nome, partidas: x.partidas, vence: x.winrate }));

async function meta(c, faixa, novo = false, paginas = PAGINAS_META) {
  const f = faixaDe(faixa); const l = []; let amostra = 0; let temporada = null;
  for (let pagina = 0; pagina < paginas; pagina++) {
    const r = await c.tracker({ rota: 'meta', faixa: f, ordem: 'uso', pagina }, novo);
    if (!Array.isArray(r?.linhas)) break;
    amostra = r.amostra || amostra; temporada = r.temporada ?? temporada; l.push(...r.linhas.map(linha));
    if (r.linhas.length < (r.porPagina || 40)) break;
  }
  return { faixa: f, temporada, amostra, linhas: l.map((x) => ({ ...x, uso: amostra ? x.partidas / amostra : 0 })) };
}
async function especie(c, id, faixa) {
  const r = await c.tracker({ rota: 'pokemon', id, faixa: faixaDe(faixa) });
  if (!r?.pokemon) throw new Error('Esse Pokémon ainda não tem partidas nesta temporada.');
  return { ...linha(r.pokemon), perde: contra(r.counters), ganha: contra(r.vitimas), mestres: (r.jogadores ?? []).slice(0, 10).map((x) => ({ nick: String(x.nick).slice(0, 30), partidas: x.partidas, vence: x.winrate })) };
}
async function ladder(c, paginas, novo = false) {
  const l = []; let total = 0; let temporada = null;
  for (let pagina = 0; pagina < Math.min(6, Math.max(1, paginas)); pagina++) {
    const r = await c.tracker({ rota: 'ladder', pagina }, novo); if (!Array.isArray(r?.linhas)) break;
    total = r.total || total; temporada = r.temporada ?? temporada;
    l.push(...r.linhas.map((x) => ({ pos: x.posicao, nick: String(x.nick).slice(0, 30), nivel: x.nivel, pontos: x.pontos, vitorias: x.vitorias, derrotas: x.derrotas, vence: x.winrate, elo: String(x.rotulo ?? '') })));
  }
  return { total, temporada, linhas: l };
}
// Aceita o nick ou o link do tracker
function nickDe(texto) {
  const t = String(texto ?? '').trim(); const link = /\/tracker\/j\/([^/?#\s]+)/i.exec(t); let n = t;
  if (link) { try { n = decodeURIComponent(link[1]); } catch { return null; } }
  n = n.replace(/^@/, '').trim();
  return n && n.length <= 30 && !/[\u0000-\u001f"\\<>]/.test(n) ? n : null;
}
async function jogador(c, texto, novo = false) {
  const nick = nickDe(texto); if (!nick) throw new Error('Escreva o nick do treinador.');
  const r = await c.tracker({ rota: 'jogador', nick }, novo);
  if (!r?.jogador) throw new Error(`Não achei ${nick} no tracker. Confira o nick; só aparece quem já jogou o Ranqueado.`);
  const t = r.totais ?? {}; const u = (r.partidas ?? [])[0];
  return { nick: String(r.jogador.nick).slice(0, 30), nivel: r.jogador.nivel, guild: r.jogador.guild?.nome ?? null, rank: r.rank ? { pos: r.rank.posicao, pontos: r.rank.pontos, vitorias: r.rank.vitorias, derrotas: r.rank.derrotas, vence: r.rank.winrate, elo: r.rank.rotulo } : null,
    partidas: t.partidas ?? 0, vence: t.partidas ? t.vitorias / t.partidas : null, time: (u?.eu?.pks ?? []).slice(0, 5).map((x) => ({ especie: Number(x.id), nome: nomeDe(x.id) ?? x.nome, shiny: !!x.shiny })), timeEm: u?.em ? Date.parse(u.em) : null,
    ultimas: (r.partidas ?? []).slice(0, 20).map((x) => x.venci === true), pokemons: (r.pokemons ?? []).slice(0, 15).map((x) => ({ ...linha(x), fatia: Number(x.fatiaDano) || 0 })), perde: contra(r.counters), ganha: contra(r.vitimas) };
}
// As últimas partidas de uma das suas contas, para o treino do PvP
async function partidasDe(c, nick) { const r = await c.tracker({ rota: 'jogador', nick }, true); return Array.isArray(r?.partidas) ? r.partidas : []; }
module.exports = { partidasDe, meta, especie, ladder, jogador, nickDe, FAIXAS };
