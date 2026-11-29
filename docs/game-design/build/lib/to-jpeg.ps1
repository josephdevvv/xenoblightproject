# Converts one PNG screenshot to JPEG (quality 90) for the book's DOCX/PDF (screenshots only - never pixel-art sprites).
# Usage: powershell -NoProfile -ExecutionPolicy Bypass -File to-jpeg.ps1 <in.png> <out.jpg>
param([string]$In, [string]$Out)
Add-Type -AssemblyName System.Drawing
$img = [System.Drawing.Image]::FromFile($In)
try {
  $codec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' }
  $params = New-Object System.Drawing.Imaging.EncoderParameters 1
  $params.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter ([System.Drawing.Imaging.Encoder]::Quality), 90L
  $img.Save($Out, $codec, $params)
} finally {
  $img.Dispose()
}
