$ErrorActionPreference = "Stop"

$root = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
$portable = Join-Path $root "ops\portable"

$node = Get-Command node -ErrorAction SilentlyContinue
if (-not $node) {
  throw "Node.js 22 or newer is required."
}
$nodeVersion = (& node --version).Trim()
if ($LASTEXITCODE -ne 0 -or $nodeVersion -notmatch '^v(\d+)\.') {
  throw "Unable to determine the installed Node.js version."
}
if ([int]$matches[1] -lt 22) {
  throw "Node.js 22 or newer is required; found $nodeVersion."
}
if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
  throw "Docker Desktop with Compose v2 is required."
}
& docker compose version *> $null
if ($LASTEXITCODE -ne 0) {
  throw "Docker Compose v2 is required."
}
& docker info *> $null
if ($LASTEXITCODE -ne 0) {
  throw "Docker is installed but its engine is not running or accessible. Start Docker Desktop and retry."
}

Set-Location $root
npm.cmd ci
if ($LASTEXITCODE -ne 0) {
  throw "Locked dependency installation failed."
}
node ops/portable/manage.mjs install
if ($LASTEXITCODE -ne 0) {
  throw "Portable application installation failed."
}

$portableEnv = Join-Path $portable ".portable.env"
if (Test-Path $portableEnv) {
  $identity = [Security.Principal.WindowsIdentity]::GetCurrent().Name
  & icacls.exe $portableEnv /inheritance:r /grant:r "${identity}:(F)" *> $null
  if ($LASTEXITCODE -ne 0) {
    throw "Unable to restrict access to the portable credentials file."
  }
}

$startMenu = Join-Path $env:APPDATA "Microsoft\Windows\Start Menu\Programs"
$shortcutPath = Join-Path $startMenu "UNIFIED7.lnk"
$shell = New-Object -ComObject WScript.Shell
$shortcut = $shell.CreateShortcut($shortcutPath)
$shortcut.TargetPath = "powershell.exe"
$shortcut.Arguments = "-NoProfile -ExecutionPolicy Bypass -File `"$root\ops\windows\start.ps1`""
$shortcut.WorkingDirectory = $root
$shortcut.Description = "Start UNIFIED7 locally"
$shortcut.Save()

Write-Output "UNIFIED7 installed. Launch it from the Start menu."
