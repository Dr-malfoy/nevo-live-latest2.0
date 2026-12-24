$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$env:PORT = if ($env:PORT) { $env:PORT } elseif ($env:FACE_SERVICE_PORT) { $env:FACE_SERVICE_PORT } else { "8001" }
$PythonExe = Join-Path $ScriptDir ".venv\Scripts\python.exe"
if (-not (Test-Path $PythonExe)) {
  $PythonExe = "python"
}
& $PythonExe download_models.py
& $PythonExe -m uvicorn main:app --host 0.0.0.0 --port $env:PORT
