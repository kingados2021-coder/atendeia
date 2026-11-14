import {database} from '../../server/database.mjs';
import {equal,workerToken} from '../../server/security.mjs';
import {runWorker} from '../../server/worker.mjs';
export default async request=>{
 if(request.method!=='POST'||!process.env.DATABASE_URL||!process.env.ATENDEIA_ENCRYPTION_KEY)return;
 if(!equal(request.headers.get('x-worker-token'),workerToken()))return;
 await runWorker(await database());
};
export const config={background:true};
