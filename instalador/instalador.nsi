Unicode true
ManifestDPIAware true
!include "MUI2.nsh"
!include "x64.nsh"
!include "FileFunc.nsh"
!define NOME "MRdeck Idle IO"
!define ANTIGO "BookIdle Central"
!define CHAVE "Software\Microsoft\Windows\CurrentVersion\Uninstall\BookIdleCentral"
Name "${NOME}"
OutFile "${SAIDA}"
InstallDir "$LOCALAPPDATA\Programs\BookIdle Central"
RequestExecutionLevel user
SetCompressor /SOLID lzma
SetCompressorDictSize 64
AutoCloseWindow true
ShowInstDetails nevershow
!define MUI_ICON "../src/IdleDeck.App/Resources/AppIcon.ico"
!define MUI_UNICON "../src/IdleDeck.App/Resources/AppIcon.ico"
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "PortugueseBR"
VIProductVersion "${VERSAO}.0"
VIAddVersionKey /LANG=1046 "ProductName" "${NOME}"
VIAddVersionKey /LANG=1046 "FileDescription" "Instalador do ${NOME}"
VIAddVersionKey /LANG=1046 "FileVersion" "${VERSAO}"
VIAddVersionKey /LANG=1046 "LegalCopyright" "MIT"

Function .onInit
  ${IfNot} ${RunningX64}
    MessageBox MB_ICONSTOP "Este programa precisa do Windows de 64 bits."
    Quit
  ${EndIf}
FunctionEnd

; o BookIdle (o antigo ou este) segura este nome enquanto está aberto
Function BookIdleAberto
  System::Call 'kernel32::OpenMutexW(i 0x100000, i 0, w "Local\BookIdle") p .r0'
  ${If} $0 P<> 0
    System::Call 'kernel32::CloseHandle(p r0)'
    StrCpy $1 1
  ${Else}
    StrCpy $1 0
  ${EndIf}
FunctionEnd

Section "Programa"
  Call BookIdleAberto
  ${If} $1 = 1
    MessageBox MB_OKCANCEL|MB_ICONINFORMATION "O programa está aberto. Clique em OK para fechá-lo e continuar.$\r$\n$\r$\nSeus logins, regras do Sniper e ajustes não mudam." IDOK fechar
    Abort
    fechar:
    DetailPrint "Fechando o programa…"
    nsExec::Exec 'taskkill /F /IM BookIdle.exe'
    Pop $0
    Sleep 4000
    Call BookIdleAberto
    ${If} $1 = 1
      MessageBox MB_OK|MB_ICONSTOP "Não consegui fechar o programa. Feche pelo ícone perto do relógio (botão direito, Sair) e abra este instalador de novo."
      Abort
    ${EndIf}
  ${EndIf}
  RMDir /r "$INSTDIR\Central"
  SetOutPath "$INSTDIR"
  File /r "${ORIGEM}/*.*"
  WriteUninstaller "$INSTDIR\Desinstalar.exe"
  ; o nome mudou: sai o atalho antigo da Central (o do BookIdle original, se houver, fica como está)
  Delete "$DESKTOP\${ANTIGO}.lnk"
  Delete "$SMPROGRAMS\${ANTIGO}.lnk"
  CreateShortCut "$DESKTOP\${NOME}.lnk" "$INSTDIR\BookIdle.exe" "" "$INSTDIR\MRdeck.ico" 0
  CreateShortCut "$SMPROGRAMS\${NOME}.lnk" "$INSTDIR\BookIdle.exe" "" "$INSTDIR\MRdeck.ico" 0
  WriteRegStr HKCU "${CHAVE}" "DisplayName" "${NOME}"
  WriteRegStr HKCU "${CHAVE}" "DisplayVersion" "${VERSAO}"
  WriteRegStr HKCU "${CHAVE}" "DisplayIcon" "$INSTDIR\MRdeck.ico"
  WriteRegStr HKCU "${CHAVE}" "UninstallString" '"$INSTDIR\Desinstalar.exe"'
  WriteRegStr HKCU "${CHAVE}" "InstallLocation" "$INSTDIR"
  WriteRegDWORD HKCU "${CHAVE}" "NoModify" 1
  WriteRegDWORD HKCU "${CHAVE}" "NoRepair" 1
  ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
  WriteRegDWORD HKCU "${CHAVE}" "EstimatedSize" $0
SectionEnd

Function .onInstSuccess
  Exec '"$INSTDIR\BookIdle.exe"'
FunctionEnd

Section "Uninstall"
  Delete "$DESKTOP\${NOME}.lnk"
  Delete "$SMPROGRAMS\${NOME}.lnk"
  ; os logins e os ajustes ficam em BookIdleData, que é do BookIdle original também: nada ali é apagado
  RMDir /r "$INSTDIR"
  DeleteRegKey HKCU "${CHAVE}"
SectionEnd
