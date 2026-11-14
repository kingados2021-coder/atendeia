import {kickWorker} from '../../server/worker.mjs';
export default async()=>{
 if(!process.env.DATABASE_URL||!process.env.ATENDEIA_ENCRYPTION_KEY)return;
 await kickWorker();
};
export const config={schedule:'* * * * *'};
