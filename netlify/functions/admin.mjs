import {randomUUID} from 'node:crypto';
import {database} from '../../server/database.mjs';
import {readiness,getConfig,saveConfig} from '../../server/config.mjs';
import {authorized,sameOrigin,bodyText,equal,sessionCookie,json,fail,AppError,digest} from '../../server/security.mjs';
import {dashboard,setAttendance,updatePatient,patientFor,enqueue} from '../../server/clinic.mjs';
import {consume,kickWorker} from '../../server/worker.mjs';
import {runAgent} from '../../server/agent.mjs';
export default async (request,context)=>{
 try{
  const action=new URL(request.url).searchParams.get('action');
  if(request.method==='GET'&&action==='health')return json({version:'2.0.0',adminConfigured:readiness().admin});
  if(!['GET','POST'].includes(request.method))return json({error:'Método não permitido.'},405);
  if(!sameOrigin(request))return json({error:'Origem inválida.'},403);
  let data={};
  if(request.method==='POST'){try{data=JSON.parse(await bodyText(request,32000));}catch(e){if(e instanceof AppError)throw e;throw new AppError('INVALID_JSON','Solicitação inválida.');}}
  if(data.action==='login'){
   if(!readiness().admin||!readiness().database||!readiness().protection)throw new AppError('SETUP_REQUIRED','A configuração inicial do painel aguarda as credenciais do servidor.',503);
   const db=await database(),ip=context.ip;
   if(!ip||!await consume(db,'login:'+digest(ip),10,900))throw new AppError('LOGIN_LIMIT','Aguarde 15 minutos antes de tentar novamente.',429);
   if(!equal(data.password,process.env.ATENDEIA_ADMIN_PASSWORD))throw new AppError('UNAUTHORIZED','Senha incorreta.',401);
   return json({ok:true},200,{'Set-Cookie':sessionCookie()});
  }
  if(!authorized(request))return json({error:'Entre para acessar o painel.',code:'UNAUTHORIZED'},401);
  if(data.action==='logout')return json({ok:true},200,{'Set-Cookie':'atendeia_session=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0'});
  const db=await database();
  if(request.method==='GET')return json({...await dashboard(db),integrations:readiness()});
  if(data.action==='config')return json({config:await saveConfig(db,data.config)});
  if(data.action==='attendance')return json({appointment:await setAttendance(db,data.id,data.status)});
  if(data.action==='handoff'){
   if(typeof data.paused!=='boolean')throw new AppError('INVALID_VALUE','Opção inválida.');
   await updatePatient(db,data.id,p=>{p.handoff=data.paused;p.pending=null;});return json({ok:true});
  }
  if(data.action==='reply'){
   if(typeof data.text!=='string'||!data.text.trim()||data.text.length>3000)throw new AppError('INVALID_MESSAGE','Digite uma mensagem de até 3.000 caracteres.');
   await updatePatient(db,data.id,p=>{if(p.optOut)throw new AppError('OPTED_OUT','O cliente desativou mensagens automáticas.');p.handoff=true;p.history=[...(p.history||[]),{role:'assistant',content:data.text}].slice(-20);});
   await enqueue(db,'operator:'+randomUUID(),data.id,{kind:'operator',text:data.text,consentAcknowledgement:true});
   try{await kickWorker();}catch{}return json({queued:true});
  }
  if(data.action==='test'){
   if(!await consume(db,'owner-test',100))throw new AppError('USAGE_LIMIT','Limite diário de testes alcançado.',429);
   const p=await patientFor(db,'panel:owner','Teste do administrador');await updatePatient(db,p.id,x=>{x.consent=true;x.lastInbound=Date.now();});
   const reply=await runAgent(db,p.id,{type:data.button?'interactive':'text',text:{body:String(data.text||'').slice(0,2000)},interactive:{button_reply:{id:data.button||''}}});return json({reply});
  }
  if(data.action==='retry_message'){
   // An operator explicitly reviews uncertain deliveries before making this choice.
   const r=await db.query("UPDATE outbox SET state='pending',error_code=NULL WHERE id=$1 AND state IN ('failed','blocked','uncertain') RETURNING id",[data.id]);
   if(!r.rows.length)throw new AppError('NOT_RETRYABLE','Mensagem não disponível para reenvio.');
   try{await kickWorker();}catch{}return json({queued:true});
  }
  if(data.action==='clear_history'){
   await updatePatient(db,data.id,p=>{p.history=[];p.referral=null;p.referralReceived=false;p.pending=null;});return json({ok:true});
  }
  throw new AppError('UNKNOWN_ACTION','Ação desconhecida.');
 }catch(e){return fail(e);}
};
