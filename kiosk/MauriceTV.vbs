' Lanza MauriceTV sin ventana de consola: doble clic y aparece en la tele.
' El agente busca solo la pantalla de la tele; tv.txt solo hace falta para
' forzar una posicion (por ejemplo si hay tres monitores).
Set fso = CreateObject("Scripting.FileSystemObject")
Set sh = CreateObject("WScript.Shell")
sh.CurrentDirectory = fso.GetParentFolderName(WScript.ScriptFullName)

q = Chr(34)
tvx = "0"
If fso.FileExists(sh.CurrentDirectory & "\tv.txt") Then
  tvx = Trim(fso.OpenTextFile(sh.CurrentDirectory & "\tv.txt", 1).ReadAll())
End If
If tvx = "" Then tvx = "0"
If tvx = "0" Then tvx = ""

' Solo se pasa la posicion si tv.txt tiene algo: si va vacio, el agente elige
' el monitor secundario (la tele) el solo.
params = " server.mjs"
If tvx <> "" Then params = params & " --tv-x " & tvx

' En el instalador, node.exe viaja al lado del agente: se usa ese y no el del sistema.
launcher = "node"
If fso.FileExists(sh.CurrentDirectory & "\node.exe") Then
  launcher = q & sh.CurrentDirectory & "\node.exe" & q
End If

sh.Run launcher & params, 0, False
