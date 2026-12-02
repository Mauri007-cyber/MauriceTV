' Lanza MauriceTV sin ventana de consola: doble clic y aparece en la tele.
' La posicion del monitor se lee de tv.txt (por defecto 0, el monitor principal).
Set fso = CreateObject("Scripting.FileSystemObject")
Set sh = CreateObject("WScript.Shell")
sh.CurrentDirectory = fso.GetParentFolderName(WScript.ScriptFullName)

tvx = "0"
If fso.FileExists(sh.CurrentDirectory & "\tv.txt") Then
  tvx = Trim(fso.OpenTextFile(sh.CurrentDirectory & "\tv.txt", 1).ReadAll())
End If
If tvx = "" Then tvx = "0"

sh.Run "node server.mjs --tv-x " & tvx, 0, False
