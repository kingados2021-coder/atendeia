import {database} from '../../server/database.mjs';
import {verifyMeta,equal,bodyText,json,fail,AppError} from '../../server/security.mjs';
import {receiveWebhook,kickWorker} from '../../server/worker.mjs';
export default async request=>{
 try{
  const u=new URL(request.url);
  if(request.method==='GET'){
   if(u.searchParams.get('hub.mode')==='subscribe'&&process.env.WHATSAPP_VERIFY_TOKEN&&equal(u.searchParams.get('hub.verify_token'),process.env.WHATSAPP_VERIFY_TOKEN))return new Response(u.searchParams.get('hub.challenge')||'',{headers:{'Cache-Control':'no-store'}});
   return json({error:'Verificação recusada.'},403);
  }
  if(request.method!=='POST')return json({error:'Método não permitido.'},405);
  const raw=await bodyText(request);
  if(!verifyMeta(raw,request.headers.get('x-hub-signature-256')))return json({error:'Assinatura inválida.'},401);
  let body;try{body=JSON.parse(raw);}catch{throw new AppError('INVALID_JSON','JSON inválido.');}
  if(body.object!=='whatsapp_business_account')return json({received:true});
  await receiveWebhook(await database(),body);
  // A durable inbox is already committed. The scheduled trigger recovers failed dispatches.
  try{await kickWorker();}catch{}
  return json({received:true});
 }catch(e){return fail(e);}
};
