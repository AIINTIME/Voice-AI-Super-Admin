# Starts the backend with the project venv. No activation needed.
# Usage: .\start.ps1            (port 8008)
#        .\start.ps1 -Port 8010
param(
    [int]$Port = 8008
)

$ErrorActionPreference = "Stop"
$backend = $PSScriptRoot
$python = Join-Path $backend ".venv\Scripts\python.exe"

if (-not (Test-Path $python)) {
    Write-Error "Venv not found at $python. Create it with: python -m venv .venv ; .\.venv\Scripts\python.exe -m pip install -r requirements.txt"
    exit 1
}

Set-Location $backend
& $python -m uvicorn app.main:app --reload --port $Port
