"""Stream-verify every ZIP payload byte against the checked Windows directory."""
from pathlib import Path
import zipfile,json,hashlib
version=json.loads(Path('package.json').read_text())['version']
archive=Path(f'release-v8/Ontology-Workbench-Dev-{version}-win-x64.zip')
original=Path('release-v8/win-unpacked')
expected={p.relative_to(original).as_posix():p for p in original.rglob('*') if p.is_file()}
def digest(stream):
    h=hashlib.sha256()
    for chunk in iter(lambda:stream.read(1024*1024),b''):h.update(chunk)
    return h.hexdigest()
with zipfile.ZipFile(archive) as z:
    names={i.filename:i for i in z.infolist() if not i.is_dir()}
    # electron-builder 26.18 defers copying the NSIS-only helper until all targets finish.
    helper='resources/elevate.exe'
    nsis_only_helper_omitted=helper in expected and helper not in names
    if nsis_only_helper_omitted:expected.pop(helper)
    assert names.keys()==expected.keys(),(names.keys()-expected.keys(),expected.keys()-names.keys())
    for name,p in expected.items():
        assert names[name].file_size==p.stat().st_size,name
        with z.open(name) as f,p.open('rb') as g:assert digest(f)==digest(g),name
with archive.open('rb') as f:sha=digest(f)
report={'status':'passed','files':len(expected),'allZIPPayloadBytesEqualCheckedWindowsDirectory':True,'zipBytes':archive.stat().st_size,'zipSha256':sha,'NSISOnlyElevateHelperIntentionallyAbsent':nsis_only_helper_omitted,'nativeWindows':False,'executedApplication':False}
Path('../evidence/release-candidate-v8/zip-payload-match.json').write_text(json.dumps(report,indent=2)+'\n');print(json.dumps(report,indent=2))
