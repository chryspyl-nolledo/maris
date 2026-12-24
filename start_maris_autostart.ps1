$ErrorActionPreference = "SilentlyContinue"
$dockerExe = "$env:LOCALAPPDATA\Programs\DockerDesktop\Docker Desktop.exe"
if (-not (Get-Process "Docker Desktop" -ErrorAction SilentlyContinue) -and (Test-Path $dockerExe)) {
  Start-Process $dockerExe
}
for ($i = 0; $i -lt 45; $i++) {
  docker info *> $null
  if ($LASTEXITCODE -eq 0) { break }
  Start-Sleep -Seconds 2
}
Set-Location "C:\Users\pyl\docker-apps\maris-assistant"
docker compose up -d
Set-Location "C:\Users\pyl\docker-apps\odoo-n8n"
docker compose up -d
