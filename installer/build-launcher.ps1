<#
.SYNOPSIS
  Compila o inicializador nativo Prometheus.exe usando o csc.exe nativo do Windows.
#>
$ErrorActionPreference = "Stop"

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$ProjectDir = Split-Path -Parent $ScriptDir
$SourceCs = Join-Path $ScriptDir "Launcher.cs"
$IconPath = Join-Path $ProjectDir "src-tauri\icons\icon.ico"
$OutExe = Join-Path $ProjectDir "Prometheus.exe"
$Csc = "C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe"

if (-not (Test-Path $Csc)) {
    $Csc = "C:\Windows\Microsoft.NET\Framework\v4.0.30319\csc.exe"
}
if (-not (Test-Path $Csc)) {
    throw "Compilador csc.exe do .NET Framework nao encontrado."
}

$argsList = @(
    "/nologo",
    "/target:winexe",
    "/optimize+",
    "/out:$OutExe",
    "/r:System.dll",
    "/r:System.Core.dll",
    "/r:System.Drawing.dll",
    "/r:System.Windows.Forms.dll"
)
if (Test-Path $IconPath) {
    $argsList += "/win32icon:$IconPath"
}
$argsList += $SourceCs

& $Csc @argsList
if ($LASTEXITCODE -ne 0) {
    throw "Falha ao compilar Launcher.cs (codigo $LASTEXITCODE)."
}

Write-Host "Compilado com sucesso: $OutExe" -ForegroundColor Green
