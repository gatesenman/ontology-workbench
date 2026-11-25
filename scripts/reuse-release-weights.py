"""Reuse only this candidate's rebuildable model copies. Never modify weight bytes.
Before any later builder invocation, run with --detach; a missing output is rebuilt.
"""
from pathlib import Path
import os,sys,json,hashlib
app=Path(__file__).resolve().parents[1]
name='qwen2.5-1.5b-instruct-q4_k_m.gguf'
source=(app/'local-bundle/packaged/models'/name).resolve()
expected='6a1a2eb6d15622bf3c96857206351ba97e1af16c30d7a74ee38970e434e9407e'
def sha(p):
    with p.open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
assert sha(source)==expected
rows=[]
for platform in ['linux-unpacked','win-unpacked']:
    target=app/'release-v8'/platform/'resources/local-inference/models'/name
    if not target.is_file():continue
    assert not target.is_symlink()
    before=target.stat()
    assert sha(target)==expected
    if sys.argv[1:]==['--detach']:
        if before.st_nlink>1:target.unlink()
        rows.append({'platform':platform,'detached':before.st_nlink>1,'outputOnly':True})
    else:
        assert not sys.argv[1:]
        if before.st_ino!=source.stat().st_ino or before.st_dev!=source.stat().st_dev:
            assert before.st_dev==source.stat().st_dev,'Cannot hardlink across filesystems'
            target.unlink();os.link(source,target)
        assert sha(target)==expected
        rows.append({'platform':platform,'sha256':expected,'bytes':target.stat().st_size,'sameInode':target.stat().st_ino==source.stat().st_ino,'nlink':target.stat().st_nlink})
print(json.dumps({'operation':'detach' if sys.argv[1:] else 'reuse','outputs':rows,'beforeNextBuild':'python3 scripts/reuse-release-weights.py --detach'},indent=2))
