# Opens the built DOCX in Microsoft Word (hidden), updates the table of contents and page fields, saves the DOCX and
# exports the PDF next to it. Needs Microsoft Word on Windows.
# Usage: powershell -NoProfile -ExecutionPolicy Bypass -File export-pdf.ps1 [path\to\book.docx]
param([string]$Docx)
$ErrorActionPreference = 'Stop'
$bookDir = Split-Path -Parent $PSScriptRoot
if (-not $Docx) {
  $Docx = Get-ChildItem -Path $bookDir -Filter 'Xenoblight_Game_Design_Book_v*.docx' |
    Sort-Object { [version]($_.BaseName -replace '^.*_v', '') } | Select-Object -Last 1 -ExpandProperty FullName
}
$Docx = (Resolve-Path $Docx).Path
$Pdf = [System.IO.Path]::ChangeExtension($Docx, '.pdf')

$word = New-Object -ComObject Word.Application
$word.Visible = $false
$word.DisplayAlerts = 0
try {
  $doc = $word.Documents.Open($Docx, $false, $false, $false)
  $doc.Repaginate()
  foreach ($toc in $doc.TablesOfContents) { $toc.Update() }
  $doc.Fields.Update() | Out-Null
  foreach ($toc in $doc.TablesOfContents) { $toc.Update() }
  $doc.Save()
  # 17 = wdExportFormatPDF; optimize for print; bookmarks from headings (1 = wdExportCreateHeadingBookmarks)
  $doc.ExportAsFixedFormat($Pdf, 17, $false, 0, 0, 1, 1, 0, $true, $true, 1, $true, $true, $false)
  $pages = $doc.ComputeStatistics(2)
  $doc.Close($false)
  Write-Output "saved $Docx"
  Write-Output "exported $Pdf ($pages pages)"
} finally {
  $word.Quit()
  [System.Runtime.InteropServices.Marshal]::ReleaseComObject($word) | Out-Null
}
