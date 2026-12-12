param(
  [ValidateSet('load', 'limit', 'ai')]
  [string]$Mode = 'load',
  [string]$BaseUrl = 'https://taskmanly-api-staging.duckdns.org'
)

$email = Read-Host "Email for $BaseUrl"
$password = Read-Host 'Password' -AsSecureString
$credential = [pscredential]::new($email, $password)

$env:BASE_URL = $BaseUrl
$env:PROFILE = $Mode
$env:K6_EMAIL = $credential.UserName
$env:K6_PASSWORD = $credential.GetNetworkCredential().Password

$script = if ($Mode -eq 'ai') { 'ai-write.js' } else { 'api-read.js' }

try {
  docker run --rm -e BASE_URL -e PROFILE -e K6_EMAIL -e K6_PASSWORD -v "${PSScriptRoot}:/perf" -w /perf grafana/k6:2.4.0 run $script
  $exitCode = $LASTEXITCODE
} finally {
  Remove-Item Env:BASE_URL, Env:PROFILE, Env:K6_EMAIL, Env:K6_PASSWORD
}

exit $exitCode
