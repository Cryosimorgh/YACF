# Optional CLI setup. Preferred: RimeForge: Remote: Connect to Relay in VS Code.
param(
    [Parameter(Mandatory=$true)][string]$Address,
    [Parameter(Mandatory=$true)][string]$CertificatePath
)
$ErrorActionPreference = "Stop"
$address = $Address.Trim()
if ($address -notmatch "^https://") { $address = "https://" + $address }
$uri = [Uri]$address
if ($uri.Scheme -ne "https" -or !$uri.Host -or $uri.UserInfo -or $uri.Query -or $uri.Fragment -or $uri.AbsolutePath -ne "/") { throw "Enter relay IP or hostname with optional port." }
if ($uri.IsDefaultPort -and $Address -notmatch ":443/?$") { $builder = [UriBuilder]::new($uri); $builder.Port = 8789; $uri = $builder.Uri }
$fingerprint = (Read-Host "Common relay certificate SHA-256").Trim().ToLowerInvariant()
if ($fingerprint -notmatch "^[a-f0-9]{64}$") { throw "Invalid fingerprint" }
$certificate = Get-Content -LiteralPath $CertificatePath -Raw
if ($certificate -notmatch "-----BEGIN CERTIFICATE-----\s+([A-Za-z0-9+/=\s]+?)-----END CERTIFICATE-----") { throw "Use the relay public certificate PEM, not its private key." }
$der = [Convert]::FromBase64String(($Matches[1] -replace "\s",""))
$sha = [System.Security.Cryptography.SHA256]::Create()
function Hex([byte[]]$bytes) { return ([BitConverter]::ToString($bytes) -replace "-","").ToLowerInvariant() }
if ((Hex ($sha.ComputeHash($der))) -ne $fingerprint) { throw "Relay certificate fingerprint mismatch" }
$dir = Join-Path $env:USERPROFILE ".rimeforge\remote"
New-Item -ItemType Directory -Force $dir | Out-Null
$file = Join-Path $dir ("relay-secret-"+$fingerprint)
if (!(Test-Path $file)) {
    $bytes = New-Object byte[] 32
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
    $seed = Hex $bytes
    try {
        $stream = [IO.File]::Open($file,[IO.FileMode]::CreateNew)
        try { $encoded=[Text.Encoding]::UTF8.GetBytes($seed);$stream.Write($encoded,0,$encoded.Length) } finally { $stream.Dispose() }
    } catch [IO.IOException] { if (!(Test-Path $file)) { throw } }
}
$seed = (Get-Content -LiteralPath $file -Raw).Trim()
if ($seed -notmatch "^[a-f0-9]{64}$") { throw "Invalid local pairing secret" }
$mobile = Hex ($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes("rimeforge-mobile-v1:"+$seed)))
$sha.Dispose()
$config = @{address=$uri.AbsoluteUri; token=$seed; fingerprint=$fingerprint; certificate=$certificate; pairingVersion=1} | ConvertTo-Json -Compress
[IO.File]::WriteAllText((Join-Path $dir "relay.json"),$config,[Text.UTF8Encoding]::new($false))
Set-Clipboard -Value ("RF1|"+$uri.AbsoluteUri+"|"+$fingerprint+"|"+$mobile)
Write-Host "PC pairing code copied to clipboard. Paste it into Android. No server account required."
Write-Host "Keep the code and local relay credential files private."
