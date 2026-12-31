<#
  Kaamdaar — one-click client setup.

  Sets everything for a new client in one run:
    - writes .env.local (brand site URL, MongoDB, admin logins, Firebase, secrets)
    - generates strong random secrets for admin sessions, super admin and cron
    - keeps any existing .env.local values you do not change (backup saved first)
    - optionally installs npm packages (npm ci)

  Run by double-click: setup-client.cmd
  Or from PowerShell:
    .\scripts\client-setup\setup-client.ps1 -ClientName "Sharma Home Services" -Domain "sharma.example.com" -MongoUri "mongodb+srv://..." -AdminEmail "admin@sharma.example.com" -AdminPassword "StrongPass#123"
#>
[CmdletBinding()]
param(
  [string]$ClientName = "",
  [string]$Domain = "",
  [string]$MongoUri = "",
  [string]$AdminEmail = "",
  [string]$AdminPassword = "",
  [string]$SuperAdminEmail = "",
  [string]$SuperAdminPassword = "",
  [string]$FirebaseApiKey = "",
  [string]$FirebaseAuthDomain = "",
  [string]$FirebaseProjectId = "",
  [string]$FirebaseStorageBucket = "",
  [string]$FirebaseSenderId = "",
  [string]$FirebaseAppId = "",
  [string]$OpenAiKey = "",
  [string]$OutFile = "",
  [switch]$NonInteractive,
  [switch]$InstallPackages
)

$ErrorActionPreference = "Stop"

# Resolve project root (two levels above this script).
$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$projectRoot = (Resolve-Path (Join-Path $scriptDir "..\..")).Path
$examplePath = Join-Path $projectRoot ".env.example"
$defaultOut = Join-Path $projectRoot ".env.local"
$outPath = if ($OutFile) { $OutFile } else { $defaultOut }

function Ask([string]$label, [string]$current, [string]$fallback = "") {
  if ($NonInteractive) { if ($current) { return $current } else { return $fallback } }
  $shown = if ($current) { $current } else { $fallback }
  $hint = if ($shown) { " [$shown]" } else { "" }
  $answer = Read-Host "$label$hint"
  if ([string]::IsNullOrWhiteSpace($answer)) { return $shown }
  return $answer.Trim()
}

