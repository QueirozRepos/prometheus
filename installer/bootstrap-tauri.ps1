<#
.SYNOPSIS
  Bootstrap portátil do Prometheus (Tauri + Servidor Local + SQLite).
  Verifica e instala automaticamente dependências ausentes (WebView2, Node.js, MSVC Build Tools, Rust),
  compila o instalador nativo do Tauri e abre o instalador ao final.
#>
param(
    [switch]$ForceRebuild,
    [switch]$SkipLaunchInstaller,
    [switch]$NoPause
)

$ErrorActionPreference = "Stop"
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$ProjectDir = Split-Path -Parent $ScriptDir
$DistInstallerDir = Join-Path $ProjectDir "dist-installer"
$NsisBundleDir = Join-Path $ProjectDir "src-tauri\target\release\bundle\nsis"
$MsiBundleDir = Join-Path $ProjectDir "src-tauri\target\release\bundle\msi"
$ReleaseExe = Join-Path $ProjectDir "src-tauri\target\release\prometheus.exe"

function Write-Step([string]$Msg) {
    Write-Host ""
    Write-Host "==> $Msg" -ForegroundColor Cyan
}

function Write-Ok([string]$Msg) {
    Write-Host "    [OK] $Msg" -ForegroundColor Green
}

function Write-Warn([string]$Msg) {
    Write-Host "    [AVISO] $Msg" -ForegroundColor Yellow
}

function Refresh-SessionPath {
    $machinePath = [System.Environment]::GetEnvironmentVariable("Path", "Machine")
    $userPath = [System.Environment]::GetEnvironmentVariable("Path", "User")
    $combined = @($machinePath, $userPath) -join ";"
    $cargoBin = Join-Path $env:USERPROFILE ".cargo\bin"
    $nodeBin = "C:\Program Files\nodejs"
    if ((Test-Path $cargoBin) -and ($combined -notlike "*$cargoBin*")) {
        $combined = "$cargoBin;$combined"
    }
    if ((Test-Path $nodeBin) -and ($combined -notlike "*$nodeBin*")) {
        $combined = "$nodeBin;$combined"
    }
    $env:Path = $combined
}

function Get-ExpectedVersion {
    $tauriConf = Join-Path $ProjectDir "src-tauri\tauri.conf.json"
    if (Test-Path $tauriConf) {
        try {
            $json = Get-Content -Path $tauriConf -Raw | ConvertFrom-Json
            if ($json.version) { return [string]$json.version }
        } catch {}
    }
    $pkgJson = Join-Path $ProjectDir "package.json"
    if (Test-Path $pkgJson) {
        try {
            $json = Get-Content -Path $pkgJson -Raw | ConvertFrom-Json
            if ($json.version) { return [string]$json.version }
        } catch {}
    }
    return $null
}

function Get-LatestSourceWriteUtc {
    $latest = [DateTime]::MinValue
    $watchFiles = @(
        (Join-Path $ProjectDir "package.json"),
        (Join-Path $ProjectDir "index.html"),
        (Join-Path $ProjectDir "src-tauri\tauri.conf.json"),
        (Join-Path $ProjectDir "src-tauri\Cargo.toml")
    )
    foreach ($f in $watchFiles) {
        if (Test-Path $f) {
            $t = (Get-Item $f).LastWriteTimeUtc
            if ($t -gt $latest) { $latest = $t }
        }
    }
    $watchDirs = @(
        (Join-Path $ProjectDir "src"),
        (Join-Path $ProjectDir "src-tauri\src")
    )
    foreach ($d in $watchDirs) {
        if (Test-Path $d) {
            $item = Get-ChildItem -Path $d -Recurse -File -ErrorAction SilentlyContinue | Sort-Object LastWriteTimeUtc -Descending | Select-Object -First 1
            if ($item -and $item.LastWriteTimeUtc -gt $latest) { $latest = $item.LastWriteTimeUtc }
        }
    }
    return $latest
}

function Find-ExistingInstaller {
    $expectedVer = Get-ExpectedVersion
    $latestSrcUtc = Get-LatestSourceWriteUtc
    $setupPattern = if ($expectedVer) { "*_${expectedVer}_*-setup.exe" } else { "*-setup.exe" }
    $msiPattern = if ($expectedVer) { "*_${expectedVer}_*.msi" } else { "*.msi" }

    $searchDirs = @($DistInstallerDir, $NsisBundleDir, $MsiBundleDir)
    foreach ($dir in $searchDirs) {
        if (-not (Test-Path $dir)) { continue }
        $nsis = Get-ChildItem -Path $dir -Filter $setupPattern -ErrorAction SilentlyContinue | Sort-Object LastWriteTimeUtc -Descending | Select-Object -First 1
        if ($nsis -and $nsis.LastWriteTimeUtc -ge $latestSrcUtc) { return $nsis.FullName }
        $msi = Get-ChildItem -Path $dir -Filter $msiPattern -ErrorAction SilentlyContinue | Sort-Object LastWriteTimeUtc -Descending | Select-Object -First 1
        if ($msi -and $msi.LastWriteTimeUtc -ge $latestSrcUtc) { return $msi.FullName }
    }
    return $null
}

