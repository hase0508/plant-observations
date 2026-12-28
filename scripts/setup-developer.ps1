$ErrorActionPreference = 'Stop'
$work = Join-Path $PSScriptRoot '..\..\..\work'
$file = Join-Path $work 'developer-account.dpapi'
if (Test-Path $file) { throw 'Developer account already configured.' }
$cli = Join-Path $work 'supabase-cli\supabase.exe'
$url = $env:SUPABASE_URL
if (!$url) { $url = (Get-Content (Join-Path $PSScriptRoot 'config.local.json') -Raw | ConvertFrom-Json).supabaseUrl }
if ($url -notmatch '^https://([a-z0-9-]+)\.supabase\.co$') { throw 'Invalid project URL.' }
$project = $Matches[1]
$keys = & $cli projects api-keys --remote=$project --reveal -o json | ConvertFrom-Json
$admin = ($keys | Where-Object { $_.name -eq 'service_role' }).api_key
if (!$admin -or !$admin.StartsWith('eyJ')) { throw 'Cannot access the project admin API.' }
$identity = @{
    email = 'developer-' + [guid]::NewGuid().ToString('N') + '@example.invalid'
    password = [guid]::NewGuid().ToString('N') + 'aA9!' + [guid]::NewGuid().ToString('N')
}
$body = @{ email = $identity.email; password = $identity.password; email_confirm = $true }
try {
    $user = Invoke-RestMethod -Method Post -Uri "https://$project.supabase.co/auth/v1/admin/users" -Headers @{apikey=$admin; Authorization="Bearer $admin"} -ContentType 'application/json' -Body ($body | ConvertTo-Json)
} catch {
    throw "Account creation failed. HTTP status $([int]$_.Exception.Response.StatusCode)"
}
if (!$user.id) { throw 'No account ID returned.' }
$identity.id = $user.id
$identity | ConvertTo-Json -Compress | ConvertTo-SecureString -AsPlainText -Force | ConvertFrom-SecureString | Set-Content $file -Encoding ASCII
Write-Output "Developer account created. ID $($user.id)"
