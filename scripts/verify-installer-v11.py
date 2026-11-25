"""Read our unsigned NSIS/ZIP, extract payload and byte-match every installed file. Never execute installer."""
from pathlib import Path
import tempfile, subprocess, hashlib, json, zipfile, sys
version=json.loads(Path('package.json').read_text())['version']
base=Path('release-v11').resolve()
installer=base/f'Ontology-Workbench-Dev-{version}-win-x64.exe'
original=base/'win-unpacked'
out=Path(sys.argv[1] if len(sys.argv)>1 else '../evidence/desktop-product-v11')
out.mkdir(parents=True,exist_ok=True)
def sha(p):
 with p.open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
with tempfile.TemporaryDirectory(prefix='ontology-nsis-v11-') as d:
 root=Path(d)
 with (out/'installer-extraction.log').open('w') as log:
  subprocess.run(['7z','x','-y',f'-o{root}',str(installer),'$PLUGINSDIR/app-64.7z'],stdout=log,stderr=subprocess.STDOUT,check=True)
  subprocess.run(['7z','x','-y',f'-o{root/"payload"}',str(root/'$PLUGINSDIR/app-64.7z')],stdout=log,stderr=subprocess.STDOUT,check=True)
 expected={p.relative_to(original).as_posix():p for p in original.rglob('*') if p.is_file()}
 actual={p.relative_to(root/'payload').as_posix():p for p in (root/'payload').rglob('*') if p.is_file()}
 assert expected.keys()==actual.keys(),(expected.keys()-actual.keys(),actual.keys()-expected.keys())
 hashes={}
 for name,p in expected.items():
  hashes[name]=sha(p)
  assert p.stat().st_size==actual[name].stat().st_size and hashes[name]==sha(actual[name]),name
 archive=installer.with_suffix('.zip')
 with zipfile.ZipFile(archive) as z:
  members={p.filename:p for p in z.infolist() if not p.is_dir()}
  missing=expected.keys()-members.keys()
  assert missing <= {'resources/elevate.exe'},missing
  assert not members.keys()-expected.keys()
  for name,item in members.items():
   assert item.file_size==expected[name].stat().st_size,name
   with z.open(name) as f:assert hashlib.file_digest(f,'sha256').hexdigest()==hashes[name],name
 report={'status':'passed','version':version,'payloadFiles':len(expected),'payloadBytes':sum(p.stat().st_size for p in expected.values()),'allNSISPayloadBytesMatchVerifiedWindowsDirectory':True,'allZipPayloadBytesMatchVerifiedWindowsDirectory':True,'zipNsisOnlyDifference':sorted(missing),'installerBytes':installer.stat().st_size,'installerSha256':sha(installer),'zipBytes':archive.stat().st_size,'zipSha256':sha(archive),'executedInstaller':False,'nativeWindows':False}
 (out/'installer-payload-match.json').write_text(json.dumps(report,indent=2)+'\n')
 print(json.dumps(report,indent=2))
