[CmdletBinding()]
param(
  [switch]$IncludeDatabase
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$repoRoot = Split-Path -Parent $PSScriptRoot
$envPath = Join-Path $repoRoot ".env"

function Read-DotEnvValue {
  param(
    [Parameter(Mandatory)]
    [string]$Name
  )

  if (-not (Test-Path -LiteralPath $envPath)) {
    throw "Missing $envPath. Copy .env.example to .env and add the Supabase CLI credentials."
  }

  $prefix = "$Name="
  $value = $null
  foreach ($line in Get-Content -LiteralPath $envPath) {
    $trimmed = $line.Trim()
    if ($trimmed.StartsWith($prefix, [StringComparison]::Ordinal)) {
      $value = $trimmed.Substring($prefix.Length).Trim()
    }
  }

  if ($null -eq $value -or $value.Length -eq 0) {
    throw "Missing $Name in $envPath."
  }

  if (
    $value.Length -ge 2 -and
    (($value.StartsWith('"') -and $value.EndsWith('"')) -or
      ($value.StartsWith("'") -and $value.EndsWith("'")))
  ) {
    $value = $value.Substring(1, $value.Length - 2)
  }

  if ($value.StartsWith("<") -or $value.Contains("your-")) {
    throw "$Name still contains a placeholder value in $envPath."
  }

  return $value
}

function Invoke-SupabaseCli {
  param(
    [Parameter(Mandatory)]
    [string[]]$CommandArguments,

    [switch]$WithDatabasePassword
  )

  $dockerArguments = @(
    "compose",
    "run",
    "--rm",
    "-e",
    "SUPABASE_ACCESS_TOKEN"
  )

  if ($WithDatabasePassword) {
    $dockerArguments += @("-e", "SUPABASE_DB_PASSWORD")
  }

  $dockerArguments += @("web", "pnpm", "supabase")
  $dockerArguments += $CommandArguments

  & docker @dockerArguments
  if ($LASTEXITCODE -ne 0) {
    throw "Supabase CLI exited with code $LASTEXITCODE."
  }
}

$accessToken = Read-DotEnvValue -Name "SUPABASE_ACCESS_TOKEN"
$projectRef = Read-DotEnvValue -Name "SUPABASE_PROJECT_REF"
$originalAccessToken = [Environment]::GetEnvironmentVariable("SUPABASE_ACCESS_TOKEN", "Process")
$originalDatabasePassword = [Environment]::GetEnvironmentVariable(
  "SUPABASE_DB_PASSWORD",
  "Process"
)
[Environment]::SetEnvironmentVariable("SUPABASE_ACCESS_TOKEN", $accessToken, "Process")

Push-Location $repoRoot
try {
  if ($IncludeDatabase) {
    $databasePassword = Read-DotEnvValue -Name "SUPABASE_DB_PASSWORD"
    [Environment]::SetEnvironmentVariable("SUPABASE_DB_PASSWORD", $databasePassword, "Process")

    Write-Host "Linking Supabase project $projectRef..."
    Invoke-SupabaseCli -WithDatabasePassword -CommandArguments @(
      "link",
      "--project-ref",
      $projectRef
    )

    Write-Host "Applying pending database migrations..."
    Invoke-SupabaseCli -WithDatabasePassword -CommandArguments @("db", "push", "--linked")
  }

  Write-Host "Deploying all Supabase Edge Functions to project $projectRef..."
  Invoke-SupabaseCli -CommandArguments @(
    "functions",
    "deploy",
    "--project-ref",
    $projectRef
  )

  Write-Host "Supabase update complete."
}
finally {
  [Environment]::SetEnvironmentVariable(
    "SUPABASE_ACCESS_TOKEN",
    $originalAccessToken,
    "Process"
  )
  [Environment]::SetEnvironmentVariable(
    "SUPABASE_DB_PASSWORD",
    $originalDatabasePassword,
    "Process"
  )
  Pop-Location
}
