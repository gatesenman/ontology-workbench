from pathlib import Path
import urllib.request,hashlib,json,concurrent.futures,tarfile,zipfile,time
root=Path(__file__).resolve().parents[2]/'runtime-sources';bundle=Path(__file__).resolve().parents[1]/'local-bundle';bundle.mkdir(exist_ok=True)
root.mkdir(parents=True,exist_ok=True)
for filename,url in [('qwen-metadata.json','https://huggingface.co/api/models/Qwen/Qwen2.5-1.5B-Instruct-GGUF/revision/91cad51170dc346986eccefdc2dd33a9da36ead9?blobs=true'),('llama-release-pinned.json','https://api.github.com/repos/ggml-org/llama.cpp/releases/tags/b12359')]:
 if not (root/filename).exists():
  with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'Ontology-Workbench-dev-asset-builder'}),timeout=60) as r:(root/filename).write_bytes(r.read(2000000))
q=json.loads((root/'qwen-metadata.json').read_text());f=next(x for x in q['siblings']if x['rfilename'].endswith('q4_k_m.gguf'));release=json.loads((root/'llama-release-pinned.json').read_text())
assert q['sha']=='91cad51170dc346986eccefdc2dd33a9da36ead9' and release['tag_name']=='b12359'
items=[('model.gguf',f"https://huggingface.co/{q['id']}/resolve/{q['sha']}/{f['rfilename']}",f['lfs']['sha256'],f['size'])]
for pattern,dest in [('bin-ubuntu-x64.tar.gz','linux-runtime.tar.gz'),('bin-win-cpu-x64.zip','win-runtime.zip')]:
 a=next(x for x in release['assets']if x['name'].endswith(pattern));items.append((dest,a['browser_download_url'],a['digest'].removeprefix('sha256:'),a['size']))
items.append(('llama-b12359-source.tar.gz','https://codeload.github.com/ggml-org/llama.cpp/tar.gz/refs/tags/b12359','e2eadc0fd06f81abea3b8012584e67bea3b403d91bcd1b3072b656cbcb2fb4bb',38893973))
def get(item):
 name,url,sha,size=item;target=root/name;tmp=target.with_suffix(target.suffix+'.partial');assert size<2_000_000_000
 if not target.exists():
  h=hashlib.sha256();n=0;start=time.monotonic()
  with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'Ontology-Workbench-development'}),timeout=120)as r,tmp.open('wb')as out:
   while b:=r.read(4*1024*1024):
    n+=len(b);assert n<=size;h.update(b);out.write(b)
  assert n==size and h.hexdigest()==sha;tmp.rename(target);print(name,size,sha,round(time.monotonic()-start,2),flush=True)
 else:assert target.stat().st_size==size and hashlib.file_digest(target.open('rb'),'sha256').hexdigest()==sha
 return {'filename':name,'url':url,'sha256':sha,'bytes':size}
with concurrent.futures.ThreadPoolExecutor(max_workers=3)as pool:records=list(pool.map(get,items))
for dest in ['linux-x64','win32-x64']:(bundle/dest).mkdir(exist_ok=True)
with tarfile.open(root/'llama-b12359-source.tar.gz')as tar:tar.extractall(root,filter='data')
with tarfile.open(root/'linux-runtime.tar.gz')as tar:tar.extractall(bundle/'linux-x64',filter='data')
with zipfile.ZipFile(root/'win-runtime.zip')as z:
 for n in z.namelist():assert not Path(n).is_absolute()and'..'not in Path(n).parts
 z.extractall(bundle/'win32-x64')
modeldir=bundle/'models';modeldir.mkdir(exist_ok=True)
# Hardlink our verified public model to avoid wasting space; archive/build copies it normally.
model=modeldir/'qwen2.5-1.5b-instruct-q4_k_m.gguf'
if not model.exists():model.hardlink_to(root/'model.gguf')
for name in ['LICENSE','README.md']:
 u=f"https://huggingface.co/{q['id']}/resolve/{q['sha']}/{name}";(modeldir/name).write_bytes(urllib.request.urlopen(u,timeout=40).read())
(bundle/'downloads.json').write_text(json.dumps({'modelRepository':q['id'],'modelCommit':q['sha'],'runtimeTag':release['tag_name'],'sources':records},indent=2)+'\n')
