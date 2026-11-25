// Launch the actual packaged Electron app in a private Xvfb display/data directory.
// Programmatic startup/IPC smoke, NOT a human visual or Windows acceptance test.
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';
const output = path.resolve(process.argv[2] || '../evidence/desktop-product-v11/electron-launch.json');
const root = await fs.mkdtemp(path.join(os.tmpdir(),'ontology-electron-launch-'));
const executable = path.resolve('release-v11/linux-unpacked/ontology-workbench-desktop');
const env = { ...process.env, XDG_CONFIG_HOME: path.join(root,'config'), XDG_CACHE_HOME: path.join(root,'cache') };
delete env.ELECTRON_RUN_AS_NODE;
const child = spawn('xvfb-run',['-a',executable,'--no-sandbox','--disable-gpu','--remote-debugging-port=0'],{env,stdio:['ignore','pipe','pipe']});
let ws;
let log='';
const finished = new Promise(resolve => child.once('exit',resolve));
const timer = setTimeout(()=>{ child.kill('SIGTERM'); },60000);
try {
  const port = await new Promise((resolve,reject)=>{
    const line = text => { log+=text+'\n'; const match=text.match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)/); if(match)resolve(Number(match[1])); };
    createInterface({input:child.stderr}).on('line',line);
    createInterface({input:child.stdout}).on('line',line);
    child.once('exit',code=>reject(new Error('Electron quit early '+code+' '+log)));
  });
  let target;
  for(let i=0;i<100;i++){
    const targets=await fetch(`http://127.0.0.1:${port}/json`).then(r=>r.json());
    target=targets.find(t=>t.url.startsWith('workbench://app/'));
    if(target)break;
    await new Promise(r=>setTimeout(r,100));
  }
  assert(target,'real workbench window loaded');
  ws=new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r,j)=>{ws.addEventListener('open',r,{once:true});ws.addEventListener('error',j,{once:true});});
  let sequence=0; const pending=new Map();
  ws.addEventListener('message',({data})=>{const m=JSON.parse(data); const job=pending.get(m.id);if(job){pending.delete(m.id);m.error?job.reject(Error(m.error.message)):job.resolve(m.result);}});
  const send=(method,params)=>new Promise((resolve,reject)=>{const id=++sequence;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}));});
  const evaluate=async expression=>{const r=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});assert(!r.exceptionDetails,JSON.stringify(r.exceptionDetails));return r.result.value;};
  for(let i=0;i<100;i++){
    if(await evaluate(`!!document.querySelector('.native-desktop .project-explorer')`))break;
    await new Promise(r=>setTimeout(r,100));
  }
  const report=await evaluate(`(async()=>{
    await document.fonts.ready;
    const health=await window.ontology.execute({kind:'app.health'});
    const initial=await window.ontology.execute({kind:'list'});
    const demo=await window.ontology.execute({kind:'demo'});
    const exportResult=demo.ok?await window.ontology.execute({kind:'export',id:demo.value.project.id}):null;
    const toolbar=[...document.querySelectorAll('.desktop-toolbar button')].find(b=>b.textContent.includes('新建'));
    toolbar.click();
    await new Promise(r=>setTimeout(r,100));
    const box=document.querySelector('[role="dialog"]');
    const cancel=box&&[...box.querySelectorAll('button')].find(b=>b.textContent.includes('取消'));
    const modalOpened=!!box;
    cancel?.click();
    return {
      mode:window.ontology.mode, health, initial, demoOk:demo.ok, exportOk:exportResult?.ok,
      nodeInRenderer:typeof require, processInRenderer:typeof process,
      nativeClass:!!document.querySelector('.native-desktop'),
      rendererMenusHidden:[...document.querySelectorAll('.desktop-menubar > .desktop-menu')].every(el=>getComputedStyle(el).display==='none'),
      modalOpened, font:document.fonts.check('16px "Workbench Codicons"'),
      appVersion:document.querySelector('.dev-caption')?.textContent,
      horizontalOverflow:document.documentElement.scrollWidth>innerWidth,
    };
  })()`);
  assert.equal(report.mode,'desktop'); assert.equal(report.nativeClass,true);
  assert.equal(report.health.ok,true); assert.equal(report.demoOk,true);assert.equal(report.exportOk,true);
  assert.equal(report.nodeInRenderer,'undefined');assert.equal(report.processInRenderer,'undefined');
  assert.equal(report.rendererMenusHidden,true);assert.equal(report.modalOpened,true);assert.equal(report.font,true);
  assert.equal(report.horizontalOverflow,false);
  assert(report.appVersion.includes('0.6.0-dev.1'));
  await fs.writeFile(output,JSON.stringify({status:'passed',kind:'real packaged Linux Electron startup under Xvfb; no human GUI/Windows acceptance',...report},null,2)+'\n');
  console.log('Packaged Electron startup, isolated preload IPC, import-library demo/export, local font and modal: passed');
  void send('Browser.close');
  await Promise.race([finished,new Promise(r=>setTimeout(r,2000))]);
} finally {
  clearTimeout(timer); ws?.close();
  // Only this smoke process group/window is involved, never preview servers.
  child.kill('SIGTERM');
  await Promise.race([finished,new Promise(r=>setTimeout(r,2000))]);
  await fs.writeFile(output+'.log',log);
  await fs.rm(root,{recursive:true,force:true}).catch(()=>{});
}
