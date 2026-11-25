"""Developer orchestration only; the application subprocess gets no SDK/runtime PATH.
Copies the real Linux package outside the checkout to prevent node_modules fallback.
This is NOT Windows native startup, GUI, installer or OS-clean-room certification.
"""
from pathlib import Path
import tempfile, shutil, subprocess, json
source = Path('release-v8/linux-unpacked').resolve()
with tempfile.TemporaryDirectory(prefix='ontology-standalone-') as temporary:
    root = Path(temporary)
    app = root/'app'
    shutil.copytree(source,app,symlinks=True)
    shutil.copy2('scripts/standalone-smoke.cjs',root/'standalone-smoke.cjs')
    (root/'home').mkdir();(root/'empty-work').mkdir();(root/'tmp').mkdir()
    env = {'PATH':'','HOME':str(root/'home'),'TMPDIR':str(root/'tmp'),
           'XDG_CONFIG_HOME':str(root/'home/config'),'XDG_CACHE_HOME':str(root/'home/cache'),
           'ELECTRON_RUN_AS_NODE':'1','LANG':'C.UTF-8',
           'OPENAI_API_KEY':'SYNTHETIC_ENV_KEY_MUST_BE_IGNORED',
           'NVIDIA_API_KEY':'SYNTHETIC_ENV_KEY_MUST_BE_IGNORED'}
    result = subprocess.run([str(app/'ontology-workbench-desktop'),str(root/'standalone-smoke.cjs'),str(app)],cwd=root/'empty-work',env=env,text=True,capture_output=True,timeout=90)
    print(result.stdout,end='')
    if result.stderr: print(result.stderr)
    if result.returncode: raise SystemExit(result.returncode)
    report=json.loads(result.stdout)
    assert report['status']=='passed' and report['network_calls']==0
