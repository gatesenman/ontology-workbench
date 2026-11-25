"""Split our generated distributables below chat attachment cap; never upload anything.
Each part <23,000,000 bytes. Originals are retained. Local reassembly/hash verification.
"""
from pathlib import Path
import hashlib, json, sys, tempfile

PART_BYTES = 22_900_000
POWERSHELL = r'''param(
    [string]$ManifestPath = (Join-Path $PSScriptRoot 'parts-manifest.json'),
    [string]$OutputDirectory = $PSScriptRoot
)
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$manifestFile = (Resolve-Path -LiteralPath $ManifestPath).Path
$baseDirectory = Split-Path -Parent $manifestFile
$m = Get-Content -LiteralPath $manifestFile -Raw -Encoding UTF8 | ConvertFrom-Json
if ($m.version -ne 1) { throw 'Unsupported manifest version.' }
if ([IO.Path]::GetFileName([string]$m.filename) -cne [string]$m.filename) { throw 'Unsafe output filename.' }
if ($m.sha256 -notmatch '^[0-9a-f]{64}$') { throw 'Invalid full SHA256.' }
$parts = @($m.parts)
if ($parts.Count -lt 1 -or $parts.Count -gt 100) { throw 'Invalid part count.' }
$sourcePaths = @()
for ($i=0; $i -lt $parts.Count; $i++) {
    $p = $parts[$i]
    $expectedName = '{0}.part{1:D3}' -f $m.filename, ($i+1)
    if ([string]$p.filename -cne $expectedName) { throw 'Unexpected part filename or sequence.' }
    $partPath = Join-Path $baseDirectory $expectedName
    $f = Get-Item -LiteralPath $partPath
    if ($f.PSIsContainer -or $f.Length -ne [long]$p.bytes -or $f.Length -ge 23000000) { throw "Invalid part size: $expectedName" }
    if ($p.sha256 -notmatch '^[0-9a-f]{64}$') { throw 'Invalid part SHA256.' }
    $hash = (Get-FileHash -LiteralPath $partPath -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($hash -cne [string]$p.sha256) { throw "SHA256 mismatch: $expectedName" }
    $sourcePaths += $partPath
}
$destinationDirectory = (Resolve-Path -LiteralPath $OutputDirectory).Path
$out = Join-Path $destinationDirectory ([string]$m.filename)
if (Test-Path -LiteralPath $out) { throw 'Output already exists. Nothing overwritten. Verify it or choose another output directory.' }
$temp = $out + '.assembling-' + [guid]::NewGuid().ToString('N')
try {
    $stream = [IO.File]::Open($temp,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None)
    try {
        foreach ($partPath in $sourcePaths) {
            $inputStream = [IO.File]::OpenRead($partPath)
            try { $inputStream.CopyTo($stream) } finally { $inputStream.Dispose() }
        }
        $stream.Flush()
    } finally { $stream.Dispose() }
    if ((Get-Item -LiteralPath $temp).Length -ne [long]$m.bytes) { throw 'Full length mismatch.' }
    $hash = (Get-FileHash -LiteralPath $temp -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($hash -cne [string]$m.sha256) { throw 'Full SHA256 mismatch. Do not use this output.' }
    [IO.File]::Move($temp,$out)
    Write-Host "Reassembled and SHA256 verified: $out"
} finally {
    if (Test-Path -LiteralPath $temp) { Remove-Item -LiteralPath $temp }
}
'''

def digest(path):
    h = hashlib.sha256()
    with path.open('rb') as f:
        while block := f.read(1024*1024): h.update(block)
    return h.hexdigest()

