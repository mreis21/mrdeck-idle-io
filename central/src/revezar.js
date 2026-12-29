// O guia da Equipe de hunt: quem evoluir agora, quem sai, quem entra no lugar e quem já está pronto para vender.
// Ele só olha a conta e diz o que fazer. Desde 28/12/2026 os Termos do jogo só deixam as automações do próprio jogo jogarem pela pessoa,
// então trocar, evoluir e guardar na Coleção é com ela. Quem entra vem sempre da Coleção: é a lista do que ela quer aprontar.
const { abrir } = require('./guarda');
const { xpTotal, FOLGA_TREINADOR } = require('./nucleo-xp');
const Planos = require('./planos');

const VAGAS = 5;
const FRACO = 0.4; // abaixo disso do nível do mais forte, a vaga é de quem está subindo
const REGRA = 2; // a regra de quem reveza mudou na 3.3: a escolha antiga de vagas é refeita
const vagaDe = (p) => (p.slot === null || p.slot === undefined ? null : Number(p.slot));
const resumo = (p) => ({ id: p.id, nome: p.nome, especie: p.speciesId, shiny: !!p.shiny, potencia: p.potencia, nivel: p.level, nota: p.nota });

class Revezar {
  // contas: a lista de contas; plano: o caminho de um Pokémon; temPedra(conta, nome) -> true, false ou null (ainda não sei)
  constructor({ contas, temPedra = () => null, doTime = () => new Set(), arquivo, plano = Planos.plano, aoMudar = () => {} }) {
    Object.assign(this, { contas, temPedra, doTime, plano, aoMudar });
    this.guarda = abrir(arquivo, { contas: {} });
    if (this.guarda.get().regra !== REGRA) this.guarda.mudar((d) => { d.regra = REGRA; for (const c of Object.values(d.contas)) c.vagas = null; });
  }
  de(id) { return this.guarda.get().contas[id] ?? { vagas: null, quietos: [], frente: [] }; }
  mudar(id, fn) { this.guarda.mudar((d) => { fn(d.contas[id] ??= { vagas: null, quietos: [], frente: [] }); }); this.aoMudar(); }

