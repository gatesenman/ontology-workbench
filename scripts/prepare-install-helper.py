"""Create small transport helper. No networking, no policy changes, never runs installer."""
from pathlib import Path
import json,re,zipfile,hashlib,sys
manifest_path=Path(sys.argv[1]).resolve();m=json.loads(manifest_path.read_text())
assert re.fullmatch(r'[A-Za-z0-9_.-]+\.exe',m['filename'])
assert re.fullmatch('[0-9a-f]{64}',m['sha256'])
for i,p in enumerate(m['parts'],1):
 assert p['filename']==f'{m["filename"]}.part{i:03d}'
 assert re.fullmatch('[0-9a-f]{64}',p['sha256'])
 assert 0<p['bytes']<23_000_000
lines=['@echo off','setlocal EnableExtensions DisableDelayedExpansion','chcp 65001 >nul','pushd "%~dp0"','if errorlevel 1 goto cannot_enter','set "TempOut="','set "HashLog="','echo 此工具仅校验并重组固定安装包，不联网、不安装、不修改安全策略。','echo 请将本工具与全部固定分片放在同一个文件夹。',f'if exist "{m["filename"]}" goto exists','if not exist "%SystemRoot%\\System32\\certutil.exe" goto missing_tool','if not exist "%SystemRoot%\\System32\\findstr.exe" goto missing_tool',':pick_temp',f'set "TempOut={m["filename"]}.assembling-%RANDOM%-%RANDOM%"','set "HashLog=%TempOut%.hash.txt"','if exist "%TempOut%" goto pick_temp','if exist "%HashLog%" goto pick_temp']
for p in m['parts']:
 lines += [f'echo 校验分片 {p["filename"]}',f'if not exist "{p["filename"]}" goto bad_part',f'for %%F in ("{p["filename"]}") do if not "%%~zF"=="{p["bytes"]}" goto bad_part',f'"%SystemRoot%\\System32\\certutil.exe" -hashfile "{p["filename"]}" SHA256 > "%HashLog%" 2>nul','if errorlevel 1 goto hash_failed',f'"%SystemRoot%\\System32\\findstr.exe" /I /X /C:"{p["sha256"]}" "%HashLog%" >nul','if errorlevel 1 goto bad_part']
combined='+'.join(f'"{p["filename"]}"'for p in m['parts'])
lines += ['echo 分片验证通过，正在二进制重组…',f'copy /b {combined} "%TempOut%" /y >nul','if errorlevel 1 goto write_failed',f'for %%F in ("%TempOut%") do if not "%%~zF"=="{m["bytes"]}" goto write_failed','"%SystemRoot%\\System32\\certutil.exe" -hashfile "%TempOut%" SHA256 > "%HashLog%" 2>nul','if errorlevel 1 goto hash_failed',f'"%SystemRoot%\\System32\\findstr.exe" /I /X /C:"{m["sha256"]}" "%HashLog%" >nul','if errorlevel 1 goto write_failed',f'ren "%TempOut%" "{m["filename"]}"','if errorlevel 1 goto write_failed','set "TempOut="','if exist "%HashLog%" del /q "%HashLog%" >nul 2>&1','echo.','echo 完整长度和 SHA256 均验证通过。未自动运行安装器。',f'echo 请自行打开 {m["filename"]}，遵守系统防护与组织策略。','echo 这是未签名开发版；Windows 原生安装与运行尚待实测。','pause','popd','exit /b 0',':exists','echo 已存在完整文件。为避免覆盖，本工具不会继续；请核对已有文件或使用另一个文件夹。','goto fail',':missing_tool','echo 系统校验工具不可用。请联系 IT，不要关闭安全软件或执行策略。','goto fail',':bad_part','echo 缺片、分片长度或哈希不符。未生成可用安装器。请重新取得正确分片。','goto fail',':hash_failed','echo 系统哈希校验失败或被组织策略阻止。请联系 IT；不要绕过策略。','goto fail',':write_failed','echo 重组、完整校验或重命名失败。未覆盖已有安装器。请检查空间和权限。','goto fail',':cannot_enter','echo 无法访问工具所在文件夹。','pause','exit /b 1',':fail','if defined TempOut if exist "%TempOut%" del /q "%TempOut%" >nul 2>&1','if defined HashLog if exist "%HashLog%" del /q "%HashLog%" >nul 2>&1','pause','popd','exit /b 1']
cmd='\r\n'.join(lines)+'\r\n'
group=manifest_path.parent
(group/'双击校验并重组安装包.cmd').write_bytes(cmd.encode('utf-8'))
readme=f'''安装包辅助重组说明（这是聊天传输限制，不是软件运行依赖）

完整安装器：{m['filename']}
共 {len(m['parts'])} 片，完整字节数 {m['bytes']}
完整 SHA256：{m['sha256']}

1. 收齐全部 .part001 起的分片，再将本辅助归档内的文件解压到同一文件夹；不要改名分片。
2. 可选双击“ 双击校验并重组安装包.cmd ”（文件名无前后空格）。它仅调用 Windows 自带 certutil/findstr 和内置二进制 copy/ren，先验证固定分片的长度和逐片 SHA256，再重组验证完整 SHA256。
   不读取任意清单路径，不联网，不下载，不改变 PowerShell 执行策略或安全软件，不自动运行安装器。重命名不覆盖已有同名文件。发现异常即停止。
3. 也可在组织允许执行 PowerShell 脚本时，按 Windows重组说明.txt 使用 reassemble.ps1。若组织策略阻止任何脚本或工具，联系 IT；不要关闭策略或安全软件。
4. 仅在完整校验通过后，由您自行打开 .exe 安装器。基础软件安装后无需终端、Python、Node、Docker 或数据库环境。分片重组只是受当前聊天/私人资料库 25 MB 限额影响的传输折中，不是理想的正式交付通道。
5. 安装器未签名、未通过 Windows 原生干净系统实测；不要自动放行防护警告。cmd/PowerShell 脚本当前尚未 Windows 原生执行验证，Linux 独立二进制重组校验已通过。SHA256 是一致性校验，不是数字签名。

本归档不含分片、不含安装器、不含模型或凭据。请同时核对交付消息中的完整安装器 SHA256。
'''
(group/'先看这里-辅助重组.txt').write_text(readme,encoding='utf-8-sig')
output=manifest_path.parents[2]/m['filename'].replace('-win-x64.exe','-install-helper.zip')
with zipfile.ZipFile(output,'w',zipfile.ZIP_DEFLATED,compresslevel=9)as z:
 for name in ['双击校验并重组安装包.cmd','先看这里-辅助重组.txt','parts-manifest.json','SHA256SUMS.txt','reassemble.ps1','Windows重组说明.txt']:
  z.write(group/name,name)
assert output.stat().st_size<1_000_000
with zipfile.ZipFile(output)as z:assert z.testzip()is None
print(json.dumps({'helper':str(output),'bytes':output.stat().st_size,'sha256':hashlib.sha256(output.read_bytes()).hexdigest(),'no_network_or_automatic_execution':True,'Windows_native_script_execution':'not_tested'},ensure_ascii=False,indent=2))
