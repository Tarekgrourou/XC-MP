; Open with (1.1 CR-15, 1.5 CR-54 / N25): XC-MP becomes one of the "Open with" choices for these types, per user (HKCU).
; Defaults are never taken: only OpenWithProgids, our own classes and the Applications entry are written; the
; extension's own default value and UserChoice are left alone, so Windows changes the default only when the user picks
; XC-MP. CUE and Opus are not registered.
;
; One class per type since 1.5, each with its own name and icon ($INSTDIR\file-icons, bundle.resources in tauri.conf.json).
; XCMP.Audio and XCMP.Playlist (1.1 to 1.4) stay registered: Windows keeps that name for people who chose XC-MP then.
; For a type where that is the stored choice, the old class must stay on the "Open with" list too: without it Windows no
; longer trusts the choice and asks again (tested, docs/verification/1.5-logo). XC-MP still shows once. For every other
; type it is taken off, so that choosing XC-MP picks the new class and its icon. The choice itself is only read.

!define XCMP_FILEEXTS "Software\Microsoft\Windows\CurrentVersion\Explorer\FileExts"

!macro XCMP_PROGID PROGID NAME ICON
  WriteRegStr HKCU "Software\Classes\${PROGID}" "" "${NAME}"
  WriteRegStr HKCU "Software\Classes\${PROGID}\DefaultIcon" "" "${ICON}"
  WriteRegStr HKCU "Software\Classes\${PROGID}\shell\open\command" "" '"$INSTDIR\${MAINBINARYNAME}.exe" "%1"'
!macroend

!macro XCMP_TYPE EXT PROGID OLD
  WriteRegStr HKCU "Software\Classes\.${EXT}\OpenWithProgids" "${PROGID}" ""
  Push $0
  Push $1
  ReadRegStr $0 HKCU "${XCMP_FILEEXTS}\.${EXT}\UserChoice" "ProgId"
  ReadRegStr $1 HKCU "${XCMP_FILEEXTS}\.${EXT}\UserChoiceLatest\ProgId" "ProgId"
  ${If} $0 == "${OLD}"
  ${OrIf} $1 == "${OLD}"
    WriteRegStr HKCU "Software\Classes\.${EXT}\OpenWithProgids" "${OLD}" ""
  ${Else}
    DeleteRegValue HKCU "Software\Classes\.${EXT}\OpenWithProgids" "${OLD}"
  ${EndIf}
  Pop $1
  Pop $0
  WriteRegStr HKCU "Software\Classes\Applications\${MAINBINARYNAME}.exe\SupportedTypes" ".${EXT}" ""
!macroend

!macro XCMP_UNTYPE EXT PROGID OLD
  DeleteRegValue HKCU "Software\Classes\.${EXT}\OpenWithProgids" "${PROGID}"
  DeleteRegValue HKCU "Software\Classes\.${EXT}\OpenWithProgids" "${OLD}"
  ; only when nobody else has a value there
  DeleteRegKey /ifnosubkeys /ifnovalues HKCU "Software\Classes\.${EXT}\OpenWithProgids"
!macroend

; ACTION: XCMP_TYPE or XCMP_UNTYPE
!macro XCMP_EACH_TYPE ACTION
  !insertmacro ${ACTION} "flac" "XCMP.flac" "XCMP.Audio"
  !insertmacro ${ACTION} "wav" "XCMP.wav" "XCMP.Audio"
  !insertmacro ${ACTION} "aiff" "XCMP.aiff" "XCMP.Audio"
  !insertmacro ${ACTION} "aif" "XCMP.aiff" "XCMP.Audio"
  !insertmacro ${ACTION} "mp3" "XCMP.mp3" "XCMP.Audio"
  !insertmacro ${ACTION} "m4a" "XCMP.m4a" "XCMP.Audio"
  !insertmacro ${ACTION} "aac" "XCMP.aac" "XCMP.Audio"
  !insertmacro ${ACTION} "ogg" "XCMP.ogg" "XCMP.Audio"
  !insertmacro ${ACTION} "m3u" "XCMP.m3u" "XCMP.Playlist"
  !insertmacro ${ACTION} "m3u8" "XCMP.m3u8" "XCMP.Playlist"
!macroend

!macro NSIS_HOOK_POSTINSTALL
  !insertmacro XCMP_PROGID "XCMP.flac" "FLAC audio" "$INSTDIR\file-icons\flac.ico"
  !insertmacro XCMP_PROGID "XCMP.wav" "WAV audio" "$INSTDIR\file-icons\wav.ico"
  !insertmacro XCMP_PROGID "XCMP.aiff" "AIFF audio" "$INSTDIR\file-icons\aiff.ico"
  !insertmacro XCMP_PROGID "XCMP.mp3" "MP3 audio" "$INSTDIR\file-icons\mp3.ico"
  !insertmacro XCMP_PROGID "XCMP.m4a" "M4A audio" "$INSTDIR\file-icons\m4a.ico"
  !insertmacro XCMP_PROGID "XCMP.aac" "AAC audio" "$INSTDIR\file-icons\aac.ico"
  !insertmacro XCMP_PROGID "XCMP.ogg" "OGG audio" "$INSTDIR\file-icons\ogg.ico"
  !insertmacro XCMP_PROGID "XCMP.m3u" "M3U playlist" "$INSTDIR\file-icons\m3u.ico"
  !insertmacro XCMP_PROGID "XCMP.m3u8" "M3U8 playlist" "$INSTDIR\file-icons\m3u8.ico"
  ; 1.1 to 1.4, kept for the choices Windows has stored
  !insertmacro XCMP_PROGID "XCMP.Audio" "Audio file" "$INSTDIR\${MAINBINARYNAME}.exe,0"
  !insertmacro XCMP_PROGID "XCMP.Playlist" "Playlist" "$INSTDIR\${MAINBINARYNAME}.exe,0"
  WriteRegStr HKCU "Software\Classes\Applications\${MAINBINARYNAME}.exe" "FriendlyAppName" "XC-MP"
  WriteRegStr HKCU "Software\Classes\Applications\${MAINBINARYNAME}.exe\shell\open\command" "" '"$INSTDIR\${MAINBINARYNAME}.exe" "%1"'
  !insertmacro XCMP_EACH_TYPE XCMP_TYPE
  ; SHCNE_ASSOCCHANGED: Explorer re-reads the choices
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  !insertmacro XCMP_EACH_TYPE XCMP_UNTYPE
  DeleteRegKey HKCU "Software\Classes\XCMP.flac"
  DeleteRegKey HKCU "Software\Classes\XCMP.wav"
  DeleteRegKey HKCU "Software\Classes\XCMP.aiff"
  DeleteRegKey HKCU "Software\Classes\XCMP.mp3"
  DeleteRegKey HKCU "Software\Classes\XCMP.m4a"
  DeleteRegKey HKCU "Software\Classes\XCMP.aac"
  DeleteRegKey HKCU "Software\Classes\XCMP.ogg"
  DeleteRegKey HKCU "Software\Classes\XCMP.m3u"
  DeleteRegKey HKCU "Software\Classes\XCMP.m3u8"
  DeleteRegKey HKCU "Software\Classes\XCMP.Audio"
  DeleteRegKey HKCU "Software\Classes\XCMP.Playlist"
  DeleteRegKey HKCU "Software\Classes\Applications\${MAINBINARYNAME}.exe"
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
!macroend
