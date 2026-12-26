// node icone-exe.mjs <exe> <ico> <versao>: troca o ícone e os textos do executável (o arquivo original não é assinado)
import fs from 'node:fs';
import * as PELibrary from 'pe-library';
import * as ResEdit from 'resedit';
const [, , arq, ico, versao] = process.argv;
const exe = PELibrary.NtExecutable.from(fs.readFileSync(arq), { ignoreCert: true });
const res = PELibrary.NtExecutableResource.from(exe);
const icones = ResEdit.Data.IconFile.from(fs.readFileSync(ico)).icons.map((i) => i.data);
const grupos = ResEdit.Resource.IconGroupEntry.fromEntries(res.entries);
const g = grupos[0] ?? { id: 32512, lang: 0 };
ResEdit.Resource.IconGroupEntry.replaceIconsForResource(res.entries, g.id, g.lang, icones);
const [v] = ResEdit.Resource.VersionInfo.fromEntries(res.entries);
if (v) {
  const [a, b, c] = versao.split('.').map(Number);
  for (const l of v.getAllLanguagesForStringValues()) v.setStringValues(l, { ProductName: 'MRdeck Idle IO', FileDescription: 'MRdeck Idle IO', ProductVersion: versao, FileVersion: versao, LegalCopyright: 'MIT. Baseado no BookIdle, de Tickelicia' });
  v.setFileVersion(a, b, c, 0); v.setProductVersion(a, b, c, 0);
  v.outputToResourceEntries(res.entries);
}
res.outputResource(exe);
fs.writeFileSync(arq, Buffer.from(exe.generate()));
console.log('ícones', grupos.length, '->', icones.length, 'tamanhos; versão', v ? 'trocada' : 'sem recurso');
