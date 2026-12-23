# Fetch construction material prices from the TPSO OpenAPI into data/*.js
# Works on Windows PowerShell 5.1 and PowerShell 7 (GitHub Actions). Keep this file ASCII only.
param(
  [int]$FromYear = 2565,      # Buddhist year
  [int]$RecentMonths = 0      # 0 = every month since FromYear
)
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$api = 'https://index-api.tpso.go.th/OpenApi/CmiPrice/Month'
$provinces = 38, 43, 47, 48   # Bueng Kan (site province), Nong Khai, Sakon Nakhon, Nakhon Phanom
$dataDir = Join-Path (Split-Path $PSScriptRoot -Parent) 'data'
New-Item -ItemType Directory -Force $dataDir | Out-Null
$utf8 = New-Object Text.UTF8Encoding($false)

function Get-Prices([int]$year, [int]$month, [int]$type) {
  $body = @{ year = $year; month = $month; type = $type } | ConvertTo-Json -Compress
  for ($try = 1; $try -le 3; $try++) {
    try {
      $r = Invoke-WebRequest -UseBasicParsing -Method Post -Uri $api -ContentType 'application/json' -Body $body -TimeoutSec 60
      $text = [Text.Encoding]::UTF8.GetString($r.RawContentStream.ToArray())
      $parsed = $text | ConvertFrom-Json
      return @($parsed | ForEach-Object { $_ })
    } catch {
      if ($try -eq 3) { throw }
      Start-Sleep -Seconds (3 * $try)
    }
  }
}

$now = [DateTime]::UtcNow.AddHours(7)
$months = @()
for ($d = New-Object DateTime(($FromYear - 543), 1, 1); $d -le $now; $d = $d.AddMonths(1)) { $months += $d }
if ($RecentMonths -gt 0) { $months = @($months | Select-Object -Last $RecentMonths) }

foreach ($d in $months) {
  $year = $d.Year + 543
  $month = $d.Month
  $key = '{0}-{1:00}' -f $year, $month
  $items = @{}
  $published = @{}
  for ($i = 0; $i -lt $provinces.Count; $i++) {
    $p = $provinces[$i]
    foreach ($row in (Get-Prices $year $month $p)) {
      if ($null -eq $row.priceCur -or [double]$row.priceCur -le 0) { continue }
      $code = [string]$row.commodityCode
      if (-not $items.ContainsKey($code)) {
        $items[$code] = @{ n = [string]$row.commodityNameTH; u = [string]$row.unitName; p = @($null, $null, $null, $null) }
      }
      $price = [double]$row.priceCur
      $old = $items[$code].p[$i]
      if ($null -eq $old -or $price -lt $old) { $items[$code].p[$i] = $price }
      $stamp = $row.createdAt
      if ($stamp -is [DateTime]) { $stamp = $stamp.ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ', [Globalization.CultureInfo]::InvariantCulture) }
      $published["$p"] = [string]$stamp
    }
    Start-Sleep -Milliseconds 150
  }
  # A month that is not published yet returns nothing: keep whatever file already exists.
  if ($items.Count -eq 0) { Write-Host "$key no data"; continue }
  $file = Join-Path $dataDir "$key.js"
  if ($published.Count -lt $provinces.Count) { Write-Host "$key only $($published.Count) province(s) published" }
  $rows = New-Object Collections.ArrayList
  foreach ($code in ($items.Keys | Sort-Object)) {
    $it = $items[$code]
    [void]$rows.Add(@($code, $it.n, $it.u, $it.p[0], $it.p[1], $it.p[2], $it.p[3]))
  }
  $json = @{ published = $published; rows = $rows.ToArray() } | ConvertTo-Json -Depth 5 -Compress
  [IO.File]::WriteAllText($file, "window.PRICE_DATA=window.PRICE_DATA||{};PRICE_DATA['$key']=$json;", $utf8)
  Write-Host "$key $($rows.Count) items"
}

$keys = @(Get-ChildItem $dataDir -Filter '????-??.js' | ForEach-Object { $_.BaseName } | Sort-Object)
if ($keys.Count -eq 0) { throw 'No price data was saved.' }
$index = @{ fetchedAt = [DateTime]::UtcNow.ToString('yyyy-MM-ddTHH:mm:ssZ', [Globalization.CultureInfo]::InvariantCulture); months = $keys } | ConvertTo-Json -Compress
[IO.File]::WriteAllText((Join-Path $dataDir 'index.js'), "window.PRICE_INDEX=$index;", $utf8)
Write-Host "Done: $($keys.Count) months"
