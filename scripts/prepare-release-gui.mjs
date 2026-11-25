// New independent store, restoring only our own real-model synthetic acceptance backup.
import fs from 'node:fs/promises';import path from 'node:path';import assert from 'node:assert/strict';
import {createPreviewRuntime} from '../dist-node-v10/preview/runtime.js';
const evidence=path.resolve('../evidence/final-acceptance-audit/hotfix-dev3-gui'),input=path.resolve('../evidence/release-candidate-v8/real-packaged-e2e/real-ai-reviewed-mapping.owproject');
await fs.mkdir(evidence,{recursive:true});
const metadata=JSON.parse(await fs.readFile(new URL('../package.json',import.meta.url),'utf8'));
const bytes=await fs.readFile(input),directory=path.resolve('.preview-data-v8');
const runtime=await createPreviewRuntime(directory,{version:metadata.version,localBundleDirectory:path.resolve('local-bundle/packaged')});
try{
 const result=await runtime.service.execute({kind:'import',name:'商务验收-真实本地模型完整恢复',filename:'synthetic-reviewed.owproject',content:bytes.toString('base64')});assert(result.ok,JSON.stringify(result));assert.equal(result.value.kind,'project');
 const p=result.value.project;assert.equal(p.model.semantic_layer.concepts.length,2);assert.equal(p.model.semantic_layer.semantic_fks.length,1);assert.equal(p.reviewedTermIds.length,2);assert(p.mapping.history.length>0);
 const file=path.join(evidence,'GUI-合成已审核-可恢复.owproject');await fs.copyFile(input,file);
 const report={url:`http://127.0.0.1:4328/#project=${p.id}&view=delivery`,relationUrl:`http://127.0.0.1:4328/#project=${p.id}&view=relations`,projectId:p.id,backup:file,expected:{tables:2,terms:2,reviewedTerms:2,pendingTerms:0,concepts:2,semanticFKs:1,pendingProposals:0,historyEvents:p.mapping.history.length},restoration:'Use 导出交付 → 导入 / 恢复备份; choose GUI backup, use a different name, consent to local parse. New project ID, same model/reviews/history; original remains.',source:'Synthetic SQLite schema; actual Qwen outputs; automated edit/review/acceptance commands, not user data or GUI review claim',desktop:path.resolve('release-v8/linux-unpacked/ontology-workbench-desktop'),nativeWindows:false};
 await fs.writeFile(path.join(evidence,'gui-handoff.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report,null,2));
}finally{await runtime.shutdown();}
