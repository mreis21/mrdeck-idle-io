// As consultas ao jogo, uma de cada vez e devagar: as listas que qualquer jogador vê (P5, Shiny, Pokémon Forte, vitrine do RMT) e o
// tracker do PvP. Só acontecem quando você abre ou pede algo na tela. O que já foi lido vale por alguns minutos, e há um limite de pedidos
// para nunca pesar no servidor.
const ENTRE = 1200;
const VALE = 10 * 60e3;
const JANELA = 10 * 60e3;
const MAX_NA_JANELA = 90;
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const NOMES = { p5: 'o registro de P5', shiny: 'o registro de Shiny', forte: 'o Ranking', rmt: 'o RMT', vendas: 'o RMT' };

class Consultas {
  // contas(): [{ consultar(q), tracker(q) }] das contas abertas no jogo
  constructor({ contas, entre = ENTRE, vale = VALE, maximo = MAX_NA_JANELA, janela = JANELA }) { Object.assign(this, { contas, entre, vale, maximo, janela }); this.vez = Promise.resolve(); this.lidas = new Map(); this.feitas = []; this.ultima = 0; }
  // cada pedido espera o anterior terminar e mais um respiro
  naVez(fn) {
    const minha = this.vez.then(async () => { const falta = this.ultima + this.entre - Date.now(); if (falta > 0) await espera(falta); this.ultima = Date.now(); return fn(); });
    this.vez = minha.catch(() => {});
    return minha;
  }
  guardada(k) { const g = this.lidas.get(k); return g && Date.now() - g.em < this.vale ? g : null; }
  async comCache(k, novo, fn) {
    const g = novo ? null : this.guardada(k); if (g) return g.r;
    const r = await this.naVez(async () => {
      const agora = Date.now(); this.feitas = this.feitas.filter((x) => agora - x < this.janela);
      if (this.feitas.length >= this.maximo) throw new Error(`Já foram muitas consultas seguidas. Espere ${Math.max(1, Math.ceil((this.feitas[0] + this.janela - agora) / 60e3))} min, para não pesar no servidor do jogo.`);
      this.feitas.push(agora);
      return fn();
    });
    this.lidas.set(k, { em: Date.now(), r });
    if (this.lidas.size > 300) this.lidas.delete(this.lidas.keys().next().value);
    return r;
  }
  // Para leituras longas: espera até sobrar folga no limite, para você poder continuar usando a tela
  async folga(sobra = 20, sair = () => false) {
    while (!sair()) { const agora = Date.now(); this.feitas = this.feitas.filter((x) => agora - x < this.janela); if (this.feitas.length < this.maximo - sobra) return; await espera(Math.min(2000, Math.max(50, this.feitas[0] + this.janela - agora))); }
  }
  // Há espaço no limite para uma leitura de fundo, sem atrapalhar o que você abrir agora?
  livre(sobra = 20) { const agora = Date.now(); this.feitas = this.feitas.filter((x) => agora - x < this.janela); return this.feitas.length < this.maximo - sobra; }
  abertas() { const l = this.contas(); if (!l.length) throw new Error('Abra pelo menos uma conta no programa e espere o jogo carregar.'); return l; }
  // q: { lista: 'p5' | 'shiny' | 'forte' | 'rmt', busca, tipos, soAVenda, ordem, criterios, pagina }
  lista(q, novo = false) {
    return this.comCache(JSON.stringify(q), novo, async () => {
      let ultimo = null;
      for (const c of this.abertas()) { // a janela daquela lista está aberta numa conta: pergunta por outra
        try { return await c.consultar(q); } catch (e) { ultimo = e; if (!['janela-aberta', 'ocupada', 'a conta não está conectada', 'sem-conexao'].includes(e.message)) break; }
      }
      const m = ultimo?.message;
      throw new Error(m === 'janela-aberta' ? `Feche ${NOMES[q.lista]} no jogo e tente de novo.` : m === 'sem-resposta' ? 'O jogo não respondeu. Se ele estiver pedindo para confirmar que você é humano, responda na conta e tente de novo.' : 'A conexão com o jogo caiu. Tente de novo em instantes.');
    });
  }
  tracker(q, novo = false) {
    return this.comCache(`t${JSON.stringify(q)}`, novo, async () => {
      try { return await this.abertas()[0].tracker(q); } catch (e) { if (/^Abra /.test(e.message)) throw e; throw new Error(e.message === 'muitas-consultas' ? 'O tracker pediu para esperar um pouco. Tente de novo em um minuto.' : 'O tracker do PvP não respondeu. Tente de novo em instantes.', { cause: e }); }
    });
  }
}
module.exports = { Consultas };