  // Raro ou com investimento: evoluir muda a espécie para sempre, então vale pensar duas vezes
  raro(p) { return !!(p.shiny || Number(p.potencia) >= 5 || p.starter || p.heldItemId || p.tmElemental || p.tmAoe || Number(p.refinoTotal) > 0 || this.plano(p).lendario); }
  // Comum, chega à nota 3,5 e não falta a pedra: é só clicar em evoluir
  podeEvoluir(id, p) {
    const x = this.plano(p); const passo = x.vira?.passos[0];
    if (x.estado !== 'evoluir' || !passo?.id || this.raro(p) || this.semChance({ p, pl: x })) return null;
    return this.temPedra(id, passo.pedra) === false ? null : passo;
  }
  // Tem o que fazer na Equipe: subir até o próximo nível, ou evoluir agora
  precisa(p, id) { const x = this.plano(p); return (x.alvo && x.estado !== 'fraco' && x.estado !== 'evoluir') || (id !== undefined && this.podeEvoluir(id, p)) ? x : null; }
  // Vagas que revezam: as que você marcou. Sem escolha sua, as de quem está subindo, as livres e as de quem está muito abaixo do mais forte.
  // Os fortes, os raros já prontos e o mais forte de todos ficam.
  vagasDe(id, equipe) {
    const v = this.de(id).vagas;
    if (Array.isArray(v) && v.length === VAGAS) return v.map(Boolean);
    const forte = [...equipe].sort((a, b) => b.level - a.level)[0];
    return Array.from({ length: VAGAS }, (_, i) => { const p = equipe.find((x) => vagaDe(x) === i); if (!p) return equipe.length > 0; if (p === forte) return false; return !!this.precisa(p, id) || (p.level < forte.level * FRACO && !this.raro(p)); });
  }
  // Ele vale: chega à nota 3,5, ou é raro. Se ainda não é da Coleção, vai para ela quando sai da Equipe, para não ficar no Depot
  vale(p) { return this.raro(p) || this.plano(p).estado !== 'fraco'; }
  situacao(id) {
    const v = this.contas.viva(id); const cfg = this.de(id);
    const todos = v.estado.pokemons ?? [];
    const naCasa = new Set((v.estado.casas ?? []).flatMap((k) => k.postos ?? []).filter(Boolean).map(Number));
    const equipe = todos.filter((p) => vagaDe(p) !== null).sort((a, b) => vagaDe(a) - vagaDe(b));
    const vagas = this.vagasDe(id, equipe);
    const teto = Number(v.estado.level) > 0 ? Number(v.estado.level) + FOLGA_TREINADOR : Infinity;
    const quietos = new Set(cfg.quietos); const frente = new Map(cfg.frente.map((x, i) => [x, i]));
    const falta = (p, pl) => (pl.alvo ? Math.max(0, xpTotal(pl.alvo) - xpTotal(p.level)) : 0); // quem já pode evoluir vem primeiro
    const daColecao = todos.filter((p) => p.colecao && vagaDe(p) === null);
    const fila = daColecao.filter((p) => !naCasa.has(Number(p.id)) && !quietos.has(p.id) && (p.starter || p.level <= teto)).map((p) => ({ p, pl: this.precisa(p) })).filter((x) => x.pl)
      .sort((a, b) => (frente.get(a.p.id) ?? 1e9) - (frente.get(b.p.id) ?? 1e9) || falta(a.p, a.pl) - falta(b.p, b.pl) || a.p.id - b.p.id);
    const itens = new Map(Object.entries(v.estado.items ?? {}).map(([k, n]) => [Number(k), Number(n)]));
    const evoluir = todos.filter((p) => (p.colecao || vagaDe(p) !== null) && !quietos.has(p.id)).map((p) => ({ p, pl: this.plano(p) })).filter((x) => x.pl.estado === 'evoluir' && !this.semChance(x)).sort((a, b) => b.p.level - a.p.level);
    const colecao = todos.filter((p) => p.colecao || vagaDe(p) !== null);
    const usados = this.doTime(id); // o time de PvP e os fixos da Equipe são seus de uso, não de venda
    const completos = colecao.filter((p) => { if (usados.has(p.id) || (vagaDe(p) !== null && !vagas[vagaDe(p)])) return false; const x = this.plano(p); return x.estado === 'pronto' && !x.alvo; });
    return { conectada: v.conectada, vagas, completos, quietos: daColecao.filter((p) => quietos.has(p.id)).length, itens,
      equipe: Array.from({ length: VAGAS }, (_, i) => { const p = equipe.find((x) => vagaDe(x) === i); if (!p) return { vaga: i, reveza: vagas[i], p: null }; const pl = this.plano(p); return { vaga: i, reveza: vagas[i], p, pl, ativo: Number(v.estado.activeId) === Number(p.id), saiu: vagas[i] && !this.precisa(p, id)}; }),
      fila, evoluir };
  }
  semChance({ p, pl }) { return !(p.shiny || pl.lendario || (pl.vira?.nota ?? 0) >= 3.5); }
  // As trocas que valem agora: cada vaga livre ou de quem já não sobe recebe o próximo da fila. Sempre fica alguém na Equipe.
  trocas(id, s = this.situacao(id)) {
    const dentro = s.equipe.filter((x) => x.p).length; const l = [];
    for (const v of s.equipe.filter((x) => x.reveza && (!x.p || x.saiu))) {
      const e = s.fila[l.length]; if (!e || (v.p && dentro < 2)) break;
      l.push({ vaga: v.vaga, sai: v.p, entra: e.p, plano: e.pl, guardar: !!v.p && !v.p.colecao && this.vale(v.p) });
    }
    return l;
  }

