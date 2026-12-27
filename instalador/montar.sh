#!/bin/sh
# Junta o Windows Desktop Runtime e o WebView2 (do pacote do BookIdle 1.0.21) com o MRdeck compilado aqui e gera o instalador.
# BK_LIBS: pasta lib/app do pacote. OUT: onde o compilar.sh deixou o resultado.
set -e
cd "$(dirname "$0")"
V=${1:-1.0.0}
OFICIAL=${BK_LIBS:?}
: "${OUT:?}"
rm -rf pacote; cp -r "$OFICIAL" pacote; rm -f pacote/Squirrel.exe pacote/BookIdle_ExecutionStub.exe
cp "$OUT/BookIdle.dll" "$OUT/IdleDeck.Core.dll" pacote/
rm -rf pacote/Central; cp -r ../src/Central pacote/Central
cp ../src/MRdeck/Resources/AppIcon.ico pacote/MRdeck.ico
node icone-exe.mjs pacote/BookIdle.exe pacote/MRdeck.ico "$V"
cp ../LICENSE pacote/LICENCA.txt; cp AVISOS-DE-TERCEIROS.md pacote/
makensis -V2 -DVERSAO="$V" -DORIGEM="pacote" -DSAIDA="MRdeck-Idle-IO-Instalador-$V.exe" instalador.nsi
