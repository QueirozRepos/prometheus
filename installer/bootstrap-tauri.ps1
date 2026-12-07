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

function Find-ExistingInstaller {
    if (Test-Path $DistInstallerDir) {
        $nsis = Get-ChildItem -Path $DistInstallerDir -Filter "*-setup.exe" -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 1
        if ($nsis) { return $nsis.FullName }
        $msi = Get-ChildItem -Path $DistInstallerDir -Filter "*.msi" -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 1
        if ($msi) { return $msi.FullName }
    }
    if (Test-Path $NsisBundleDir) {
        $nsis = Get-ChildItem -Path $NsisBundleDir -Filter "*-setup.exe" -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 1
        if ($nsis) { return $nsis.FullName }
    }
    if (Test-Path $MsiBundleDir) {
        $msi = Get-ChildItem -Path $MsiBundleDir -Filter "*.msi" -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 1
        if ($msi) { return $msi.FullName }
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

    # Copiar instaladores gerados para dist-installer/
    Write-Step "Organizando instaladores portateis em dist-installer\..."
    New-Item -ItemType Directory -Path $DistInstallerDir -Force | Out-Null

    if (Test-Path $NsisBundleDir) {
        Get-ChildItem -Path $NsisBundleDir -Filter "*.exe" | ForEach-Object {
            Copy-Item $_.FullName -Destination $DistInstallerDir -Force
            Write-Ok "Copiado: $($_.Name)"
        }
    }
    if (Test-Path $MsiBundleDir) {
        Get-ChildItem -Path $MsiBundleDir -Filter "*.msi" | ForEach-Object {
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
