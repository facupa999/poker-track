[CmdletBinding(SupportsShouldProcess)]
param(
  [Parameter(Mandatory = $true)]
  [string]$BillingAccount,

  [Parameter(Mandatory = $true)]
  [ValidateRange(1, 1000000)]
  [decimal]$MonthlyAmount,

  [string]$ProjectId = 'poker-track-ebb4e',

  [ValidatePattern('^[A-Z]{3}$')]
  [string]$Currency = 'USD'
)

$gcloud = Get-Command gcloud -ErrorAction SilentlyContinue
if (-not $gcloud) {
  throw 'Google Cloud CLI no está instalado o no está disponible en PATH.'
}

$projectNumber = & gcloud projects describe $ProjectId --format='value(projectNumber)'
if ($LASTEXITCODE -ne 0 -or -not $projectNumber) {
  throw "No se pudo obtener el número del proyecto $ProjectId."
}

$monthlyAmountText = $MonthlyAmount.ToString([System.Globalization.CultureInfo]::InvariantCulture)
$budgetAmount = "${monthlyAmountText}${Currency}"
$arguments = @(
  'billing', 'budgets', 'create',
  "--billing-account=$BillingAccount",
  "--display-name=Poker Track - $ProjectId",
  "--budget-amount=$budgetAmount",
  "--filter-projects=projects/$projectNumber",
  '--calendar-period=month',
  '--threshold-rule=percent=0.50',
  '--threshold-rule=percent=0.80',
  '--threshold-rule=percent=1.00',
  '--threshold-rule=percent=1.00,basis=forecasted-spend'
)

if ($PSCmdlet.ShouldProcess(
  "billing account $BillingAccount",
  "crear presupuesto mensual de $budgetAmount para $ProjectId"
)) {
  & gcloud @arguments
  if ($LASTEXITCODE -ne 0) {
    throw 'Google Cloud no pudo crear el presupuesto.'
  }
}
