$ErrorActionPreference = "Stop"
$root = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
Set-Location $root
node ops/portable/manage.mjs up
if ($LASTEXITCODE -ne 0) {
  throw "UNIFIED7 could not start; review the Docker Compose output above."
}
$port = $env:PORTABLE_PORT
if (-not $port) {
  $portableEnv = Join-Path $PSScriptRoot "..\portable\.portable.env"
  if (Test-Path -LiteralPath $portableEnv) {
    $portLine = Get-Content -LiteralPath $portableEnv |
      Where-Object { $_ -match '^PORTABLE_PORT=' } |
      Select-Object -First 1
    if ($portLine -match '^PORTABLE_PORT=(\d+)$') {
      $port = $matches[1]
    }
  }
}
if (-not $port) {
  $port = '10000'
}
$portNumber = 0
if ($port -notmatch '^\d+$' -or -not [int]::TryParse($port, [ref]$portNumber) -or $portNumber -lt 1 -or $portNumber -gt 65535) {
  throw "PORTABLE_PORT must be a valid TCP port."
}
Start-Process "http://127.0.0.1:$port"
