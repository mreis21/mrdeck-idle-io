// O que vale a pena fazer todo dia e toda semana no jogo, com a hora em que cada coisa renova (horário de Brasília, UTC-3).
const HORA = 3600e3; const DIA = 24 * HORA;
const PADRAO = [
  { id: 'passe', quando: 'dia', nome: 'Resgatar o Passe', texto: 'Botão Passe. Faltou um dia, a trilha volta ao Dia 1.' },
  { id: 'questsdia', quando: 'dia', nome: 'Quests de PvP do dia', texto: 'PvP → Quests: 5 por dia. Só conta partida ranqueada.' },
  { id: 'voto', quando: 'dia', nome: 'Votar no jogo', texto: 'Quadradinho VOTE. Um voto por dia para cada nick.' },
  { id: 'planilha', quando: 'dia', nome: 'Baixar a planilha de preços', texto: 'RMT → Tabela de preços → Exportar planilha, e solte o arquivo aqui.' },
  { id: 'bosses', quando: 'virada', nome: 'Bosses da região', texto: 'Cada boss da trinca dá um prêmio (tickets, fragmentos de Mega ou de Z-Move), e às 18:00 os prêmios trocam de boss.' },
  { id: 'torre', quando: 'virada', nome: 'Torre Eterna', texto: 'Uma entrada por dia, pelo Centro Pokemon.' },
  { id: 'questssemana', quando: 'semana', nome: 'Quests de PvP da semana', texto: 'São 8, e fecham no domingo à meia-noite junto com a escada.' },
  { id: 'showdown', quando: 'quarta', nome: 'Showdown', texto: 'Quarta, 21:00. Sem shiny, P5, lendário, Outland, Z-Move nem AoE.' },
];
// Quando começou o período de agora: a marca feita antes disso já não vale
function inicio(quando, agora = Date.now()) {
  const br = agora - 3 * HORA; // relógio de Brasília lido como UTC
  const meia = Math.floor(br / DIA) * DIA;
  if (quando === 'virada') return (br - meia >= 18 * HORA ? meia : meia - DIA) + 18 * HORA + 3 * HORA;
  const dow = new Date(meia).getUTCDay();
  if (quando === 'semana') return meia - dow * DIA + 3 * HORA;
  if (quando === 'quarta') { const d = (dow - 4 + 7) % 7; return meia - d * DIA + 3 * HORA; } // vira na quinta, depois do torneio
  return meia + 3 * HORA;
}
const fim = (quando, agora = Date.now()) => inicio(quando, agora) + (quando === 'semana' || quando === 'quarta' ? 7 * DIA : DIA);

function resumo(d, contas, agora = Date.now()) {
  const itens = [...PADRAO, ...(d.minhas ?? [])];
  return itens.map((x) => { const de = inicio(x.quando, agora); return { ...x, fim: fim(x.quando, agora), feito: Object.fromEntries(contas.map((c) => [c.id, (d.feitos?.[`${c.id}:${x.id}`] ?? 0) >= de])) }; });
}

module.exports = { PADRAO, inicio, fim, resumo };
