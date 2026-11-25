"""Offline acceptance of an installed-directory copy. No GUI or native Windows claims."""
from pathlib import Path
import tempfile,shutil,subprocess,json,os
source=Path('release-v8/linux-unpacked').resolve();evidence=Path('../evidence/local-model/dev2-packaged-e2e').resolve();evidence.mkdir(parents=True,exist_ok=True)
assert os.sysconf('SC_CLK_TCK')==100,'Adjust sampling conversion for this host'
with tempfile.TemporaryDirectory(prefix='ontology-real-installed-')as temporary:
 root=Path(temporary);app=root/'installed-app';shutil.copytree(source,app,symlinks=True)
 shutil.copy2('scripts/packaged-real-local-e2e.cjs',root/'acceptance.cjs')
 for phase in ['profile','measured']:
  work=root/phase;work.mkdir();(work/'home').mkdir();(work/'tmp').mkdir()
  env={'PATH':'','HOME':str(work/'home'),'TMPDIR':str(work/'tmp'),'XDG_CONFIG_HOME':str(work/'home/config'),'XDG_CACHE_HOME':str(work/'home/cache'),'ELECTRON_RUN_AS_NODE':'1','LANG':'C.UTF-8'}
  command=[str(app/'ontology-workbench-desktop'),str(root/'acceptance.cjs'),str(app),str(evidence/phase)]
  if phase=='profile':command=['/usr/bin/strace','-f','-e','trace=connect','-s','160','-o',str(evidence/'connections.txt'),*command,'trace']
  with(evidence/(phase+'.log')).open('w')as log:
   result=subprocess.run(command,cwd=work,env=env,stdout=log,stderr=subprocess.STDOUT,timeout=660)
  report=json.loads((evidence/phase/'report.json').read_text())
  assert result.returncode==0 and report['status']=='passed',f'{phase} failed: {report.get("failures")}'
 connections=(evidence/'connections.txt').read_text().splitlines();inet=[x for x in connections if'AF_INET'in x]
 bad=[x for x in inet if'127.0.0.1'not in x and'::1'not in x]
 assert not bad,f'Non-loopback socket destinations: {bad}'
 (evidence/'network-audit.json').write_text(json.dumps({'profiled_actual_model_flow':'passed','inetConnectSyscalls':len(inet),'nonLoopbackConnects':bad,'measurement_separate_from_strace':True,'cleanPath':True,'newHomeAndStores':True,'outsideCheckoutResolution':True,'nativeWindows':False,'gui':False},indent=2)+'\n')
 print(json.dumps({'status':'passed','evidence':str(evidence),'observed':report['observed'],'lifecycle':report.get('lifecycle')},indent=2))
