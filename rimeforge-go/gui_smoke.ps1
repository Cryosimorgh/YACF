$ErrorActionPreference = "Stop"
$body = '{"prompt": "Use the list_dir tool to list the current directory, then say OK."}'
$body | Out-File -FilePath "gchat.json" -Encoding ascii
Write-Host "=== POST /api/chat (NDJSON stream) ==="
curl.exe -s -X POST http://127.0.0.1:7890/api/chat -H "Content-Type: application/json" --data "@gchat.json"
Write-Host "`n=== POST /api/reset ==="
curl.exe -s -X POST http://127.0.0.1:7890/api/reset
Remove-Item "gchat.json" -ErrorAction SilentlyContinue
