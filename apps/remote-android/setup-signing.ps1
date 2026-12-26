# Run on a trusted Windows workstation with Java keytool and authenticated GitHub CLI.
# The key stays outside the checkout. Never commit or share it.
param([string]$Repo = "Cryosimorgh/YACF")
$ErrorActionPreference = "Stop"
Get-Command gh,keytool -ErrorAction Stop | Out-Null
gh auth status
if ($LASTEXITCODE -ne 0) { throw "Run gh auth login first." }
$dir = Join-Path $env:USERPROFILE ".rimeforge\android-signing"
New-Item -ItemType Directory -Force -Path $dir | Out-Null
$key = Join-Path $dir "remote-release.p12"
$secret = Join-Path $dir "password.clixml"
if ((Test-Path $key) -ne (Test-Path $secret)) { throw "Incomplete existing signing setup. Restore your original key/password; do not generate a replacement." }
if (!(Test-Path $key)) {
    Write-Host "Generating a permanent release key. Keep a secure backup of it and its password."
    $bytes = New-Object byte[] 32
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
    $pass = [Convert]::ToBase64String($bytes)
    $secure = ConvertTo-SecureString $pass -AsPlainText -Force
    $secure | Export-Clixml $secret
    $env:RIMEFORGE_SIGNING_PASSWORD = $pass
    try {
        keytool -genkeypair -storetype PKCS12 -keystore $key -alias remote -keyalg RSA -keysize 3072 -validity 10000 -dname "CN=RimeForge Remote" -storepass:env RIMEFORGE_SIGNING_PASSWORD -keypass:env RIMEFORGE_SIGNING_PASSWORD
        if ($LASTEXITCODE -ne 0) { throw "Key generation failed. Inspect signing directory before retrying." }
    } finally { Remove-Item Env:RIMEFORGE_SIGNING_PASSWORD -ErrorAction SilentlyContinue }
} else {
    $secure = Import-Clixml $secret
    $pass = [System.Net.NetworkCredential]::new("",$secure).Password
}
function Set-RepoSecret([string]$name,[string]$value) {
    $value | gh secret set $name --repo $Repo
    if ($LASTEXITCODE -ne 0) { throw "Failed to configure $name. Re-run with the same local key." }
}
Set-RepoSecret "REMOTE_ANDROID_KEYSTORE_BASE64" ([Convert]::ToBase64String([IO.File]::ReadAllBytes($key)))
Set-RepoSecret "REMOTE_ANDROID_STORE_PASSWORD" $pass
Set-RepoSecret "REMOTE_ANDROID_KEY_ALIAS" "remote"
Set-RepoSecret "REMOTE_ANDROID_KEY_PASSWORD" $pass
Write-Host "Signing secrets configured. Key: $key"
Write-Host "Password is DPAPI-protected for this Windows user. Back up the key AND password securely."
Write-Host "Trigger the Android workflow to publish the first permanently signed APK."
gh workflow run rimeforge-remote.yml --repo $Repo --ref main
if ($LASTEXITCODE -ne 0) { throw "Secrets saved, but workflow dispatch failed. Run the workflow manually." }
