$ErrorActionPreference = "Stop"
& node (Join-Path $PSScriptRoot "manage.mjs") @args
exit $LASTEXITCODE
