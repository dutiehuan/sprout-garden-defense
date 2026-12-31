Unicode True
RequestExecutionLevel user
!include "MUI2.nsh"
!include "FileFunc.nsh"
Name "萌芽保卫战"
OutFile "..\dist\萌芽保卫战-安装版-x64.exe"
InstallDir "$LOCALAPPDATA\Programs\SproutGarden"
ShowInstDetails nevershow
ShowUninstDetails nevershow
SetCompressor /SOLID lzma
SetCompressorDictSize 16
Icon "..\assets\icon.ico"
UninstallIcon "..\assets\icon.ico"
VIProductVersion "${APP_VERSION}.0"
VIAddVersionKey "ProductName" "萌芽保卫战"
VIAddVersionKey "FileDescription" "萌芽保卫战 安装程序"
VIAddVersionKey "OriginalFilename" "萌芽保卫战-安装版-x64.exe"
VIAddVersionKey "FileVersion" "${APP_VERSION}"
VIAddVersionKey "ProductVersion" "${APP_VERSION}"
VIAddVersionKey "LegalCopyright" "萌芽保卫战"
!define MUI_ICON "..\assets\icon.ico"
!define MUI_UNICON "..\assets\icon.ico"
!define MUI_WELCOMEPAGE_TITLE "欢迎安装萌芽保卫战"
!define MUI_WELCOMEPAGE_TEXT "离线花园塔防与语数英练习。$\r$\n$\r$\n程序将安装到当前用户目录，并在开始菜单和桌面创建快捷方式。安装前请退出正在运行的游戏。"
!define MUI_FINISHPAGE_RUN "$INSTDIR\萌芽保卫战.exe"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "SimpChinese"
; Extract the same payload for the packaging test without registering a Windows install.
Var ExtractOnly
Function .onInit
 ${GetParameters} $0
 ClearErrors
 ${GetOptions} $0 "/EXTRACT=" $1
 IfErrors normal
 StrCmp $1 "" normal
 StrCpy $INSTDIR $1
 StrCpy $ExtractOnly 1
 SetSilent silent
 normal:
FunctionEnd
Section "游戏"
 SetOutPath "$INSTDIR"
 File /r /x "*.log" "..\dist\萌芽保卫战\*.*"
 StrCmp $ExtractOnly 1 done
 WriteUninstaller "$INSTDIR\卸载.exe"
 CreateShortCut "$DESKTOP\萌芽保卫战.lnk" "$INSTDIR\萌芽保卫战.exe"
 CreateShortCut "$SMPROGRAMS\萌芽保卫战.lnk" "$INSTDIR\萌芽保卫战.exe"
 WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\SproutGarden" "DisplayName" "萌芽保卫战"
 WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\SproutGarden" "UninstallString" '"$INSTDIR\卸载.exe"'
 WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\SproutGarden" "DisplayVersion" "${APP_VERSION}"
 WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\SproutGarden" "DisplayIcon" "$INSTDIR\萌芽保卫战.exe"
 done:
SectionEnd
Section "Uninstall"
 Delete "$DESKTOP\萌芽保卫战.lnk"
 Delete "$SMPROGRAMS\萌芽保卫战.lnk"
 DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\SproutGarden"
 !include "..\.build\uninstall-files.nsh"
 Delete "$INSTDIR\卸载.exe"
 RMDir "$INSTDIR"
SectionEnd