  // O que a tela mostra
  paraTela(id, preco = () => null, valor = () => 0) {
    const s = this.situacao(id);
    const pl = (x) => ({ estado: x.estado, alvo: x.alvo, frase: x.frase, vira: x.vira ? { nome: x.vira.nome, prox: x.vira.passos[0]?.nome ?? x.vira.nome, especie: x.vira.especie, nota: x.vira.nota, pedra: x.vira.passos[0]?.pedra ?? null } : null });
    const { itens, ...r } = s;
    return { conta: id, ...r, frase: this.fraseDe(id, s), trocas: this.trocas(id, s).map((x) => ({ vaga: x.vaga, sai: x.sai ? resumo(x.sai) : null, entra: resumo(x.entra), alvo: x.plano.alvo, vira: x.plano.vira?.passos[0]?.nome ?? null, guardar: x.guardar })), equipe: s.equipe.map((x) => (x.p ? { ...x, p: resumo(x.p), pl: pl(x.pl) } : x)), total: s.fila.length, fila: s.fila.slice(0, 40).map((x) => ({ ...resumo(x.p), pl: pl(x.pl), frente: this.de(id).frente.includes(x.p.id) })),
      evoluir: s.evoluir.slice(0, 60).map((x) => ({ ...resumo(x.p), pl: pl(x.pl), tem: this.temPedra(id, x.pl.vira.passos[0].pedra), raro: this.raro(x.p), facil: !!this.podeEvoluir(id, x.p), naEquipe: vagaDe(x.p) !== null })).sort((a, b) => Number(b.facil) - Number(a.facil)), totalEvoluir: s.evoluir.length,
      completos: s.completos.length, prontos: s.completos.map((p) => ({ ...resumo(p), preco: preco(p) })).sort((a, b) => valor(b.preco) - valor(a.preco)).slice(0, 40), soma: s.completos.reduce((t, p) => t + Math.max(0, valor(preco(p))), 0) };
  }

  // O que há para fazer, numa frase
  fazer(id, s = this.situacao(id)) { return s.evoluir.filter((x) => this.podeEvoluir(id, x.p)).length + this.trocas(id, s).length; }
  fraseDe(id, s = this.situacao(id)) {
    const n = (v) => v.toLocaleString('pt-BR');
    if (!s.conectada) return { tom: 'fraco', texto: 'Esperando o jogo abrir nesta conta.' };
    const f = this.fazer(id, s); const subindo = s.equipe.filter((v) => v.p && v.reveza && !v.saiu);
    if (f) return { tom: 'bom', texto: `${f === 1 ? '1 coisa' : `${n(f)} coisas`} para fazer agora:` };
    if (subindo.length) return { tom: 'fraco', texto: `Nada a fazer agora. ${subindo.length === 1 ? `${subindo[0].p.nome} está` : `${subindo.length} Pokémons estão`} subindo, e eu aviso quando chegar no nível.` };
    if (s.fila.length) return { tom: 'ruim', texto: 'Todas as vagas estão fixas. Solte pelo menos uma para os próximos entrarem.' };
    return { tom: 'fraco', texto: 'Tudo pronto: ninguém da Coleção precisa subir.' };
  }

  vaga(id, i, reveza) {
    const s = this.situacao(id); const v = [...s.vagas]; v[Number(i)] = !!reveza;
    if (v.every((x, k) => x || !s.equipe[k].p)) throw new Error('Deixe pelo menos um Pokémon forte fixo, para a Equipe não cair na hunt.');
    this.mudar(id, (c) => { c.vagas = v; });
  }
  quieto(id, pokemon, on = true) { this.mudar(id, (c) => { c.quietos = c.quietos.filter((x) => x !== Number(pokemon)); if (on) c.quietos.push(Number(pokemon)); c.quietos = c.quietos.slice(-500); }); }
  liberar(id) { this.mudar(id, (c) => { c.quietos = []; }); }
  passarNaFrente(id, pokemon) { this.mudar(id, (c) => { c.frente = [Number(pokemon), ...c.frente.filter((x) => x !== Number(pokemon))].slice(0, 50); }); }
}

module.exports = { Revezar, VAGAS, resumo };
