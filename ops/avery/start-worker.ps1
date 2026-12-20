$ErrorActionPreference = "Stop"
if (-not $env:AVERY_WORKER_DATABASE_URL) { throw "Configure the dedicated Avery worker database in your local environment first." }
$node = Get-Command node -ErrorAction Stop
& $node.Source (Join-Path $PSScriptRoot "supervise-worker.mjs")
exit $LASTEXITCODE
