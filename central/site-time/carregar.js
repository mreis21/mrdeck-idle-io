// O mesmo que o Web Worker do site carrega, para rodar no Node (testes e geração)
const fs = require('fs'); const path = require('path'); const vm = require('vm');
const MOTOR = ['catalogo/especies.js', 'catalogo/alcances.js', 'catalogo/passivas.js', 'catalogo/pve-power.js', 'js/motor.js', 'js/tabuleiro.js', 'deck/units.js'].map((f) => path.join(__dirname, '../src/pvp-motor', f));
function carregar({ campo = null, forca = null } = {}) {
  const c = { console }; c.window = c; c.self = c; vm.createContext(c); for (const f of MOTOR) vm.runInContext(fs.readFileSync(f, 'utf8'), c, { filename: f });
  c.SIM_CAMPO = campo; c.SIM_FORCA = forca; vm.runInContext(fs.readFileSync(path.join(__dirname, 'nucleo.js'), 'utf8'), c, { filename: 'nucleo.js' }); return c;
}
module.exports = { carregar, MOTOR };
