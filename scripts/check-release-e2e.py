"""Run the actual installed ASAR with clean HOME/PATH, not a source/dev server."""
from pathlib import Path
import subprocess,tempfile,json
app=Path('release-v8/linux-unpacked').resolve()
out=Path('../evidence/release-candidate-v8/real-packaged-e2e').resolve()
out.mkdir(parents=True,exist_ok=True)
with tempfile.TemporaryDirectory(prefix='ontology-candidate-e2e-') as d:
    root=Path(d)
    for n in ['home','tmp','empty-work']:(root/n).mkdir()
    script=root/'acceptance.cjs';script.write_bytes(Path('scripts/packaged-mapping-e2e.cjs').read_bytes())
    env={'PATH':'','HOME':str(root/'home'),'TMPDIR':str(root/'tmp'),'XDG_CONFIG_HOME':str(root/'home/config'),'XDG_CACHE_HOME':str(root/'home/cache'),'ELECTRON_RUN_AS_NODE':'1','LANG':'C.UTF-8'}
    command=['/usr/bin/strace','-f','-e','trace=connect','-s','160','-o',str(out/'connections.txt'),str(app/'ontology-workbench-desktop'),str(script),str(app),str(out)]
    with (out/'execution.txt').open('w') as log:
        subprocess.run(command,cwd=root/'empty-work',env=env,stdout=log,stderr=subprocess.STDOUT,check=True,timeout=240)
    inet=[line for line in (out/'connections.txt').read_text().splitlines() if 'AF_INET' in line]
    bad=[line for line in inet if '127.0.0.1' not in line and '::1' not in line]
    assert not bad,bad
    result=json.loads((out/'result.json').read_text())
    assert result['status']=='passed' and result['actualModelResponses']==2
    (out/'network-audit.json').write_text(json.dumps({'status':'passed','inetConnectSyscalls':len(inet),'nonLoopbackConnects':bad,'trace':'connect syscalls incl child processes; not a network sandbox','pathEmpty':True,'newHome':True,'workingDirectoryOutsideCheckout':True,'actualBundledASAR':True,'gui':False,'nativeWindows':False},indent=2)+'\n')
    print(json.dumps(result,indent=2,ensure_ascii=False))
