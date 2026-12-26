param(
    [string]$TaskName = 'ChainsmokerNeko-MangaFireWatch',
    [string]$At = '08:30'
)

$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent $PSScriptRoot
$script = Join-Path $repoRoot 'scripts\mangafire-watch-local.mjs'
if (-not (Test-Path -LiteralPath $script)) {
    throw "Missing script: $script"
}
$node = (Get-Command node -ErrorAction Stop).Source
$gh = Get-Command gh -ErrorAction SilentlyContinue
if (-not $gh) {
    Write-Warning 'gh was not found in PATH. The check will run, but opening the GitHub alert will fail.'
}

$action = New-ScheduledTaskAction -Execute $node -Argument ('"' + $script + '"') -WorkingDirectory $repoRoot
$trigger = New-ScheduledTaskTrigger -Daily -At $At
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -MultipleInstances IgnoreNew
Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Settings $settings -Description 'Daily MangaFire API key check; opens a GitHub issue when the API answers key_retired.' -Force | Out-Null
$info = Get-ScheduledTaskInfo -TaskName $TaskName -ErrorAction SilentlyContinue
Write-Output "Task '$TaskName' registered: every day at $At (local time), runs $node $script"
if ($info) {
    Write-Output ("Next run: " + $info.NextRunTime)
}
