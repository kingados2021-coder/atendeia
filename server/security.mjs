import {createCipheriv,createDecipheriv,randomBytes,createHmac,timingSafeEqual} from 'node:crypto';

export class AppError extends Error {
 constructor(code, message, status=400){super(message);this.code=code;this.status=status;}
}
export function equal(a,b){
 const x=Buffer.from(String(a||'')),y=Buffer.from(String(b||''));
 return x.length===y.length && x.length>0 && timingSafeEqual(x,y);
}
function key(){
 const k=Buffer.from(process.env.ATENDEIA_ENCRYPTION_KEY||'','base64');
 if(k.length!==32)throw new AppError('ENCRYPTION_NOT_CONFIGURED','Configure a proteção de dados no servidor.',503);
 return k;
}
export function seal(data){
 const iv=randomBytes(12), c=createCipheriv('aes-256-gcm',key(),iv);
 const body=Buffer.concat([c.update(JSON.stringify(data),'utf8'),c.final()]);
 return [iv,c.getAuthTag(),body].map(x=>x.toString('base64url')).join('.');
}
export function unseal(s){
 const [iv,tag,body]=s.split('.').map(x=>Buffer.from(x,'base64url'));
 const c=createDecipheriv('aes-256-gcm',key(),iv);c.setAuthTag(tag);
 return JSON.parse(Buffer.concat([c.update(body),c.final()]).toString('utf8'));
}
export function digest(s){return createHmac('sha256',key()).update(s).digest('hex');}
export function verifyMeta(body,signature){
 const secret=process.env.WHATSAPP_APP_SECRET;
 return !!secret && equal(signature,'sha256='+createHmac('sha256',secret).update(body).digest('hex'));
}
export function workerToken(){return digest('atendeia-worker-v1');}
export function sessionCookie(){
 const expires=Date.now()+8*60*60*1000;
 const v=expires+'.'+digest('admin:'+expires+':'+process.env.ATENDEIA_ADMIN_PASSWORD);
 return `atendeia_session=${v}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=28800`;
}
export function authorized(request){
 if(!process.env.ATENDEIA_ADMIN_PASSWORD || process.env.ATENDEIA_ADMIN_PASSWORD.length<16)return false;
 const val=request.headers.get('cookie')?.split(';').map(x=>x.trim()).find(x=>x.startsWith('atendeia_session='))?.split('=')[1];
 if(!val)return false;
 const [expires,mac]=val.split('.');
 return Number(expires)>Date.now() && Number(expires)<Date.now()+9*60*60*1000 && equal(mac,digest('admin:'+expires+':'+process.env.ATENDEIA_ADMIN_PASSWORD));
}
export function sameOrigin(request){
 const origin=request.headers.get('origin');
 return !origin || origin===new URL(request.url).origin;
}
export async function bodyText(request,max=256000){
 if(Number(request.headers.get('content-length'))>max)throw new AppError('TOO_LARGE','Arquivo ou mensagem muito grande.',413);
 const reader=request.body?.getReader();if(!reader)return '';
 const chunks=[];let n=0;
 while(true){const {value,done}=await reader.read();if(done)break;n+=value.byteLength;if(n>max){await reader.cancel();throw new AppError('TOO_LARGE','Arquivo ou mensagem muito grande.',413);}chunks.push(Buffer.from(value));}
 return Buffer.concat(chunks).toString('utf8');
}
export function json(data,status=200,headers={}){return new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...headers}});}
export function fail(e){return json({error:e instanceof AppError?e.message:'Serviço temporariamente indisponível.',code:e instanceof AppError?e.code:'UNAVAILABLE'},e instanceof AppError?e.status:503);}
