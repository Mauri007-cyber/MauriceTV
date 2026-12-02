' Lanza MauriceTV sin ventana de consola: doble clic y aparece en la tele.
' La posicion del monitor se lee de tv.txt (por defecto 0, el monitor principal).
Set fso = CreateObject("Scripting.FileSystemObject")
Set sh = CreateObject("WScript.Shell")
sh.CurrentDirectory = fso.GetParentFolderName(WScript.ScriptFullName)

q = Chr(34)
tvx = "0"
If fso.FileExists(sh.CurrentDirectory & "\tv.txt") Then
  tvx = Trim(fso.OpenTextFile(sh.CurrentDirectory & "\tv.txt", 1).ReadAll())
End If
If tvx = "" Then tvx = "0"

' En el instalador, node.exe viaja al lado del agente: se usa ese y no el del sistema.
launcher = "node"
If fso.FileExists(sh.CurrentDirectory & "\node.exe") Then
  launcher = q & sh.CurrentDirectory & "\node.exe" & q
End If

sh.Run launcher & " server.mjs --tv-x " & tvx, 0, False