def split(source, output):
    source = source.resolve()
    directory = output / source.name.replace('.', '_')
    directory.mkdir(parents=True, exist_ok=True)
    records = []
    with source.open('rb') as f:
        sequence = 1
        while block := f.read(PART_BYTES):
            filename = f'{source.name}.part{sequence:03d}'
            target = directory / filename
            # Content-addressed repeatability; do not replace a differing existing part.
            if target.exists():
                assert target.read_bytes() == block, f'Existing differing part: {target}'
            else: target.write_bytes(block)
            records.append({'filename': filename, 'bytes': len(block), 'sha256': hashlib.sha256(block).hexdigest()})
            sequence += 1
    manifest = {'version': 1, 'filename': source.name, 'bytes': source.stat().st_size,
                'sha256': digest(source), 'part_limit_bytes': PART_BYTES, 'parts': records,
                'release_status': 'unsigned development; Windows native execution not tested'}
    (directory/'parts-manifest.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2)+'\n',encoding='utf-8')
    (directory/'reassemble.ps1').write_text(POWERSHELL,encoding='utf-8-sig')
    sums = f'{manifest["sha256"]}  {source.name}  [complete original, reconstructed]\n' + ''.join(f'{r["sha256"]}  {r["filename"]}\n' for r in records)
    (directory/'SHA256SUMS.txt').write_text(sums,encoding='utf-8')
    instructions = f'''Windows 分片重组说明（开发版，不是正式签名发行）
完整文件：{source.name}
完整长度：{manifest['bytes']} 字节
完整 SHA256：{manifest['sha256']}
共 {len(records)} 片，每片最多 {PART_BYTES} 字节（低于 23 MB）；原始完整包仍保留在开发工作区。

1. 收齐本目录全部 .part001 起的分片、parts-manifest.json、reassemble.ps1 和 SHA256SUMS.txt，放入同一 Windows 文件夹。不要改名，不要用文本编辑器合并，不要逐片解压或运行。
2. 使用组织允许的 Windows PowerShell 5.1 或 PowerShell 7，进入该文件夹。先查看脚本内容：
   Get-Content -LiteralPath .\\reassemble.ps1
3. 在脚本执行策略允许时运行：
   .\\reassemble.ps1
   脚本先逐片检查长度和 SHA256，再二进制重组，最后校验完整包 SHA256；不覆盖已有同名文件。若被组织策略阻止，请联系 IT，不要关闭执行策略、杀毒软件或 SmartScreen。
4. 再独立确认一次：
   Get-FileHash -LiteralPath '.\\{source.name}' -Algorithm SHA256
   结果必须等于上面的完整 SHA256；不一致或缺片时不要运行。
5. 如果是 .zip：只解压已重组并校验的完整 ZIP。应用 ZIP 中的 .exe 是主程序；源码 ZIP 不是安装程序。
   如果是 .exe：这是未签名 Windows x64 NSIS 开发安装器。遵守系统安全提示和组织策略；构建成功不代表 Windows 原生安装/运行测试已通过。

SHA256 只能核对收到内容的一致性，并不替代数字签名或来源认证。应同时与交付消息中的完整摘要核对。
本脚本按 PowerShell 5.1 兼容语法编写；当前仅完成 Linux 上独立的二进制重组校验，尚无 Windows PowerShell 原生实测。
'''
    (directory/'Windows重组说明.txt').write_text(instructions,encoding='utf-8-sig')
    # Verify actual part files by reconstructing and hashing a fresh temporary output.
    with tempfile.TemporaryFile() as reconstructed:
        for record in records:
            part = directory / record['filename']
            assert part.stat().st_size == record['bytes'] < 23_000_000
            assert digest(part) == record['sha256']
            with part.open('rb') as f:
                while block := f.read(1024*1024): reconstructed.write(block)
        assert reconstructed.tell() == manifest['bytes']
        reconstructed.seek(0); h = hashlib.sha256()
        while block := reconstructed.read(1024*1024): h.update(block)
        assert h.hexdigest() == manifest['sha256']
    print(json.dumps({'file': str(source), 'parts_directory': str(directory), 'part_count': len(records), 'complete_sha256': manifest['sha256'], 'binary_reassembly': 'passed'},ensure_ascii=False))

if __name__ == '__main__':
    output = Path(sys.argv[1]); output.mkdir(parents=True,exist_ok=True)
    for filename in sys.argv[2:]: split(Path(filename),output)
