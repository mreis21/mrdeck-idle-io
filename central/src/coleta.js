// As vendas dos últimos 30 dias da Tabela de preços do RMT, lidas aos poucos para o preço justo não ficar velho. São as mesmas linhas que o jogo
// mostra a qualquer jogador em RMT → Tabela de preços. Nunca compra nem anuncia. Primeiro o que é raro (shiny e P5), que é onde faltam vendas.
const HORA = 3600e3;
const RECENTES = 0.5 * HORA; const FUNDO = 24 * HORA; const RESERVA = 40; const VALE_UM = 0.5 * HORA;
const VOLTAS = {
  recentes: [[{ soShiny: 1 }, 6], [{ soP5: 1 }, 6], [{}, 3]],
  fundo: [[{ soShiny: 1, soP5: 1, ordem: 'caros' }, 4], [{ soShiny: 1, moeda: 'orb', ordem: 'caros' }, 14], [{ soShiny: 1, ordem: 'potencia' }, 6], [{ soShiny: 1, ordem: 'nota' }, 6], [{ soP5: 1, moeda: 'orb', ordem: 'caros' }, 10], [{ soP5: 1, moeda: 'gold', ordem: 'caros' }, 6], [{ moeda: 'orb', ordem: 'caros' }, 8], [{ ordem: 'nivel' }, 8]],
};
class Coleta {
  // cfg: { get, mudar } guarda quando foi a última volta; aoChegar(linhas) soma nas vendas e diz quantas eram novas
  constructor({ consultas, cfg, aoChegar }) { Object.assign(this, { consultas, cfg, aoChegar }); this.indo = null; this.vistos = new Map(); }
  async pagina(q, pagina) { const r = await this.consultas.lista({ lista: 'vendas', ...q, pagina }, true); return { novas: this.aoChegar(r.linhas), n: r.linhas.length, temMais: r.temMais, linhas: r.linhas }; }
  async volta(nome, sair) {
    let novas = 0;
    for (const [q, max] of VOLTAS[nome]) for (let p = 0; p < max; p++) {
      await this.consultas.folga(RESERVA, sair); if (sair()) return null;
      const r = await this.pagina(q, p); novas += r.novas;
      if (!r.temMais || !r.n || (nome === 'recentes' && !r.novas)) break; // daqui para trás já está tudo guardado
    }
    return novas;
  }
  // Chamado de minuto em minuto; quase sempre não há nada a fazer
  async vez(podeIr = () => true) {
    if (this.indo || !podeIr()) return; const c = this.cfg.get().coleta ?? {}; const agora = Date.now();
    const nome = agora - (c.fundo ?? 0) > FUNDO ? 'fundo' : agora - (c.recentes ?? 0) > RECENTES ? 'recentes' : null; if (!nome) return;
    this.indo = nome;
    try { const novas = await this.volta(nome, () => !podeIr()); if (novas === null) return; this.cfg.mudar((x) => { x.coleta = { ...x.coleta, [nome]: Date.now(), novas: (nome === 'fundo' ? 0 : x.coleta?.novas ?? 0) + novas }; }); } finally { this.indo = null; }
  }
  // Um Pokémon que você abriu: as vendas dele mesmo, pelo número, e as mais caras e mais novas da espécie
  async deUm(f, nome) {
    const k = `${f.id ?? ''}|${f.speciesId}|${f.shiny ? 1 : 0}|${f.potencia >= 5 ? 1 : 0}`; const antes = this.vistos.get(k); if (antes && Date.now() - antes.em < VALE_UM) return antes.r;
    const g = { busca: nome, ...(f.shiny ? { soShiny: 1 } : {}), ...(f.potencia >= 5 ? { soP5: 1 } : {}) }; let novas = 0;
    if (f.id) novas += (await this.pagina({ pid: f.id }, 0)).novas;
    novas += (await this.pagina(g, 0)).novas;
    if (f.shiny && f.potencia >= 3) novas += (await this.pagina({ busca: nome, soShiny: 1, ordem: 'caros' }, 0)).novas;
    const r = { novas }; this.vistos.set(k, { em: Date.now(), r }); if (this.vistos.size > 200) this.vistos.delete(this.vistos.keys().next().value); return r;
  }
}
module.exports = { Coleta, VOLTAS };
