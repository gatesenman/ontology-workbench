"""Keep complete current artifacts. Do not generate parts or upload anywhere."""
from pathlib import Path
import hashlib,json,os,zipfile,subprocess
app=Path(__file__).resolve().parents[1];root=app.parent
pkg=json.loads((app/'package.json').read_text());version=pkg['version'];artifacts=root/'artifacts'
for name in [f'ontology-workbench-{version}-source.zip',f'Ontology-Workbench-{version}-交付说明.zip',f'manifest-{version}.json']:
 assert not (artifacts/name).exists(), 'Release version already exists; do not overwrite it'
def sha(p):
 with p.open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
checks=root/'evidence/release-candidate-v8'
for name in ['windows-content-check.json','linux-package-check.json','installer-payload-match.json','upstream-pydantic.json']:
 assert json.loads((checks/name).read_text())['status']=='passed',name
assert json.loads((checks/'real-packaged-e2e/result.json').read_text())['status']=='passed'
assert json.loads((checks/'real-packaged-e2e/network-audit.json').read_text())['nonLoopbackConnects']==[]
assert '145 passed (145)' in (checks/'tests-final.txt').read_text()
rows=[]
for ext in ['exe','zip']:
 name=f'Ontology-Workbench-Dev-{version}-win-x64.{ext}'
 source=app/'release-v8'/name;assert source.is_file()
 target=artifacts/name
 expected=json.loads((checks/'installer-payload-match.json').read_text())['installerSha256' if ext=='exe' else 'zipSha256']
 assert sha(source)==expected,'Artifact changed after payload verification'
 if target.exists():assert sha(target)==sha(source),'Never overwrite a different released artifact'
 else:os.link(source,target)
 rows.append({'role':'Windows NSIS installer' if ext=='exe' else 'Windows complete ZIP; settings use the system user-data directory','path':str(target),'name':name,'bytes':target.stat().st_size,'sha256':sha(target)})
source=json.loads(subprocess.check_output(['python3','scripts/create-source-archive.py'],cwd=app,text=True))
(root/'evidence/release-candidate-v8/source-artifact.json').write_text(json.dumps(source,indent=2)+'\n')
rows.append({'role':'Source and synthetic evidence; no weights or user stores','path':source['source'],'name':Path(source['source']).name,'bytes':source['bytes'],'sha256':source['sha256']})
guide=artifacts/f'Ontology-Workbench-{version}-交付说明.zip'
assert not guide.exists(),'Choose a new version instead of overwriting a released guide'
with zipfile.ZipFile(guide,'w',zipfile.ZIP_DEFLATED,compresslevel=9) as z:
 for p in sorted((app/'user-guide').glob('*.txt')):z.write(p,p.name)
 z.writestr('安装包SHA256.txt','\r\n'.join(f"{r['sha256']}  {r['name']}" for r in rows[:2])+'\r\n')
with zipfile.ZipFile(guide) as z:assert z.testzip() is None
rows.append({'role':'Small Chinese user guides; no scripts or parts','path':str(guide),'name':guide.name,'bytes':guide.stat().st_size,'sha256':sha(guide)})
checks=root/'evidence/release-candidate-v8'
report={'product':pkg['build']['productName'],'version':version,'target':'Windows x64','signed':False,'status':'development candidate, not enterprise release','artifacts':rows,'tests':{'automatedPassed':145,'automatedFiles':9,'realLocalModel':True,'finalPackagedCoreE2E':json.loads((checks/'real-packaged-e2e/result.json').read_text()),'nativePydanticDocuments':6,'linuxPreviousMappingGUI':'0.4.0-dev.1 passed; final business UI recovery needs GUI recheck','windowsNative':False,'realCloudModel':False},'bundledModelSha256':'6a1a2eb6d15622bf3c96857206351ba97e1af16c30d7a74ee38970e434e9407e','upstreamCommit':'f3c310c7a279fcdfadf559d3fd7cd34e976d73e0','userInstalledRuntimesRequired':[],'noPartGeneration':True,'uploaded':False,'guiHandoff':json.loads((checks/'gui-handoff.json').read_text()),'missing':['Windows native install/start/upgrade/uninstall','Production model quality and actual cloud model','Full upstream embedding, SQL/ReAct, Postgres service pipeline','Row uniqueness, value containment or FK integrity validation','Signing and enterprise security acceptance']}
manifest=artifacts/f'manifest-{version}.json';manifest.write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
(artifacts/f'SHA256SUMS-{version}.txt').write_text(''.join(f"{r['sha256']}  {r['name']}\n" for r in rows))
print(json.dumps({'manifest':str(manifest),'artifacts':rows},ensure_ascii=False,indent=2))
