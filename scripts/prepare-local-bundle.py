"""Developer-only assembly of verified public assets. Does not download models or touch user data."""
from pathlib import Path
import shutil,json,hashlib,re
root=Path(__file__).resolve().parents[1];bundle=root/'local-bundle';dest=bundle/'packaged';engines=dest/'engines';models=dest/'models';notices=root/'resources/local-model'
models.mkdir(parents=True,exist_ok=True);notices.mkdir(parents=True,exist_ok=True)
model=bundle/'models/qwen2.5-1.5b-instruct-q4_k_m.gguf';target=models/model.name
assert model.stat().st_size==1117320736 and hashlib.file_digest(model.open('rb'),'sha256').hexdigest()=='6a1a2eb6d15622bf3c96857206351ba97e1af16c30d7a74ee38970e434e9407e'
if not target.exists():target.hardlink_to(model)
assert target.stat().st_size==1117320736 and hashlib.file_digest(target.open("rb"),"sha256").hexdigest()=="6a1a2eb6d15622bf3c96857206351ba97e1af16c30d7a74ee38970e434e9407e"
source=bundle/'linux-x64/llama-b12359';linux=engines/'linux-x64';linux.mkdir(parents=True,exist_ok=True)
for p in source.iterdir():
 if p.name=='llama-server'or(p.name.startswith(('libllama-server-impl.','libllama-common.','libmtmd.','libllama.','libggml.','libggml-base.','libggml-cpu-'))and'.so'in p.name):shutil.copy2(p,linux/p.name,follow_symlinks=True)
shutil.copy2(source/'LICENSE',notices/'LICENSE-llama.cpp.txt');shutil.copy2(bundle/'models/LICENSE',notices/'LICENSE-Qwen.txt');shutil.copy2(bundle/'models/README.md',notices/'MODEL-CARD-Qwen.md')
for p in (root.parent/'runtime-sources/llama.cpp-b12359/vendor').rglob('*'):
 if p.is_file() and re.match(r'^(LICENSE|COPYING|COPYRIGHT|NOTICE)(\.|$)',p.name,re.I):
  out=notices/'vendor-notices'/p.relative_to(root.parent/'runtime-sources/llama.cpp-b12359/vendor');out.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(p,out)
for p in (root.parent/'runtime-sources/llama.cpp-b12359/licenses').glob('*'):
 if p.is_file():shutil.copy2(p,notices/p.name)
for p in [root.parent/'runtime-sources/llama.cpp-b12359/vendor/stb/stb_image.h',root.parent/'runtime-sources/llama.cpp-b12359/vendor/sheredom/subprocess.h']:
 if p.is_file():shutil.copy2(p,notices/(p.name+'.license-source.txt'))
for name,src in [('LICENSE-GPL-3.txt','/usr/share/common-licenses/GPL-3'),('NOTICE-MinGW-w64.txt','/usr/share/doc/mingw-w64-common/copyright'),('NOTICE-GCC.txt','/usr/share/doc/gcc-14-base/copyright')]:
 if Path(src).is_file():shutil.copy2(src,notices/name)
def record(p):return{'path':p.relative_to(dest).as_posix(),'bytes':p.stat().st_size,'sha256':hashlib.file_digest(p.open('rb'),'sha256').hexdigest()}
platforms={}
for directory in engines.iterdir():
 if not directory.is_dir():continue
 files=[record(p)for p in sorted(directory.iterdir())if p.is_file()]
 exe='llama-server.exe'if directory.name=='win32-x64'else'llama-server'
 if (directory/exe).is_file():
  platforms[directory.name]={'executable':f'engines/{directory.name}/{exe}','files':files}
  if directory.name=='win32-x64':platforms[directory.name].update(cpuProbe='engines/win32-x64/cpu-probe.exe',avx2Executable='engines/win32-x64/llama-server-avx2.exe')
manifest={'version':1,'model':record(target),'modelId':'Qwen2.5-1.5B-Instruct · Q4_K_M','engineVersion':'llama.cpp b12359 CPU','platforms':platforms}
(notices/'manifest.json').write_text(json.dumps(manifest,indent=2)+'\n');(notices/'SOURCES.json').write_text((bundle/'downloads.json').read_text())
(notices/'NOTICE.txt').write_text('''Default model: Qwen/Qwen2.5-1.5B-Instruct-GGUF, Alibaba Cloud, Apache-2.0, unmodified Q4_K_M weights.
Pinned model commit: 91cad51170dc346986eccefdc2dd33a9da36ead9.
Runtime: ggml-org/llama.cpp b12359, MIT. CPU-only, no tools, UI, model downloads or external services enabled by the application.
Linux runtime: official release bytes; Windows runtime: source-built with MinGW-w64, linked GCC C++ runtime under GPL-3.0 with GCC Runtime Library Exception 3.1; MinGW runtime notices included. No NVIDIA, Qwen, Microsoft or llama.cpp endorsement implied.
This integration generates bounded term drafts in the upstream Auto Ontology document format. It does not implement the full upstream Python/Postgres/domain/embedding/SQL pipeline.
''')
print(json.dumps(manifest,indent=2))
