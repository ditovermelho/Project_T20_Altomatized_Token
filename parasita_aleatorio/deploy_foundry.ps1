<#
.SYNOPSIS
  Copia a pasta parasita_aleatorio/ para o módulo t20-extras no Foundry VTT (excluindo build_catalog/ e tests/).
#>
param(
  [string]$Destino = (Join-Path $env:LOCALAPPDATA "FoundryVTT\Data\modules\t20-extras\parasita_aleatorio")
)

$Origem = Split-Path -Parent $MyInvocation.MyCommand.Path
$Pastas = @("scripts", "templates", "styles", "data", "assets", "lang")

New-Item -ItemType Directory -Force -Path $Destino | Out-Null

foreach ($p in $Pastas) {
  $src = Join-Path $Origem $p
  $dst = Join-Path $Destino $p
  if (Test-Path $src) {
    New-Item -ItemType Directory -Force -Path $dst | Out-Null
    Copy-Item -Path (Join-Path $src "*") -Destination $dst -Recurse -Force
    Write-Host "[OK] Copiado $p -> $dst"
  }
}

Write-Host "`nDeploy concluído em: $Destino"
Write-Host "Recarregue o mundo no Foundry VTT v14 (F5)."
