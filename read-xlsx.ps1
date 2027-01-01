param([Parameter(Mandatory=$true)][string]$Path)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.IO.Compression.FileSystem
$archive = [IO.Compression.ZipFile]::OpenRead($Path)
function Read-Part([string]$name) {
    $entry = $archive.GetEntry($name)
    if (!$entry) { return $null }
    $settings = [Xml.XmlReaderSettings]::new()
    $settings.DtdProcessing = [Xml.DtdProcessing]::Prohibit
    $settings.MaxCharactersInDocument = 25000000
    $stream = $entry.Open()
    $reader = [Xml.XmlReader]::Create($stream, $settings)
    try {
        $document = [Xml.XmlDocument]::new()
        $document.XmlResolver = $null
        $document.Load($reader)
        return ,$document
    } finally { $reader.Dispose(); $stream.Dispose() }
}
function Read-Text($node) {
    return (($node.SelectNodes(".//*[local-name()='t']") | ForEach-Object { $_.InnerText }) -join '')
}
try {
    $book = Read-Part 'xl/workbook.xml'
    $rels = Read-Part 'xl/_rels/workbook.xml.rels'
    $shared = Read-Part 'xl/sharedStrings.xml'
    $styles = Read-Part 'xl/styles.xml'
    $strings = [Collections.Generic.List[string]]::new()
    if ($shared) { foreach ($si in $shared.SelectNodes("//*[local-name()='si']")) { $strings.Add((Read-Text $si)) } }
    $percentStyles = @{}
    if ($styles) {
        $percentFormats = @{'9'=$true;'10'=$true}
        foreach ($fmt in $styles.SelectNodes("//*[local-name()='numFmt']")) {
            if ($fmt.formatCode -match '(?<!\\)%') { $percentFormats[$fmt.numFmtId]=$true }
        }
        $index = 0
        foreach ($xf in $styles.SelectNodes("//*[local-name()='cellXfs']/*[local-name()='xf']")) {
            if ($percentFormats.ContainsKey([string]$xf.numFmtId)) { $percentStyles[[string]$index]=$true }
            $index++
        }
    }
    $paths = @{}
    foreach ($rel in $rels.DocumentElement.ChildNodes) { $paths[$rel.Id] = $rel.Target }
    $sheets = [Collections.Generic.List[object]]::new()
    foreach ($sheet in $book.SelectNodes("//*[local-name()='sheet']")) {
        $id = ($sheet.Attributes | Where-Object LocalName -eq 'id').Value
        $part = [Uri]::new([Uri]'https://sheet.local/xl/workbook.xml',[string]$paths[$id]).AbsolutePath.TrimStart('/')
        $xml = Read-Part ([Uri]::UnescapeDataString($part))
        $rows = [Collections.Generic.List[object]]::new()
        foreach ($row in $xml.SelectNodes("//*[local-name()='sheetData']/*[local-name()='row']")) {
            $values = [Collections.Generic.List[string]]::new()
            foreach ($cell in $row.SelectNodes("./*[local-name()='c']")) {
                $index = 0
                foreach ($ch in ([regex]::Match($cell.r,'^[A-Z]+').Value).ToCharArray()) {
                    $index = $index*26+([int]$ch)-64
                }
                while ($values.Count -lt ($index-1)) { $values.Add('') }
                $value = [string]$cell.v
                if ($cell.t -eq 's') { $value = $strings[[int]$value] }
                elseif ($cell.t -eq 'inlineStr') { $value = Read-Text $cell }
                elseif ($value -and $percentStyles.ContainsKey([string]$cell.s)) {
                    $number = [decimal]::Parse($value,[Globalization.NumberStyles]::Float,[Globalization.CultureInfo]::InvariantCulture)
                    $value = ($number*100).ToString([Globalization.CultureInfo]::InvariantCulture)+'%'
                }
                $values.Add($value)
            }
            $rows.Add($values.ToArray())
        }
        $sheets.Add(@{name=$sheet.GetAttribute('name');rows=$rows.ToArray()})
    }
    ConvertTo-Json -InputObject $sheets.ToArray() -Depth 6 -Compress
} finally { $archive.Dispose() }