function Test-WebView2 {
    $paths = @(
        "HKLM:\SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}",
        "HKCU:\Software\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}"
    )
    foreach ($p in $paths) {
        if (Test-Path $p) {
            $pv = (Get-ItemProperty -Path $p -ErrorAction SilentlyContinue).pv
            if ($pv -and $pv -ne "0.0.0.0") { return $true }
        }
    }
    return $false
}

function Test-MsvcBuildTools {
    if (Get-Command cl.exe -ErrorAction SilentlyContinue) { return $true }
    $vswhere = "${env:ProgramFiles(x86)}\Microsoft Visual Studio\Installer\vswhere.exe"
    if (Test-Path $vswhere) {
        $installPath = & $vswhere -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath 2>$null
        if ($installPath) { return $true }
    }
    return $false
}

function Test-RustCargo {
    Refresh-SessionPath
    if (Get-Command cargo.exe -ErrorAction SilentlyContinue) { return $true }
    $cargoExe = Join-Path $env:USERPROFILE ".cargo\bin\cargo.exe"
    return (Test-Path $cargoExe)
}

function Has-Winget {
    return $null -ne (Get-Command winget.exe -ErrorAction SilentlyContinue)
}

try {
    Write-Host "============================================================" -ForegroundColor Blue
    Write-Host "  PROMETHEUS - Preparador & Instalador Tauri" -ForegroundColor White
    Write-Host "============================================================" -ForegroundColor Blue
    Write-Host "Diretorio do projeto: $ProjectDir"

    Refresh-SessionPath

    if (-not $ForceRebuild) {
        $existing = Find-ExistingInstaller
        if ($existing) {
            Write-Step "Instalador Tauri ja encontrado!"
            Write-Ok $existing
            if (-not $SkipLaunchInstaller) {
                Write-Step "Abrindo instalador do Tauri..."
                Start-Process -FilePath $existing
            }
            exit 0
        }
    }

    # 1. WebView2 Runtime
    Write-Step "1/6 Verificando Microsoft Edge WebView2 Runtime..."
    if (Test-WebView2) {
        Write-Ok "WebView2 ja instalado."
    } else {
        Write-Warn "WebView2 nao encontrado. Instalando automaticamente..."
        if (Has-Winget) {
            winget install -e --id Microsoft.EdgeWebView2Runtime --silent --accept-package-agreements --accept-source-agreements
        } else {
            $wv2Installer = Join-Path $env:TEMP "MicrosoftEdgeWebview2Setup.exe"
            Invoke-WebRequest -Uri "https://go.microsoft.com/fwlink/p/?LinkId=2124703" -OutFile $wv2Installer
            Start-Process -FilePath $wv2Installer -ArgumentList "/silent /install" -Wait
        }
        Write-Ok "WebView2 instalado."
    }

    # 2. Node.js LTS
    Write-Step "2/6 Verificando Node.js..."
    if (Get-Command node.exe -ErrorAction SilentlyContinue) {
        $nodeVer = & node -v
        Write-Ok "Node.js encontrado ($nodeVer)."
    } else {
        Write-Warn "Node.js nao encontrado. Instalando Node.js LTS..."
        if (Has-Winget) {
            winget install -e --id OpenJS.NodeJS.LTS --silent --accept-package-agreements --accept-source-agreements
            Refresh-SessionPath
        } else {
            throw "winget nao disponivel para instalar Node.js automaticamente. Instale Node.js LTS em https://nodejs.org e execute novamente."
        }
        if (-not (Get-Command node.exe -ErrorAction SilentlyContinue)) {
            throw "Node.js instalado mas nao detectado no PATH. Feche e abra novamente o inicializador."
        }
        Write-Ok "Node.js instalado ($(& node -v))."
    }

    # 3. Visual Studio C++ Build Tools (MSVC)
    Write-Step "3/6 Verificando Visual Studio C++ Build Tools (MSVC)..."
    if (Test-MsvcBuildTools) {
        Write-Ok "MSVC Build Tools ja instalado."
    } else {
        Write-Warn "MSVC Build Tools nao encontrado. Baixando e instalando automaticamente (pode levar alguns minutos)..."
        if (Has-Winget) {
            winget install -e --id Microsoft.VisualStudio.2022.BuildTools --accept-package-agreements --accept-source-agreements --override "--passive --wait --norestart --nocache --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended"
        } else {
            $vsInstaller = Join-Path $env:TEMP "vs_BuildTools.exe"
            Invoke-WebRequest -Uri "https://aka.ms/vs/17/release/vs_BuildTools.exe" -OutFile $vsInstaller
            Start-Process -FilePath $vsInstaller -ArgumentList "--passive --wait --norestart --nocache --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended" -Wait -Verb RunAs
        }
        Refresh-SessionPath
        if (-not (Test-MsvcBuildTools)) {
            Write-Warn "Build Tools finalizado; continuando para validacao no build do Cargo."
        } else {
            Write-Ok "MSVC Build Tools instalado."
        }
    }

    # 4. Rust / Cargo (rustup)
    Write-Step "4/6 Verificando Rust (rustup / cargo)..."
    if (Test-RustCargo) {
        Refresh-SessionPath
        Write-Ok "Rust encontrado ($(& cargo -V))."
    } else {
        Write-Warn "Rust nao encontrado. Baixando e instalando rustup automaticamente (sem interacao)..."
        $rustupExe = Join-Path $env:TEMP "rustup-init.exe"
        Invoke-WebRequest -Uri "https://win.rustup.rs/x86_64" -OutFile $rustupExe
        & $rustupExe -y --default-toolchain stable --profile minimal
        if ($LASTEXITCODE -ne 0) {
            throw "Falha ao instalar Rust via rustup-init.exe (codigo $LASTEXITCODE)."
        }
        Refresh-SessionPath
        Write-Ok "Rust instalado ($(& cargo -V))."
    }

    # 5. Dependencias NPM
    Write-Step "5/6 Verificando dependencias NPM em $ProjectDir..."
    Push-Location $ProjectDir
    try {
        if (-not (Test-Path (Join-Path $ProjectDir "node_modules"))) {
            Write-Host "    Executando npm install..."
            & npm.cmd install
            if ($LASTEXITCODE -ne 0) { throw "Falha no npm install." }
        } else {
            Write-Ok "node_modules ja presente."
        }

        # 6. Compilar instalador nativo Tauri
        Write-Step "6/6 Compilando instalador nativo Tauri (primeira compilacao leva alguns minutos)..."
        & npm.cmd run tauri build
        if ($LASTEXITCODE -ne 0) {
            throw "Falha ao compilar Tauri (codigo $LASTEXITCODE)."
        }
    } finally {
        Pop-Location
    }

    # Copiar instaladores gerados para dist-installer/ (limpando versoes antigas antes)
    Write-Step "Organizando instaladores portateis em dist-installer\..."
    New-Item -ItemType Directory -Path $DistInstallerDir -Force | Out-Null
    Get-ChildItem -Path $DistInstallerDir -Include "*-setup.exe","*.msi","Prometheus-Portable.exe" -File -ErrorAction SilentlyContinue | Remove-Item -Force -ErrorAction SilentlyContinue

    $expectedVer = Get-ExpectedVersion
    $nsisFilter = if ($expectedVer) { "*_${expectedVer}_*.exe" } else { "*.exe" }
    $msiFilter = if ($expectedVer) { "*_${expectedVer}_*.msi" } else { "*.msi" }

    if (Test-Path $NsisBundleDir) {
        Get-ChildItem -Path $NsisBundleDir -Filter $nsisFilter | ForEach-Object {
            Copy-Item $_.FullName -Destination $DistInstallerDir -Force
            Write-Ok "Copiado: $($_.Name)"
        }
    }
    if (Test-Path $MsiBundleDir) {
        Get-ChildItem -Path $MsiBundleDir -Filter $msiFilter | ForEach-Object {
            Copy-Item $_.FullName -Destination $DistInstallerDir -Force
            Write-Ok "Copiado: $($_.Name)"
        }
    }
    if (Test-Path $ReleaseExe) {
        Copy-Item $ReleaseExe -Destination (Join-Path $DistInstallerDir "Prometheus-Portable.exe") -Force
        Write-Ok "Copiado executavel autonomo: Prometheus-Portable.exe"
    }

    $finalInstaller = Find-ExistingInstaller
    if (-not $finalInstaller) {
        throw "Build finalizado, mas nenhum instalador .exe/.msi foi encontrado."
    }

    Write-Host ""
    Write-Host "============================================================" -ForegroundColor Green
    Write-Host "  PRONTO! Instalador Tauri gerado em:" -ForegroundColor Green
    Write-Host "  $finalInstaller" -ForegroundColor White
    Write-Host "  (Para distribuir a outras pessoas, envie apenas o arquivo" -ForegroundColor Gray
    Write-Host "   de dist-installer\ - elas NAO precisarao instalar nada!)" -ForegroundColor Gray
    Write-Host "============================================================" -ForegroundColor Green

    if (-not $SkipLaunchInstaller) {
        Write-Step "Abrindo instalador do Tauri..."
        Start-Process -FilePath $finalInstaller
    }
} catch {
    Write-Host ""
    Write-Host "[ERRO] $($_.Exception.Message)" -ForegroundColor Red
    if (-not $NoPause) {
        Write-Host ""
        Read-Host "Pressione ENTER para fechar"
    }
    exit 1
}
