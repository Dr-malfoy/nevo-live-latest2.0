$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$env:INSIGHTFACE_HOME = Join-Path $ScriptDir ".insightface"
$env:FACE_SERVICE_PORT = if ($env:FACE_SERVICE_PORT) { $env:FACE_SERVICE_PORT } else { "8001" }
$PythonExe = Join-Path $ScriptDir ".venv\Scripts\python.exe"
if (-not (Test-Path $PythonExe)) {
  $PythonExe = "python"
}
& $PythonExe -m uvicorn main:app --host 0.0.0.0 --port $env:FACE_SERVICE_PORT