function New-Secret([int]$bytes = 32) {
  $buffer = New-Object byte[] $bytes
  [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($buffer)
  return ([System.BitConverter]::ToString($buffer) -replace '-', '').ToLower()
}

function Read-EnvFile([string]$path) {
  $map = @{}
  if (Test-Path $path) {
    foreach ($line in Get-Content -Path $path -Encoding UTF8) {
      if ($line -match '^\s*#' -or $line -notmatch '=') { continue }
      $i = $line.IndexOf('=')
      $key = $line.Substring(0, $i).Trim()
      $value = $line.Substring($i + 1).Trim().Trim('"')
      if ($key) { $map[$key] = $value }
    }
  }
  return $map
}

function Write-EnvFile([string]$path, [hashtable]$map) {
  $lines = @()
  $seen = @{}
  if (Test-Path $examplePath) {
    foreach ($line in Get-Content -Path $examplePath -Encoding UTF8) {
      if ($line -match '^\s*#') { $lines += $line; continue }
      if ($line -notmatch '=') { $lines += $line; continue }
      $i = $line.IndexOf('=')
      $key = $line.Substring(0, $i).Trim()
      $val = if ($map.ContainsKey($key)) { $map[$key] } else { "" }
      $lines += "$key=$val"
      $seen[$key] = $true
    }
  }
  foreach ($key in $map.Keys) {
    if (-not $seen.ContainsKey($key)) { $lines += "$key=$($map[$key])" }
  }
  $dir = Split-Path -Parent $path
  if ($dir -and -not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir | Out-Null }
  Set-Content -Path $path -Value $lines -Encoding UTF8
}

if (-not (Test-Path $examplePath)) {
  Write-Host "ERROR: .env.example not found in $projectRoot" -ForegroundColor Red
  exit 1
}

Write-Host ""
Write-Host "==============================================" -ForegroundColor Cyan
Write-Host "  Kaamdaar Client Setup" -ForegroundColor Cyan
Write-Host "==============================================" -ForegroundColor Cyan
Write-Host "Project folder: $projectRoot"
Write-Host ""

$existing = Read-EnvFile $outPath
$env = @{}
foreach ($k in $existing.Keys) { $env[$k] = $existing[$k] }

function First([string]$param, [string]$saved, [string]$fallback = "") {
  if ($param) { return $param }
  if ($saved) { return $saved }
  return $fallback
}

$env["NEXT_PUBLIC_SITE_URL"] = Ask "Brand website domain (https://...)" (First $Domain $existing["NEXT_PUBLIC_SITE_URL"]) "https://kaamdaar.netlify.app"
$env["MONGODB_URI"] = Ask "MongoDB Atlas connection string" (First $MongoUri $existing["MONGODB_URI"])
$env["MONGODB_DB"] = Ask "MongoDB database name" (First "" $existing["MONGODB_DB"]) "kaamdaar"
$env["ADMIN_EMAIL"] = Ask "Admin login email" (First $AdminEmail $existing["ADMIN_EMAIL"])
$env["ADMIN_PASSWORD"] = Ask "Admin login password (min 8 chars)" (First $AdminPassword $existing["ADMIN_PASSWORD"])
$env["SUPER_ADMIN_EMAIL"] = Ask "Super Admin login email" (First $SuperAdminEmail $existing["SUPER_ADMIN_EMAIL"])
$env["SUPER_ADMIN_PASSWORD"] = Ask "Super Admin password (min 8 chars)" (First $SuperAdminPassword $existing["SUPER_ADMIN_PASSWORD"])

if (-not $NonInteractive) {
  Write-Host ""
  Write-Host "Firebase Phone Auth (leave blank to skip):" -ForegroundColor Yellow
}
$env["NEXT_PUBLIC_FIREBASE_API_KEY"] = Ask "  Firebase API key" (First $FirebaseApiKey $existing["NEXT_PUBLIC_FIREBASE_API_KEY"])
$env["NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN"] = Ask "  Firebase Auth domain" (First $FirebaseAuthDomain $existing["NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN"])
$env["NEXT_PUBLIC_FIREBASE_PROJECT_ID"] = Ask "  Firebase Project ID" (First $FirebaseProjectId $existing["NEXT_PUBLIC_FIREBASE_PROJECT_ID"])
$env["NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET"] = Ask "  Firebase Storage bucket" (First $FirebaseStorageBucket $existing["NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET"])
$env["NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID"] = Ask "  Firebase Sender ID" (First $FirebaseSenderId $existing["NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID"])
$env["NEXT_PUBLIC_FIREBASE_APP_ID"] = Ask "  Firebase App ID" (First $FirebaseAppId $existing["NEXT_PUBLIC_FIREBASE_APP_ID"])
$env["OPENAI_API_KEY"] = Ask "OpenAI API key for AI bot (optional)" (First $OpenAiKey $existing["OPENAI_API_KEY"])

# Strong secrets are generated fresh when they are empty.
foreach ($secretKey in @("ADMIN_SESSION_SECRET", "SUPER_ADMIN_SESSION_SECRET", "DEVICE_SESSION_SECRET", "CRON_SECRET")) {
  if ([string]::IsNullOrWhiteSpace($env[$secretKey])) { $env[$secretKey] = New-Secret 32 }
}
if ([string]::IsNullOrWhiteSpace($env["SUPER_ADMIN_EMAIL"])) { $env["SUPER_ADMIN_EMAIL"] = "superadmin@kaamdaar.com" }
if ([string]::IsNullOrWhiteSpace($env["MONGODB_DB"])) { $env["MONGODB_DB"] = "kaamdaar" }

# Keep local dev OTP switched off for a client handover.
if (-not $existing.ContainsKey("NEXT_PUBLIC_DEV_PHONE_AUTH")) {
  $env["NEXT_PUBLIC_DEV_PHONE_AUTH"] = "false"
  $env["DEV_PHONE_AUTH_ENABLED"] = "false"
  $env["NEXT_PUBLIC_FIREBASE_PHONE_AUTH_TESTING"] = "false"
}

# Backup the old file before writing.
if ((Test-Path $outPath) -and -not $OutFile) {
  $backup = "$outPath.backup-$(Get-Date -Format 'yyyyMMdd-HHmmss')"
  Copy-Item $outPath $backup
  Write-Host "Old settings saved to: $backup" -ForegroundColor DarkGray
}

Write-EnvFile $outPath $env

$report = @()
$report += "Kaamdaar client setup completed: $(Get-Date -Format 'yyyy-MM-dd HH:mm')"
$report += "Client: $ClientName"
$report += "Website: $($env['NEXT_PUBLIC_SITE_URL'])"
$report += "Database: $($env['MONGODB_DB'])"
$report += "Admin email: $($env['ADMIN_EMAIL'])"
$report += "Super Admin email: $($env['SUPER_ADMIN_EMAIL'])"
$report += "Config file: $outPath"
if ($ClientName -and -not $OutFile) {
  $reportPath = Join-Path $projectRoot "docs\clients\$((($ClientName -replace '[^A-Za-z0-9]+','-').Trim('-')).ToLower())-setup.txt"
  $reportDir = Split-Path -Parent $reportPath
  if (-not (Test-Path $reportDir)) { New-Item -ItemType Directory -Path $reportDir | Out-Null }
  Set-Content -Path $reportPath -Value $report -Encoding UTF8
}

Write-Host ""
Write-Host "Done. Settings written to:" -ForegroundColor Green
Write-Host "  $outPath"
Write-Host ""
Write-Host "Next steps:" -ForegroundColor Cyan
Write-Host "  1. npm ci"
Write-Host "  2. npm run dev        (local test: http://localhost:54137)"
Write-Host "  3. npm run build      (production check)"
Write-Host "  4. Set the same values in the hosting panel (Netlify: Site settings > Environment variables)"
Write-Host "  5. Admin panel: /admin   Super Admin: /super-admin"
Write-Host ""

if ($InstallPackages -and -not $OutFile) {
  Write-Host "Installing npm packages..." -ForegroundColor Cyan
  Push-Location $projectRoot
  try { & npm ci } finally { Pop-Location }
}
