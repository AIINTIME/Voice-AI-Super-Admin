param(
    [Parameter(Mandatory=$true)][string]$WorkbookPath,
    [Parameter(Mandatory=$true)][string]$ImagePath
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [IO.Compression.ZipFile]::OpenRead($WorkbookPath)
function Read-Part([string]$Name) {
    $reader = [IO.StreamReader]::new($zip.GetEntry($Name).Open())
    try { [xml]$reader.ReadToEnd() } finally { $reader.Dispose() }
}
try {
    $sheet = Read-Part 'xl/worksheets/sheet1.xml'
    $styles = Read-Part 'xl/styles.xml'
    $strings = Read-Part 'xl/sharedStrings.xml'
    $ns = [Xml.XmlNamespaceManager]::new($sheet.NameTable)
    $ns.AddNamespace('s','http://schemas.openxmlformats.org/spreadsheetml/2006/main')
    $styleNs = [Xml.XmlNamespaceManager]::new($styles.NameTable)
    $styleNs.AddNamespace('s','http://schemas.openxmlformats.org/spreadsheetml/2006/main')
    $stringNs = [Xml.XmlNamespaceManager]::new($strings.NameTable)
    $stringNs.AddNamespace('s','http://schemas.openxmlformats.org/spreadsheetml/2006/main')
    $shared = @($strings.SelectNodes('//s:si', $stringNs) | ForEach-Object { $_.InnerText })
    $rows = @($sheet.SelectNodes('//s:sheetData/s:row', $ns))
    $colCount = 0
    foreach ($cell in $sheet.SelectNodes('//s:sheetData/s:row/s:c', $ns)) {
        $col = 0
        foreach ($letter in ($cell.r -replace '\d','').ToCharArray()) { $col = $col * 26 + [int]$letter - 64 }
        $colCount = [Math]::Max($colCount,$col)
    }
    $widths = @(1..$colCount | ForEach-Object { [double]$sheet.worksheet.sheetFormatPr.defaultColWidth })
    foreach ($column in $sheet.SelectNodes('//s:cols/s:col', $ns)) {
        for ($i = [int]$column.min; $i -le [int]$column.max; $i++) { $widths[$i-1] = [double]$column.width }
    }
    $scale = 1.6
    $xPositions = [Collections.Generic.List[double]]::new()
    $xPositions.Add(12)
    foreach ($width in $widths) { $xPositions.Add($xPositions[$xPositions.Count-1] + [Math]::Floor($width * 7 + 5) * $scale) }
    $rowHeight = [double]$sheet.worksheet.sheetFormatPr.defaultRowHeight * 96 / 72 * $scale
    $bitmap = [Drawing.Bitmap]::new([int]($xPositions[$colCount]+13),[int]($rows.Count*$rowHeight+25))
    $graphics = [Drawing.Graphics]::FromImage($bitmap)
    $graphics.Clear([Drawing.Color]::White)
    $graphics.TextRenderingHint = [Drawing.Text.TextRenderingHint]::AntiAliasGridFit
    $pen = [Drawing.Pen]::new([Drawing.Color]::FromArgb(220,220,220))
    $brush = [Drawing.Brushes]::Black
    $clipped = [Collections.Generic.List[string]]::new()
    foreach ($x in $xPositions) { $graphics.DrawLine($pen,[single]$x,12,[single]$x,[single](12+$rows.Count*$rowHeight)) }
    for ($r=0; $r -le $rows.Count; $r++) { $graphics.DrawLine($pen,12,[single](12+$r*$rowHeight),[single]$xPositions[$colCount],[single](12+$r*$rowHeight)) }
    foreach ($row in $rows) {
        foreach ($cell in $row.SelectNodes('s:c',$ns)) {
            $col = 0
            foreach ($letter in ($cell.r -replace '\d','').ToCharArray()) { $col = $col * 26 + [int]$letter - 64 }
            $xf = $styles.SelectNodes('//s:cellXfs/s:xf',$styleNs)[[int]$cell.s]
            $fontXml = $styles.SelectNodes('//s:fonts/s:font',$styleNs)[[int]$xf.fontId]
            $fontSize = if ($null -ne $fontXml.sz) { [double]$fontXml.sz.val } else { 11 }
            $fontStyle = if ($null -ne $fontXml.b) { [Drawing.FontStyle]::Bold } else { [Drawing.FontStyle]::Regular }
            $font = [Drawing.Font]::new('Arial',[single]($fontSize*$scale),$fontStyle,[Drawing.GraphicsUnit]::Point)
            $text = if ($cell.t -eq 's') { $shared[[int]$cell.v] } elseif ($cell.t -eq 'inlineStr') { $cell.is.InnerText } else { [string]$cell.v }
            if ([int]$xf.numFmtId -eq 164 -and $text) { $text = ([datetime]'1899-12-30').AddDays([double]$text).ToString('dd MMM',[Globalization.CultureInfo]::InvariantCulture) }
            if ([int]$xf.numFmtId -eq 165 -and $text) { $text += ' days' }
            $rectangle = [Drawing.RectangleF]::new([single]($xPositions[$col-1]+5),[single](12+([int]$row.r-1)*$rowHeight),[single]($xPositions[$col]-$xPositions[$col-1]-10),[single]$rowHeight)
            $format = [Drawing.StringFormat]::new()
            $format.LineAlignment = [Drawing.StringAlignment]::Center
            $format.FormatFlags = [Drawing.StringFormatFlags]::NoWrap
            if ($xf.alignment.horizontal -eq 'center') { $format.Alignment = [Drawing.StringAlignment]::Center }
            elseif ($cell.t -ne 's' -and $cell.t -ne 'inlineStr') { $format.Alignment = [Drawing.StringAlignment]::Far }
            else { $format.Alignment = [Drawing.StringAlignment]::Near }
            if ($text -and $graphics.MeasureString($text,$font).Width -gt $rectangle.Width) { $clipped.Add($cell.r) }
            $state = $graphics.Save()
            $graphics.SetClip($rectangle)
            $graphics.DrawString($text,$font,$brush,$rectangle,$format)
            $graphics.Restore($state)
            $format.Dispose()
            $font.Dispose()
        }
    }
    $bitmap.Save($ImagePath,[Drawing.Imaging.ImageFormat]::Png)
    $pen.Dispose()
    $graphics.Dispose()
    $bitmap.Dispose()
    [pscustomobject]@{Image=$ImagePath;PotentiallyClippedCells=@($clipped)} | ConvertTo-Json -Compress
} finally { $zip.Dispose() }
