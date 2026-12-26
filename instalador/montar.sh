#!/bin/sh
# Junta o BookIdle oficial 1.0.21 com a versão compilada aqui e gera o instalador
set -e
cd "$(dirname "$0")"
V=${1:-1.0.0}
OFICIAL=${BK_LIBS:?diga onde está a pasta lib/app do pacote do BookIdle 1.0.21}
OUT=${OUT:?diga onde está a compilação do programa}
rm -rf pacote; cp -r "$OFICIAL" pacote; rm -f pacote/Squirrel.exe pacote/BookIdle_ExecutionStub.exe
cp "$OUT/BookIdle.dll" "$OUT/IdleDeck.Core.dll" pacote/
rm -rf pacote/Central; cp -r ../src/IdleDeck.App/Central pacote/Central
cp ../src/IdleDeck.App/Resources/AppIcon.ico pacote/MRdeck.ico
node icone-exe.mjs pacote/BookIdle.exe pacote/MRdeck.ico "$V"
cp ../LICENSE pacote/LICENCA.txt; cp AVISOS-DE-TERCEIROS.md pacote/
makensis -V2 -DVERSAO="$V" -DORIGEM="pacote" -DSAIDA="MRdeck-Idle-IO-Instalador-$V.exe" instalador.nsi
