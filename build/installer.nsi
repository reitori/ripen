; The installer for Windows. package-win.mjs runs it.
; It installs for the person who opens it, in their own folder, so nobody has to be an administrator.
Unicode true
!include MUI2.nsh
!include FileFunc.nsh
!include x64.nsh
!include WinVer.nsh

!define ID "local.ripen.app"
!define ENTRY "Software\Microsoft\Windows\CurrentVersion\Uninstall\${ID}"
Name "Ripen"
OutFile "${OUT}"
InstallDir "$LOCALAPPDATA\Programs\Ripen"
RequestExecutionLevel user
!ifdef QUICK ; to try something out: much faster to make, and larger
  SetCompressor zlib
!else
  SetCompressor /SOLID lzma
  SetCompressorDictSize 64
!endif
BrandingText "Ripen ${VERSION}"
VIProductVersion "${VERSION}.0"
VIAddVersionKey ProductName "Ripen"
VIAddVersionKey FileDescription "Ripen Setup"
VIAddVersionKey FileVersion "${VERSION}"
VIAddVersionKey ProductVersion "${VERSION}"
VIAddVersionKey LegalCopyright "MIT License"

!define MUI_ICON "${ICON}"
!define MUI_UNICON "${ICON}"
!define MUI_WELCOMEFINISHPAGE_BITMAP "${PICTURE}"
!define MUI_FINISHPAGE_TITLE "Ripen is ready"
!define MUI_FINISHPAGE_TEXT "You find it in the Start menu and on your desktop."
!define MUI_FINISHPAGE_RUN "$INSTDIR\Ripen.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Open Ripen now"
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!define MUI_UNCONFIRMPAGE_TEXT_TOP "This takes Ripen off this PC. Your sessions stay in $APPDATA\Ripen, in case you install it again. Delete that folder too if you don't need them."
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE English

; Ask a Ripen that is open to quit, and wait until its files are free. Closing its window wouldn't do it.
!macro MAKE_ROOM
  ${If} ${FileExists} "$INSTDIR\Ripen.exe"
    DetailPrint "Closing Ripen"
    ExecWait '"$INSTDIR\Ripen.exe" --quit'
    StrCpy $1 0
    ${Do}
      Sleep 300
      ClearErrors
      FileOpen $0 "$INSTDIR\Ripen.exe" a
      ${IfNot} ${Errors}
        FileClose $0
        ${Break}
      ${EndIf}
      IntOp $1 $1 + 1
      ${If} $1 = 15
        nsExec::Exec 'taskkill /F /IM Ripen.exe'
        Pop $0
      ${EndIf}
    ${LoopUntil} $1 > 30
  ${EndIf}
!macroend

Function .onInit
  ${IfNot} ${RunningX64}
  ${OrIfNot} ${AtLeastWin10}
    MessageBox MB_OK|MB_ICONSTOP "Ripen needs 64-bit Windows 10 or Windows 11." /SD IDOK
    Abort
  ${EndIf}
FunctionEnd

Section
  !insertmacro MAKE_ROOM
  ; Nothing of an older version may stay behind. Only what Ripen brought is removed, never a folder as a whole.
  RMDir /r "$INSTDIR\resources"
  RMDir /r "$INSTDIR\locales"
  SetOutPath "$INSTDIR"
  File /r "${FROM}/*"
  WriteUninstaller "$INSTDIR\Uninstall Ripen.exe"
  CreateShortcut "$SMPROGRAMS\Ripen.lnk" "$INSTDIR\Ripen.exe"
  ${IfNot} ${FileExists} "$INSTDIR\installed"
    CreateShortcut "$DESKTOP\Ripen.lnk" "$INSTDIR\Ripen.exe" ; the first time only, so one that was deleted stays away
  ${EndIf}
  FileOpen $0 "$INSTDIR\installed" w
  FileWrite $0 "${VERSION}"
  FileClose $0
  WriteRegStr HKCU "${ENTRY}" DisplayName "Ripen"
  WriteRegStr HKCU "${ENTRY}" DisplayVersion "${VERSION}"
  WriteRegStr HKCU "${ENTRY}" DisplayIcon "$INSTDIR\Ripen.exe"
  WriteRegStr HKCU "${ENTRY}" Publisher "Ripen"
  WriteRegStr HKCU "${ENTRY}" InstallLocation "$INSTDIR"
  WriteRegStr HKCU "${ENTRY}" UninstallString '"$INSTDIR\Uninstall Ripen.exe"'
  WriteRegStr HKCU "${ENTRY}" QuietUninstallString '"$INSTDIR\Uninstall Ripen.exe" /S'
  WriteRegDWORD HKCU "${ENTRY}" NoModify 1
  WriteRegDWORD HKCU "${ENTRY}" NoRepair 1
  ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
  IntFmt $0 "0x%08X" $0
  WriteRegDWORD HKCU "${ENTRY}" EstimatedSize "$0"
SectionEnd

Section Uninstall
  !insertmacro MAKE_ROOM
  Delete "$SMPROGRAMS\Ripen.lnk"
  Delete "$DESKTOP\Ripen.lnk"
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "${ID}"
  DeleteRegKey HKCU "${ENTRY}"
  DeleteRegKey HKCU "Software\Classes\CLSID\{6E1B2C0A-5D0B-4B55-9C6B-5F3C7E0A71D4}" ; from Electron, for notifications (see main.js)
  RMDir /r "$INSTDIR\resources"
  RMDir /r "$INSTDIR\locales"
  Delete "$INSTDIR\*.dll"
  Delete "$INSTDIR\*.pak"
  Delete "$INSTDIR\*.bin"
  Delete "$INSTDIR\*.dat"
  Delete "$INSTDIR\*.json"
  Delete "$INSTDIR\LICENSE*"
  Delete "$INSTDIR\version"
  Delete "$INSTDIR\installed"
  Delete "$INSTDIR\Ripen.exe"
  Delete "$INSTDIR\Uninstall Ripen.exe"
  RMDir "$INSTDIR"
SectionEnd
