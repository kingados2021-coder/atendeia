import pg from 'pg';
import {schema} from './schema.mjs';
import {AppError} from './security.mjs';
let pool,ready;
export async function database(){
 if(!process.env.DATABASE_URL)throw new AppError('DATABASE_NOT_CONFIGURED','A agenda aguarda a conexão do banco de dados.',503);
 if(!pool)pool=new pg.Pool({connectionString:process.env.DATABASE_URL,max:2,connectionTimeoutMillis:7000,idleTimeoutMillis:15000});
 if(!ready)ready=pool.query(schema).catch(e=>{ready=null;throw e;});
 await ready;return pool;
}
export async function transaction(db,fn){
 const c=await db.connect();
 try{await c.query('BEGIN');const result=await fn(c);await c.query('COMMIT');return result;}
 catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
}
