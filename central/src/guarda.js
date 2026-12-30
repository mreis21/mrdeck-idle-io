// Arquivo de configuração do programa (JSON), gravado por inteiro e com troca segura.
const fs = require('fs');

function abrir(arquivo, padrao, { compacto = false } = {}) {
  let dados;
  try { dados = JSON.parse(fs.readFileSync(arquivo, 'utf8')); } catch { dados = null; }
  let valor = juntar(padrao, dados);
  let relogio = null;
  const gravar = () => {
    clearTimeout(relogio);
    relogio = null;
    try { fs.writeFileSync(`${arquivo}.tmp`, JSON.stringify(valor, null, compacto ? 0 : 1)); fs.renameSync(`${arquivo}.tmp`, arquivo); } catch (err) { console.error('não foi possível salvar', arquivo, err.message); }
  };
  return {
    get: () => valor,
    set: (novo) => { valor = novo; relogio ??= setTimeout(gravar, 300); return valor; },
    mudar(fn) { fn(valor); return this.set(valor); },
    gravar,
  };
}

// Completa o que falta com o padrão (só em objetos; listas e valores ficam como estão)
function juntar(padrao, dados) {
  if (dados === null || dados === undefined) return structuredClone(padrao);
  if (typeof padrao !== 'object' || padrao === null || Array.isArray(padrao) || typeof dados !== 'object' || Array.isArray(dados)) return dados;
  const out = { ...dados };
  for (const [k, v] of Object.entries(padrao)) out[k] = juntar(v, dados[k]);
  return out;
}

module.exports = { abrir, juntar };
