// node para-site.js <pasta do site> — escreve ivs.js: quais IVs cada espécie usa, com a mesma conta do MRdeck (nucleo-ivs.js)
const fs = require('fs'); const path = require('path');
const { carregar } = require('./src/motor-pvp'); const { ivsQueUsa } = require('./src/nucleo-ivs');
const VAR = [null, 'F', 'E']; // sem Z-Move, com ele no físico e com ele no especial
const letra = (n) => { const c = String.fromCharCode(48 + n); return c === '\\' ? '!' : c; }; // 0 a 100 numa letra só
const USO = {}; const VIRA = {};
for (const e of carregar().U.SPECIES.values()) {
  USO[e.id] = VAR.map((z) => { const u = ivsQueUsa(e.id, z); return u.pesos.map(letra).join('') + letra(Math.round(u.especial * 100)) + u.uso.join(''); }).join('');
  const v = ivsQueUsa(e.id).vira; if (v.length) VIRA[e.id] = v.map(([n, l]) => `${l[0]}${n}`);
}
const t = `// Quais IVs cada Pokémon usa. Gerado pelo MRdeck (central/para-site.js); não edite à mão.\n'use strict';\nconst USO = ${JSON.stringify(USO)};\nconst VIRA = ${JSON.stringify(VIRA)};\n`;
fs.writeFileSync(path.join(process.argv[2], 'ivs.js'), t); console.log('ivs.js', Object.keys(USO).length, 'espécies,', Math.round(Buffer.byteLength(t) / 1024), 'KB');
