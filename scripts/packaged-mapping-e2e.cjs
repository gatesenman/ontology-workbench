// Actual bundled ASAR + actual Qwen generation. Headless functional acceptance, not GUI or Windows.
const path=require('node:path'),fs=require('node:fs/promises'),assert=require('node:assert/strict'),{createRequire}=require('node:module'),{pathToFileURL}=require('node:url');
(async()=>{
 const app=path.resolve(process.argv[2]),out=path.resolve(process.argv[3]);await fs.mkdir(out,{recursive:true});
 const archive=path.join(app,'resources/app.asar'),req=createRequire(path.join(archive,'package.json')),version=req('./package.json').version;
 const {createRuntime}=await import(pathToFileURL(path.join(archive,'dist-node-v10/core/bootstrap.js')).href);
 const {tablesOf,validateModel}=await import(pathToFileURL(path.join(archive,'dist-node-v10/core/model.js')).href);
 const SQL=await req('sql.js')({locateFile:()=>req.resolve('sql.js/dist/sql-wasm.wasm'),useOldExtensionFunctions:false});
 let runtime;const calls=[];const native=global.fetch;global.fetch=async(u,o)=>{assert.equal(new URL(u).hostname,'127.0.0.1');const r=await native(u,o);if(new URL(u).pathname.endsWith('/chat/completions')){const record={request:JSON.parse(o.body),response:await r.clone().json(),status:r.status};assert(!JSON.stringify(record).includes('SYNTHETIC_ROW_NEVER_SEND'));calls.push(record);}return r;};
 const root=path.join(out,'private-test-store'),bundle=path.join(app,'resources/local-inference');
 const start=async()=>{runtime=await createRuntime(root,{version,localBundleDirectory:bundle});};
 const run=async c=>{const r=await runtime.service.execute(c);assert(r.ok,JSON.stringify(r));return r.value;};
 const open=async id=>(await run({kind:'open',id})).project;
 const wait=async f=>{const until=Date.now()+190000;for(;;){const v=await f();if(v)return v;assert(Date.now()<until,'acceptance timeout');await new Promise(r=>setTimeout(r,50));}};
 try{
  await start();assert.equal((await run({kind:'ai.config.get'})).status.mode,'local');
  const db=new SQL.Database();db.run('CREATE TABLE customer(customer_id INTEGER PRIMARY KEY,name TEXT);CREATE TABLE orders(order_id INTEGER PRIMARY KEY,customer_id INTEGER NOT NULL,total REAL,currency TEXT,FOREIGN KEY(customer_id) REFERENCES customer(customer_id));INSERT INTO customer VALUES(1,\'SYNTHETIC_ROW_NEVER_SEND\');INSERT INTO orders VALUES(1,1,12.5,\'CNY\');');
  const bytes=Buffer.from(db.export());db.close();await fs.writeFile(path.join(out,'input.sqlite'),bytes);
  const source=(await run({kind:'import',name:'真实本地AI到跨表语义-合成验收',filename:'local.sqlite',content:bytes.toString('base64')})).project;
  const {plan}=await run({kind:'ai.plan',projectId:source.id,revision:source.revision,tableIds:tablesOf(source.model).map(t=>t.id),instructions:''});
  const {job}=await run({kind:'ai.start',planId:plan.id,consent:true});
  const done=await wait(async()=>{const j=(await run({kind:'ai.job.get',id:job.id})).job;return ['queued','running','cancelling'].includes(j.status)?null:j;});assert.equal(done.status,'succeeded',JSON.stringify(done));
  let p=await open(done.resultProjectId);assert.notEqual(p.id,source.id);assert(p.name.endsWith('AI生成'));const names=p.model.semantic_layer.terms.map(t=>t.name);
  for(const t of p.model.semantic_layer.terms){p=(await run({kind:'edit',id:p.id,revision:p.revision,termId:t.id,name:t.name,description:t.description,attributes:t.columns_attributes.map(({id,name,description},i)=>({id,name:i===0?name+'（人工确认）':name,description})),reviewed:true})).project;}
  assert.equal(p.reviewedTermIds.length,2);
  p=(await run({kind:'mapping.start',id:p.id,revision:p.revision})).project;
  p=await wait(async()=>{const q=(await run({kind:'mapping.get',id:p.id})).project;return q.mapping.job.status==='running'?null:q;});assert.equal(p.mapping.job.status,'completed');
  const decisions=p.mapping.proposals.filter(q=>q.kind==='concept').concat(p.mapping.proposals.filter(q=>q.kind==='relation'));
  for(const q of decisions)p=(await run({kind:'mapping.decide',id:p.id,revision:p.revision,proposalId:q.id,decision:'accept',confirmUnverified:true})).project;
  assert.equal(p.model.semantic_layer.concepts.length,2);assert.equal(p.model.semantic_layer.semantic_fks.length,1);
  const relation=p.mapping.proposals.find(q=>q.kind==='relation');assert(relation);
  const preview=await run({kind:'mapping.preview',id:p.id,proposalId:relation.id});assert.equal(preview.executed,false);assert(preview.sql.includes('JOIN'));
  const yaml=await run({kind:'export',id:p.id});await fs.writeFile(path.join(out,'real-ai-reviewed-mapping.yaml'),yaml.text);
  const backup=await run({kind:'project.backup',id:p.id});await fs.writeFile(path.join(out,'real-ai-reviewed-mapping.owproject'),backup.text);
  validateModel(p.model);const final=structuredClone(p);await runtime.shutdown();await start();
  const reopened=await open(final.id);assert.deepEqual(reopened,final);
  const nativeCopy=(await run({kind:'import',name:'原生YAML再导入',filename:'mapping.yaml',content:Buffer.from(yaml.text).toString('base64')})).project;assert.deepEqual(nativeCopy.model,final.model);assert.equal(nativeCopy.reviewedTermIds.length,0);
  const fullCopy=(await run({kind:'import',name:'工作台完整备份再导入',filename:'mapping.owproject',content:Buffer.from(backup.text).toString('base64')})).project;assert.notEqual(fullCopy.id,final.id);assert.deepEqual(fullCopy.mapping,final.mapping);assert.deepEqual(fullCopy.reviewedTermIds,final.reviewedTermIds);assert.deepEqual((await open(source.id)).model,source.model);
  await fs.writeFile(path.join(out,'model-protocol.json'),JSON.stringify(calls,null,2));
  const report={status:'passed',version,model:'Qwen2.5-1.5B-Instruct Q4_K_M',modelSha256:'6a1a2eb6d15622bf3c96857206351ba97e1af16c30d7a74ee38970e434e9407e',actualModelResponses:calls.length,modelTerms:names,concepts:final.model.semantic_layer.concepts.length,semanticFKs:final.model.semantic_layer.semantic_fks.length,reviewedTerms:final.reviewedTermIds.length,historyEvents:final.mapping.history.length,queryPlanExecuted:preview.executed,sourceUnchanged:true,reopenExact:true,nativeRoundtripExact:true,backupReviewHistoryRoundtripExact:true,noRowSent:true,network:'main fetch restricted to loopback; no cloud key or fixture',gui:false,nativeWindows:false,projectId:final.id};
  await fs.writeFile(path.join(out,'result.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report,null,2));
 }finally{await runtime?.shutdown();global.fetch=native;}
})().catch(e=>{console.error(String(e));process.exitCode=1;});
