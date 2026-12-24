@echo off
rem Runs run.sh with Git Bash. Plain `bash` in PowerShell is often WSL, which has
rem neither the Node nor the Go of this machine.
setlocal
set "GIT_BASH=%ProgramFiles%\Git\bin\bash.exe"
if not exist "%GIT_BASH%" set "GIT_BASH=%LocalAppData%\Programs\Git\bin\bash.exe"
if not exist "%GIT_BASH%" (
  echo run.cmd: Git Bash was not found. Install Git for Windows: https://git-scm.com 1>&2
  exit /b 1
)
"%GIT_BASH%" "%~dp0run.sh" %*
exit /b %ERRORLEVEL%
