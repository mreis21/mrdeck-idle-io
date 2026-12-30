#!/bin/sh
# BK_LIBS: pasta lib/app do pacote do BookIdle 1.0.21. OUT: onde fica o resultado.
cd "$(dirname "$0")" || exit 1
export DOTNET_CLI_TELEMETRY_OPTOUT=1 DOTNET_NOLOGO=1
dotnet build src/IdleDeck.App -c Release -p:EnableWindowsTargeting=true -p:UseAppHost=false -p:BK_LIBS="$BK_LIBS" -p:Version="${1:-3.10.0}" -p:AssemblyVersion=1.0.21.0 "-p:NoWarn=NU1701%3BMSB3277" -o "$OUT"
