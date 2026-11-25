// Terminates only this test process after its own durable running marker is saved.
import {ProjectStore} from '../dist-node-v10/core/store.js';
import {DesktopService} from '../dist-node-v10/core/service.js';
const store=new ProjectStore(process.argv[2]);await store.init();const s=new DesktopService(store);
await s.mappings.init();const p=await store.open(process.argv[3]);const r=await s.execute({kind:'mapping.start',id:p.id,revision:p.revision});if(!r.ok)throw Error(r.message);
process.kill(process.pid,'SIGKILL');
