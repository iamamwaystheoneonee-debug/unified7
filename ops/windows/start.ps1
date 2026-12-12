$ErrorActionPreference = "Stop"
$root = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
Set-Location $root
node ops/portable/manage.mjs up
if ($LASTEXITCODE -ne 0) {
  throw "UNIFIED7 could not start; review the Docker Compose output above."
}
Start-Process "http://127.0.0.1:3000"
