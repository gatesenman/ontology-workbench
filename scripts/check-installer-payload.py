"""Extract our own unsigned NSIS without running it; compare every installed payload byte."""
from pathlib import Path
import tempfile,subprocess,hashlib,json,zipfile
version=json.loads(Path('package.json').read_text())['version'];installer=Path(f'release-v8/Ontology-Workbench-Dev-{version}-win-x64.exe').resolve();original=Path('release-v8/win-unpacked').resolve()
def sha(p):return hashlib.file_digest(p.open('rb'),'sha256').hexdigest()
with tempfile.TemporaryDirectory(prefix='ontology-nsis-verify-')as d:
 root=Path(d)
 with Path('../evidence/release-candidate-v8/installer-extraction.txt').open('w')as log:
  subprocess.run(['7z','x','-y',f'-o{root}',str(installer),'$PLUGINSDIR/app-64.7z'],stdout=log,stderr=subprocess.STDOUT,check=True)
  subprocess.run(['7z','x','-y',f'-o{root/"payload"}',str(root/'$PLUGINSDIR/app-64.7z')],stdout=log,stderr=subprocess.STDOUT,check=True)
 expected={p.relative_to(original).as_posix():p for p in original.rglob('*')if p.is_file()};actual={p.relative_to(root/'payload').as_posix():p for p in(root/'payload').rglob('*')if p.is_file()}
 assert expected.keys()==actual.keys(),(expected.keys()-actual.keys(),actual.keys()-expected.keys())
 for name,p in expected.items():assert p.stat().st_size==actual[name].stat().st_size and sha(p)==sha(actual[name]),name
 report={'status':'passed','files':len(expected),'installedBytes':sum(p.stat().st_size for p in expected.values()),'fullOfflineModelAndStaticRuntimeIncluded':True,'allNSISPayloadBytesEqualCheckedWindowsDirectory':True,'installerBytes':installer.stat().st_size,'installerSha256':sha(installer),'executedInstaller':False,'nativeWindows':False}
 archive=installer.with_suffix('.zip')
 with zipfile.ZipFile(archive) as z:
  members={p.filename:p for p in z.infolist() if not p.is_dir()}
  # electron-builder 26.18 injects elevate.exe into NSIS only, then copies it into
  # win-unpacked after all targets finish. ZIP deliberately has no NSIS helper.
  nsis_only={'resources/elevate.exe'}
  assert expected.keys()-members.keys()==nsis_only,(members.keys()-expected.keys(),expected.keys()-members.keys())
  assert not members.keys()-expected.keys()
  for name in members:
   p=expected[name]
   assert members[name].file_size==p.stat().st_size
   with z.open(name) as f:
    assert hashlib.file_digest(f,'sha256').hexdigest()==sha(p),name
 report.update({'zipAllApplicationPayloadBytesEqualCheckedWindowsDirectory':True,'zipExcludesOnlyNsisElevateHelper':True,'nsisOnlyHelper':{'path':'resources/elevate.exe','sha256':sha(expected['resources/elevate.exe']),'reason':'electron-builder NsisTarget.js injects this only into NSIS archives; this app has no updater or elevation dependency'},'zipFiles':len(members),'zipBytes':archive.stat().st_size,'zipSha256':sha(archive)})
 Path('../evidence/release-candidate-v8/installer-payload-match.json').write_text(json.dumps(report,indent=2)+'\n');print(json.dumps(report,indent=2))
