<#
.SYNOPSIS
  Mirror this repository into the short-path build copy (default C:\TLB) for Android builds.

.DESCRIPTION
  THIS REPOSITORY IS THE SOURCE OF TRUTH. The short-path copy exists only because the full repository path is too
  long for the Android native build. Make every edit here, commit it here, then run this script. Never edit files
  only in the copy: the next run overwrites it.

  What it does
  - Mirrors the working tree with robocopy /MIR, leaving out node_modules, .git, every "build" folder (android/**/build),
    .gradle, .cxx, Pods, test-reports, IDE and local tool folders, local.properties, keystores and .env files.
    Excluded folders in the copy are never deleted (node_modules, builds and test-reports there are kept).
  - Keeps the two build-only overrides of the test app in the copy:
      android/app/build.gradle                          applicationId "com.tealeaf.fieldscout"  ->  ...fieldscout.c68
      android/app/src/main/res/values/strings.xml       app_name TFS                            ->  TeaLeaf Field Scout TEST
    Those two files are copied from the repository and patched; they are never committed back.
  - Refuses to run when the copy has work that would be lost: files that exist only in the copy, or files in the copy
    that are NEWER than the repository version. Use -Force only after you have copied that work into the repository.

.PARAMETER Dest     The build copy. Default C:\TLB.
.PARAMETER DryRun   Show what would change and change nothing.
.PARAMETER Force    Run even though the guard found work in the copy that would be overwritten or deleted.
#>
[CmdletBinding()]
param(
  [string]$Dest = 'C:\TLB',
  [switch]$DryRun,
  [switch]$Force
)

$ErrorActionPreference = 'Stop'
$Repo = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path

if (-not (Test-Path (Join-Path $Repo '.git'))) { throw "Not a Git repository: $Repo" }
if ($Repo.TrimEnd('\') -ieq $Dest.TrimEnd('\')) { throw 'Destination and repository are the same folder.' }
if (Test-Path (Join-Path $Dest '.git')) { throw "Destination $Dest is a Git repository; refusing to mirror into it." }

$ExcludeDirs  = @('node_modules', '.git', 'build', '.gradle', '.cxx', 'Pods', 'test-reports', '.idea', '.vscode', '.claude', '.bundle', 'DerivedData')
$ExcludeFiles = @('local.properties', '.env', '.env.*', '*.keystore', '*.jks', '*.pem', '*.p12', 'rn-config-check.json',
                  'delete_dialog_204-6452.png')
$GradleRel  = 'android\app\build.gradle'
$StringsRel = 'android\app\src\main\res\values\strings.xml'
$Overrides  = @((Join-Path $Repo $GradleRel), (Join-Path $Repo $StringsRel))

# Full paths in /XF skip exactly these two files (a bare name would also skip android\build.gradle).
$common = @($Repo, $Dest, '/MIR', '/XD') + $ExcludeDirs + @('/XF') + $ExcludeFiles + $Overrides +
          @('/R:1', '/W:1', '/NP', '/NJH', '/NJS', '/FP', '/NDL')

# 1. Guard: a listing-only run shows what a mirror would do to the copy.
$list = & robocopy @common '/L' 2>&1 | Out-String
$stray = @(); $newer = @()
foreach ($line in ($list -split "`r?`n")) {
  if ($line -match '\*EXTRA File\s+(?:\d+(?:\.\d+)?\s*[kmgt]?\s+)?(.+)$') { $stray += $Matches[1].Trim() }
  elseif ($line -match '^\s*Older\s+(?:-?\d+(?:\.\d+)?\s*[kmgt]?\s+)?(.+)$') {
    # The copy is only a problem when its CONTENT differs; a file copied by hand has a newer time but the same bytes.
    $srcFile = $Matches[1].Trim()
    $dstFile = Join-Path $Dest ($srcFile.Substring($Repo.Length).TrimStart('\'))
    if ((Test-Path $dstFile) -and ((Get-FileHash $srcFile -Algorithm SHA256).Hash -ne (Get-FileHash $dstFile -Algorithm SHA256).Hash)) {
      $newer += $dstFile
    }
  }
}
if (($stray.Count -gt 0 -or $newer.Count -gt 0) -and -not $Force) {
  Write-Host 'REFUSING TO SYNC: the copy has work that a mirror would lose.' -ForegroundColor Red
  if ($stray.Count -gt 0) { Write-Host 'Files only in the copy (would be deleted):'; $stray | ForEach-Object { Write-Host "  $_" } }
  if ($newer.Count -gt 0) { Write-Host 'Files in the copy NEWER than the repository (would be overwritten):'; $newer | ForEach-Object { Write-Host "  $_" } }
  Write-Host 'Copy that work into the repository and commit it first, or re-run with -Force.'
  exit 2
}

# 2. Mirror.
if ($DryRun) {
  Write-Host "DRY RUN: nothing was changed. A mirror from $Repo to $Dest would do this:"
  $list -split "`r?`n" | Where-Object { $_.Trim() } | ForEach-Object { Write-Host "  $_" }
} else {
  & robocopy @common | Out-Null
  if ($LASTEXITCODE -ge 8) { throw "robocopy failed with exit code $LASTEXITCODE" }
}

# 3. Build-only overrides, applied to the two files in the copy.
function Set-Override([string]$RepoFile, [string]$DestFile, [string]$Pattern, [string]$Replacement, [string]$Label) {
  $text = [System.IO.File]::ReadAllText($RepoFile)
  if ($text -notmatch $Pattern) { throw "Override '$Label' not found in $RepoFile; the file changed upstream, update this script." }
  $patched = [regex]::Replace($text, $Pattern, $Replacement)
  if ($DryRun) { Write-Host "DRY RUN: would write override '$Label' to $DestFile"; return }
  [System.IO.File]::WriteAllText($DestFile, $patched, (New-Object System.Text.UTF8Encoding($false)))
  Write-Host "override applied: $Label"
}
Set-Override (Join-Path $Repo $GradleRel) (Join-Path $Dest $GradleRel) 'applicationId\s+"com\.tealeaf\.fieldscout"' 'applicationId "com.tealeaf.fieldscout.c68"' 'applicationId .c68'
Set-Override (Join-Path $Repo $StringsRel) (Join-Path $Dest $StringsRel) '(<string name="app_name">)[^<]*(</string>)' '${1}TeaLeaf Field Scout TEST${2}' 'app_name TEST'

if (-not $DryRun) { Write-Host "Synced $Repo -> $Dest" }
