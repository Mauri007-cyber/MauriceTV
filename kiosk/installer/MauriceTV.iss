; Instalador de MauriceTV. Lo compila el workflow de release:
;   iscc /DAppVersion=1.0.0 /DStageDir=...\stage /DOutputDir=...\out MauriceTV.iss
;
; El stage lleva todo lo que hace falta para no depender de nada instalado:
;   node.exe, server.mjs, dist\ (el panel compilado), MauriceTV.vbs y tv.txt

#ifndef AppVersion
  #define AppVersion "0.0.0"
#endif

#ifndef StageDir
  #define StageDir "..\..\stage"
#endif

#ifndef OutputDir
  #define OutputDir "..\..\out"
#endif

#define AppName "MauriceTV"

[Setup]
; Identificador estable: no cambiar o Windows trataria otra app distinta.
AppId={{7C1E4B36-2A5D-4C8E-9F31-6D0A2B5E7C11}
AppName={#AppName}
AppVersion={#AppVersion}
AppPublisher=MauriceTV
DefaultDirName={autopf}\{#AppName}
DefaultGroupName={#AppName}
DisableProgramGroupPage=yes
OutputDir={#OutputDir}
OutputBaseFilename=MauriceTV-{#AppVersion}-setup
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
; Sin administrador: se instala en el perfil del usuario.
PrivilegesRequired=lowest
ArchitecturesInstallIn64BitMode=x64compatible
ArchitecturesAllowed=x64compatible
UninstallDisplayIcon={app}\node.exe
; El servidor puede estar corriendo: se pide cerrarlo antes de pisar node.exe.
CloseApplications=yes
RestartApplications=no

[Languages]
Name: "spanish"; MessagesFile: "compiler:Languages\Spanish.isl"

[Tasks]
Name: "desktopicon"; Description: "Crear un acceso directo en el escritorio"; GroupDescription: "Accesos directos:"; Flags: checkedonce

[Files]
Source: "{#StageDir}\*"; DestDir: "{app}"; Excludes: "tv.txt"; Flags: ignoreversion recursesubdirs createallsubdirs
; tv.txt es configuracion del usuario: no se pisa al actualizar.
Source: "{#StageDir}\tv.txt"; DestDir: "{app}"; Flags: onlyifdoesntexist uninsneveruninstall

[INI]
; Marca de instalacion: el zip portable no la lleva, asi el kiosco sabe si
; puede actualizarse solo o si solo puede avisar con el enlace.
Filename: "{app}\instalado.txt"; Section: "MauriceTV"; Key: "version"; String: "{#AppVersion}"

[Icons]
Name: "{group}\{#AppName}"; Filename: "{sys}\wscript.exe"; Parameters: """{app}\MauriceTV.vbs"""; WorkingDir: "{app}"
Name: "{group}\Desinstalar {#AppName}"; Filename: "{uninstallexe}"
Name: "{autodesktop}\{#AppName}"; Filename: "{sys}\wscript.exe"; Parameters: """{app}\MauriceTV.vbs"""; WorkingDir: "{app}"; Tasks: desktopicon

[Run]
Filename: "{sys}\wscript.exe"; Parameters: """{app}\MauriceTV.vbs"""; WorkingDir: "{app}"; Description: "Abrir {#AppName}"; Flags: postinstall nowait skipifsilent
; Actualizacion en silencio (la lanza el kiosco): el instalador no muestra
; ventanas y, al acabar, vuelve a abrir MauriceTV el solo.
Filename: "{sys}\wscript.exe"; Parameters: """{app}\MauriceTV.vbs"""; WorkingDir: "{app}"; Flags: postinstall nowait; Check: WizardSilent
