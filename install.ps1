# ============================================================
# Moshi - Instalador automatico para Windows (PowerShell)
# Uso:  irm https://raw.githubusercontent.com/eagstu/moshi/main/install.ps1 | iex
# ============================================================
$ErrorActionPreference = "Stop"

$Repo = "eagstu/moshi"
$Branch = "main"
$Version = "v0.09-beta"
$MoshiHome = Join-Path $env:USERPROFILE ".moshi"

function Write-Step($msg) { Write-Host "$msg... " -NoNewline -ForegroundColor DarkGray }
function Write-Ok($msg) { Write-Host $msg -ForegroundColor Green }
function Write-Fail($msg) {
    Write-Host $msg -ForegroundColor Red
    Write-Host ""
    Write-Host "A instalacao foi encerrada." -ForegroundColor Red
    exit 1
}

Write-Host ""
Write-Host "MOSHI " -NoNewline -ForegroundColor White
Write-Host "$Version" -ForegroundColor DarkGray
Write-Host ""

# ---------- 1. Node.JS ----------
Write-Step "Checking Node.JS"
try {
    $nodeVer = (& node --version) 2>$null
} catch {
    $nodeVer = $null
}
if (-not $nodeVer) {
    Write-Fail "nao encontrado. Instale o Node.JS 18+ em https://nodejs.org e rode o instalador de novo."
}
$major = [int](($nodeVer -replace '^v','') -split '\.')[0]
if ($major -lt 18) {
    Write-Fail "$nodeVer - o Moshi precisa de Node.JS 18 ou superior."
}
Write-Ok $nodeVer

# ---------- 2. npm ----------
Write-Step "Checking npm"
try { $npmVer = (& npm --version) 2>$null } catch { $npmVer = $null }
if (-not $npmVer) { Write-Fail "npm nao encontrado. Reinstale o Node.JS completo." }
Write-Ok $npmVer

# ---------- 3. download ----------
Write-Step "Downloading Moshi"
$zip = Join-Path $env:TEMP "moshi-$Branch.zip"
$url = "https://github.com/$Repo/archive/refs/heads/$Branch.zip"
try {
    Invoke-WebRequest -Uri $url -OutFile $zip -UseBasicParsing
} catch {
    Write-Fail "falha ao baixar $url"
}
if (Test-Path $MoshiHome) { Remove-Item -Recurse -Force $MoshiHome }
New-Item -ItemType Directory -Path $MoshiHome | Out-Null
$extract = Join-Path $env:TEMP "moshi-extract-$(Get-Random)"
Expand-Archive -Path $zip -DestinationPath $extract -Force
$src = Get-ChildItem $extract -Directory | Select-Object -First 1
New-Item -ItemType Directory -Force -Path (Join-Path $MoshiHome "app") | Out-Null
Copy-Item -Recurse -Force (Join-Path $src.FullName "*") (Join-Path $MoshiHome "app")
Remove-Item -Recurse -Force $extract
Remove-Item -Force $zip
Write-Ok "ok"

# ---------- 4. dependencias ----------
Write-Step "Installing dependencies"
Push-Location (Join-Path $MoshiHome "app")
try {
    & npm install --omit=dev --no-audit --no-fund --loglevel=error
    if ($LASTEXITCODE -ne 0) { Write-Fail "npm install falhou" }
} finally {
    Pop-Location
}
Write-Ok "ok"

# ---------- 5. comando moshi ----------
Write-Step "Creating 'moshi' command"
$binDir = Join-Path $MoshiHome "bin"
New-Item -ItemType Directory -Force -Path $binDir | Out-Null
$shim = Join-Path $binDir "moshi.cmd"
$appBin = Join-Path $MoshiHome "app\bin\moshi.js"
Set-Content -Path $shim -Value "@echo off`r`nnode `"$appBin`" %*" -Encoding ASCII
Write-Ok $shim

# ---------- 6. PATH ----------
Write-Step "Adding to PATH"
$userPath = [Environment]::GetEnvironmentVariable("Path", "User")
if ($userPath -notlike "*$binDir*") {
    [Environment]::SetEnvironmentVariable("Path", "$userPath;$binDir", "User")
    $env:Path += ";$binDir"
}
Write-Ok "ok"

# ---------- 7. verificacao ----------
Write-Step "Verifying installation"
$help = (& node $appBin --help) 2>$null
if (-not $help) { Write-Fail "o comando moshi nao respondeu" }
Write-Ok "ok"

Write-Host ""
Write-Host "MOSHI " -NoNewline -ForegroundColor White
Write-Host "$Version " -NoNewline -ForegroundColor DarkGray
Write-Host "instalado com sucesso!" -ForegroundColor Green
Write-Host "Abra um novo terminal e rode:" -ForegroundColor DarkGray
Write-Host "  moshi --help" -ForegroundColor White
Write-Host ""
