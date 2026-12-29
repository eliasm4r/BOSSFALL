; BOSSFALL.exe: a single file, nothing to install. It unpacks the app once per version in %LOCALAPPDATA%\BOSSFALL\app-<version>
; ("app-": 0.3.0 to 0.3.2 delete the other folders named <version> 30 s after they start, even one being unpacked),
; starts it and leaves; the next starts are immediate. Updates replace this file (src/update.js).
Name "${PRODUCT_NAME}"
Icon "${MUI_ICON}"
SilentInstall silent
RequestExecutionLevel user
CRCCheck off ; the update checks the SHA-256, and a check of the whole file would slow every start

Section
  StrCpy $INSTDIR "$LOCALAPPDATA\BOSSFALL\app-${VERSION}"
  ; "starting" is deleted by the app once its window is up: still there, the last start failed (a file missing or damaged), so it is
  ; unpacked again. The rename fails when the app is running: then it is only started.
  IfFileExists "$INSTDIR\starting" 0 +3
  Rename "$INSTDIR" "$INSTDIR.bad"
  RMDir /r "$INSTDIR.bad"
  IfFileExists "$INSTDIR\${PRODUCT_FILENAME}.exe" start
  System::Call 'kernel32::CreateMutex(p 0, i 0, t "BOSSFALL-unpack-${VERSION}") p.r4 ?e'
  Pop $4
  StrCmp $4 183 0 +2 ; double-clicked again while unpacking: the first one starts the app
  Quit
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
  IfFileExists "$INSTDIR\${PRODUCT_FILENAME}.exe" start
  SetErrorLevel 1
  MessageBox MB_OK|MB_ICONEXCLAMATION "BOSSFALL: $INSTDIR"
  Quit
  start:
  System::Call 'kernel32::SetEnvironmentVariable(t "BOSSFALL_EXE", t "$EXEPATH")'
  ${StdUtils.GetAllParameters} $R0 0
  SetOutPath "$INSTDIR"
  FileOpen $5 "$INSTDIR\starting" w
  FileClose $5
  Exec '"$INSTDIR\${PRODUCT_FILENAME}.exe" $R0'
SectionEnd
