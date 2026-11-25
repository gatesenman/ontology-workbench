import * as asar from '@electron/asar';
import { promises as fs, createReadStream } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import assert from 'node:assert/strict';
const app=path.resolve(process.argv[2] || 'release-v11/win-unpacked');
const archive=path.join(app,'resources/app.asar');
// @electron/asar resolves archive paths with the platform separator (backslash on Windows).
const ex=(file)=>asar.extractFile(archive,file.split(/[\\/]/).join(path.sep));
const pkg=JSON.parse(await fs.readFile('package.json','utf8'));
const metadata=JSON.parse(ex('package.json'));
assert.equal(metadata.version,pkg.version);assert.equal(metadata.main,pkg.main);
let count=0;
async function verifyTree(dir){
  for(const entry of await fs.readdir(dir,{withFileTypes:true})){
    const file=path.join(dir,entry.name);
    if(entry.isDirectory())await verifyTree(file);
    else {assert.deepEqual(ex(file),await fs.readFile(file),file);count++;}
  }
}
await verifyTree('dist-node-v10');await verifyTree('dist-v10');await verifyTree('resources');
const names=asar.listPackage(archive).map(n=>n.replaceAll('\\','/'));
assert(!names.some(n=>/\/\.preview-data|\/\.env$|^\/tests\/|^\/scripts\//.test(n)));
const main=ex(metadata.main).toString();
for(const needle of ['sandbox: true','contextIsolation: true','nodeIntegration: false','applicationMenu','restoreWindowState'])assert(main.includes(needle),needle);
assert(ex('dist-node-v10/electron/preload.cjs').toString().includes('onDesktopAction'));
assert(ex('node_modules/sql.js/dist/sql-wasm.wasm').subarray(0,4).equals(Buffer.from([0,97,115,109])));
const font=names.find(n=>/\/codicon-.*\.ttf$/.test(n));assert(font);
assert.deepEqual(ex(font.slice(1)),await fs.readFile('src/renderer/assets/codicon.ttf'));
const manifest=JSON.parse(ex('resources/local-model/manifest.json'));
const platform=app.includes('win-unpacked')?'win32-x64':'linux-x64';
async function hash(file){const h=createHash('sha256');for await(const b of createReadStream(file))h.update(b);return h.digest('hex');}
for(const entry of [manifest.model,...manifest.platforms[platform].files]){
  const file=path.join(app,'resources/local-inference',entry.path);
  assert.equal((await fs.stat(file)).size,entry.bytes,file);assert.equal(await hash(file),entry.sha256,file);
}
for(const name of await fs.readdir('user-guide'))assert.deepEqual(await fs.readFile(path.join(app,'resources/使用指南',name)),await fs.readFile(path.join('user-guide',name)));
console.log(JSON.stringify({status:'passed',version:metadata.version,platform,coreRendererResourcesByteMatched:count,isolatedPreloadAndNativeMenu:true,sqliteWasm:true,localCodicons:true,modelAndEngineHashesMatchManifest:true,modelSha256:manifest.model.sha256,previewDataExcluded:true,archiveSha256:await hash(archive),nativeWindows:false},null,2));
