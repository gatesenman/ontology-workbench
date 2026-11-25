"""Source-only delivery; no models, environments, user stores or installer copies."""
from pathlib import Path
import zipfile,json,hashlib,subprocess
app=Path(__file__).resolve().parents[1];root=app.parent
version=json.loads((app/'package.json').read_text())['version']
assert subprocess.check_output(['git','rev-parse','HEAD'],cwd=root/'upstream',text=True).strip()=='f3c310c7a279fcdfadf559d3fd7cd34e976d73e0'
assert not subprocess.check_output(['git','status','--porcelain'],cwd=root/'upstream',text=True).strip()
files={}
for directory in ['src','tests','scripts','resources','public','user-guide']:
 for p in (app/directory).rglob('*'):
  if p.is_file() and not p.is_symlink() and '__pycache__' not in p.parts:files['desktop-app/'+p.relative_to(app).as_posix()]=p
for n in ['README.md','LICENSE','package.json','package-lock.json','tsconfig.json','tsconfig.node.json','vitest.config.ts','vite.config.ts','index.html','.gitignore']:
 p=app/n
 if p.is_file():files['desktop-app/'+n]=p
for p in (root/'docs').glob('*.md'):files[p.relative_to(root).as_posix()]=p
for p in (root/'probes').glob('*.py'):files[p.relative_to(root).as_posix()]=p
for name in ['windows-cpu-variants.patch','llama-release-pinned.json']:
 p=root/'runtime-sources'/name
 if p.is_file():files[p.relative_to(root).as_posix()]=p
for name in subprocess.check_output(['git','ls-files','-z'],cwd=root/'upstream').decode().split('\0'):
 if name:
  p=root/'upstream'/name
  if p.is_file() and not p.is_symlink() and not (p.name.startswith('.env') and not p.name.endswith(('.example','.sample','.template'))):files['upstream/'+name]=p
for dirname in ['concept-mapping','windows-feasibility','release-candidate-v8']:
 for p in (root/'evidence'/dirname).rglob('*'):
  if p.is_file() and not p.is_symlink() and not any(part.startswith('private-test-store') for part in p.parts) and p.suffix in ['.json','.txt','.yaml','.log','.owproject'] and p.stat().st_size<2_000_000 and p.name not in ['source-artifact.json','release-artifacts.json']:
   files[p.relative_to(root).as_posix()]=p
for p in [root/'evidence/local-model/premise-check.txt',root/'evidence/local-model/dev2-context-failure-e2e/measured/actual-requests-responses.json']:
 if p.is_file():files[p.relative_to(root).as_posix()]=p
assert not any(Path(n).name=='.env' or '/node_modules/' in n or '/.preview-data' in n for n in files)
artifact=root/'artifacts'/'0.4.0-dev.2-final'/f'ontology-workbench-{version}-source-complete.zip'
assert not artifact.exists(), 'Source archive version already exists; choose a new version rather than overwrite it'
with zipfile.ZipFile(artifact,'x',zipfile.ZIP_DEFLATED,compresslevel=9) as z:
 z.writestr('SOURCE-ORIGIN.txt',f'Ontology Workbench {version}, unsigned development source.\nIndependent app, not NVIDIA official. Upstream pinned f3c310c7a279fcdfadf559d3fd7cd34e976d73e0, unmodified Apache-2.0.\nSource lives in desktop-app/ in this archive; on the box this increment is desktop-app-next/.\nNo weights, runtime bundles, credentials, user stores or developer environments. Download/build scripts retain public source provenance.\nReal local model + mapping core tested on Linux bundled ASAR. Prior 0.4.0-dev.1 Linux Electron mapping GUI passed; final candidate business navigation and native Windows not visually certified.\n')
 hashes={}
 for n,p in sorted(files.items()):
  payload=p.read_bytes();info=zipfile.ZipInfo.from_file(p,arcname=n);info.compress_type=zipfile.ZIP_DEFLATED
  z.writestr(info,payload);hashes[n]=hashlib.sha256(payload).hexdigest()
 z.writestr('SOURCE-FILES-SHA256.json',json.dumps(hashes,ensure_ascii=False,indent=2))
with zipfile.ZipFile(artifact) as z:
 assert z.testzip() is None
 for n,digest in json.loads(z.read('SOURCE-FILES-SHA256.json')).items():assert hashlib.sha256(z.read(n)).hexdigest()==digest,n
print(json.dumps({'source':str(artifact),'bytes':artifact.stat().st_size,'sha256':hashlib.sha256(artifact.read_bytes()).hexdigest(),'files':len(files)+2,'noWeightsOrUserData':True},indent=2))
