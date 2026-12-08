param(
    [Parameter(Mandatory=$true)][string]$Address,
    [Parameter(Mandatory=$true)][string]$CertificatePath
)
$ErrorActionPreference = "Stop"
$address = $Address.Trim()
if ($address -notmatch "^https://") { $address = "https://" + $address }
$uri = [Uri]$address
if ($uri.Scheme -ne "https" -or !$uri.Host -or $uri.UserInfo -or $uri.Query -or $uri.Fragment -or $uri.AbsolutePath -ne "/") { throw "Enter relay IP or hostname with optional port." }
if ($uri.IsDefaultPort -and $Address -notmatch ":443/?$") { $uri = [UriBuilder]::new($uri); $uri.Port = 8789; $uri = $uri.Uri }
$token = Read-Host "Your relay account desktop token" -AsSecureString
$plain = [System.Net.NetworkCredential]::new("",$token).Password
$fingerprint = (Read-Host "Relay certificate SHA-256").Trim().ToLowerInvariant()
if ($plain -notmatch "^[a-f0-9]{64}$" -or $fingerprint -notmatch "^[a-f0-9]{64}$") { throw "Invalid token or fingerprint" }
$certificate = Get-Content -LiteralPath $CertificatePath -Raw
if ($certificate -notmatch "-----BEGIN CERTIFICATE-----") { throw "Use the relay public certificate PEM, not its private key." }
$dir = Join-Path $env:USERPROFILE ".rimeforge\remote"
New-Item -ItemType Directory -Force $dir | Out-Null
$config = @{address=$uri.AbsoluteUri; token=$plain; fingerprint=$fingerprint; certificate=$certificate} | ConvertTo-Json -Compress
$file = Join-Path $dir "relay.json"
[IO.File]::WriteAllText($file,$config,[Text.UTF8Encoding]::new($false))
Write-Host "Relay configured. Open RimeForge in each project. Keep $file private."
