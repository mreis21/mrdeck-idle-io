// A passiva de PvP de cada espécie, com o nome que o jogo mostra
const { carregar } = require('./motor-pvp');
const passivaDe = (id) => { try { return carregar().U.passiveOf(Number(id)); } catch { return null; } };
const nomeDaPassiva = (id) => { const p = passivaDe(id); return p ? p.split('_').map((x) => x[0].toUpperCase() + x.slice(1)).join(' ') : null; };
module.exports = { passivaDe, nomeDaPassiva };
