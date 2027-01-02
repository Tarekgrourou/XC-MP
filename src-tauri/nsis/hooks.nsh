; Open with (1.1 Stage G, CR-15): XC-MP becomes one of the "Open with" choices for these types, per user (HKCU).
; Defaults are never taken: only OpenWithProgids and the Applications entry are written; the extension's own default
; value is left alone, so Windows changes the default only when the user picks XC-MP. CUE and Opus are not registered.
!macro XCMP_TYPE EXT PROGID
  WriteRegStr HKCU "Software\Classes\.${EXT}\OpenWithProgids" "${PROGID}" ""
  WriteRegStr HKCU "Software\Classes\Applications\${MAINBINARYNAME}.exe\SupportedTypes" ".${EXT}" ""
!macroend

!macro XCMP_UNTYPE EXT PROGID
  DeleteRegValue HKCU "Software\Classes\.${EXT}\OpenWithProgids" "${PROGID}"
!macroend

!macro XCMP_PROGID PROGID NAME
  WriteRegStr HKCU "Software\Classes\${PROGID}" "" "${NAME}"
  WriteRegStr HKCU "Software\Classes\${PROGID}\DefaultIcon" "" "$INSTDIR\${MAINBINARYNAME}.exe,0"
  WriteRegStr HKCU "Software\Classes\${PROGID}\shell\open\command" "" '"$INSTDIR\${MAINBINARYNAME}.exe" "%1"'
!macroend

!macro NSIS_HOOK_POSTINSTALL
  !insertmacro XCMP_PROGID "XCMP.Audio" "Audio file"
  !insertmacro XCMP_PROGID "XCMP.Playlist" "Playlist"
  WriteRegStr HKCU "Software\Classes\Applications\${MAINBINARYNAME}.exe" "FriendlyAppName" "XC-MP"
  WriteRegStr HKCU "Software\Classes\Applications\${MAINBINARYNAME}.exe\shell\open\command" "" '"$INSTDIR\${MAINBINARYNAME}.exe" "%1"'
  !insertmacro XCMP_TYPE "flac" "XCMP.Audio"
  !insertmacro XCMP_TYPE "m4a" "XCMP.Audio"
  !insertmacro XCMP_TYPE "wav" "XCMP.Audio"
  !insertmacro XCMP_TYPE "aif" "XCMP.Audio"
  !insertmacro XCMP_TYPE "aiff" "XCMP.Audio"
  !insertmacro XCMP_TYPE "mp3" "XCMP.Audio"
  !insertmacro XCMP_TYPE "aac" "XCMP.Audio"
  !insertmacro XCMP_TYPE "ogg" "XCMP.Audio"
  !insertmacro XCMP_TYPE "m3u" "XCMP.Playlist"
  !insertmacro XCMP_TYPE "m3u8" "XCMP.Playlist"
  ; SHCNE_ASSOCCHANGED: Explorer re-reads the choices
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  !insertmacro XCMP_UNTYPE "flac" "XCMP.Audio"
  !insertmacro XCMP_UNTYPE "m4a" "XCMP.Audio"
  !insertmacro XCMP_UNTYPE "wav" "XCMP.Audio"
  !insertmacro XCMP_UNTYPE "aif" "XCMP.Audio"
  !insertmacro XCMP_UNTYPE "aiff" "XCMP.Audio"
  !insertmacro XCMP_UNTYPE "mp3" "XCMP.Audio"
  !insertmacro XCMP_UNTYPE "aac" "XCMP.Audio"
  !insertmacro XCMP_UNTYPE "ogg" "XCMP.Audio"
  !insertmacro XCMP_UNTYPE "m3u" "XCMP.Playlist"
  !insertmacro XCMP_UNTYPE "m3u8" "XCMP.Playlist"
  DeleteRegKey HKCU "Software\Classes\XCMP.Audio"
  DeleteRegKey HKCU "Software\Classes\XCMP.Playlist"
  DeleteRegKey HKCU "Software\Classes\Applications\${MAINBINARYNAME}.exe"
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
!macroend
