; BOSSFALL.exe: a single file, nothing to install. It unpacks the app once per version in %LOCALAPPDATA%\BOSSFALL\<version>,
; starts it and leaves; the next starts are immediate. Updates replace this file (src/update.js).
Name "${PRODUCT_NAME}"
SilentInstall silent
RequestExecutionLevel user
CRCCheck off ; the update checks the SHA-256, and a check of the whole file would slow every start

Section
  StrCpy $INSTDIR "$LOCALAPPDATA\BOSSFALL\${VERSION}"
  IfFileExists "$INSTDIR\${PRODUCT_FILENAME}.exe" start
  System::Call 'kernel32::GetUserDefaultUILanguage() i.r0'
  IntOp $0 $0 & 0x3FF
  StrCpy $1 "Preparing BOSSFALL..."
  StrCmp $0 12 0 +2
  StrCpy $1 "Préparation de BOSSFALL..."
  Banner::show /NOUNLOAD "$1"
  InitPluginsDir
  SetCompress off
  File "/oname=$PLUGINSDIR\app.7z" "${APP_64}"
  SetCompress auto
  System::Call 'kernel32::GetCurrentProcessId() i.r2'
  SetOutPath "$INSTDIR.tmp$2" ; renamed once complete: a half unpacked app is never started
  Nsis7z::Extract "$PLUGINSDIR\app.7z"
  SetOutPath "$TEMP"
  StrCpy $3 0
  move: ; the antivirus may hold the new files for a moment; another start may also have finished first
    ClearErrors
    Rename "$INSTDIR.tmp$2" "$INSTDIR"
    IfErrors 0 moved
    IfFileExists "$INSTDIR\${PRODUCT_FILENAME}.exe" moved
    Sleep 500
    IntOp $3 $3 + 1
    IntCmp $3 20 moved move moved
  moved:
  RMDir /r "$INSTDIR.tmp$2"
  Delete "$PLUGINSDIR\app.7z"
  Banner::destroy
  IfFileExists "$INSTDIR\${PRODUCT_FILENAME}.exe" start
  SetErrorLevel 1
  MessageBox MB_OK|MB_ICONEXCLAMATION "BOSSFALL: $INSTDIR"
  Quit
  start:
  System::Call 'kernel32::SetEnvironmentVariable(t "BOSSFALL_EXE", t "$EXEPATH")'
  ${StdUtils.GetAllParameters} $R0 0
  SetOutPath "$INSTDIR"
  Exec '"$INSTDIR\${PRODUCT_FILENAME}.exe" $R0'
SectionEnd
