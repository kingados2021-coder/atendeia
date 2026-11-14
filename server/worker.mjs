import {randomUUID} from 'node:crypto';
import {transaction} from './database.mjs';
import {seal,unseal,AppError,workerToken} from './security.mjs';
import {getConfig} from './config.mjs';
import {patientFor,getPatient,updatePatient,enqueue} from './clinic.mjs';
import {runAgent} from './agent.mjs';
import {sendWhatsApp,messagePayload} from './providers.mjs';
import {label} from './time.mjs';

export async function consume(db,id,limit,seconds=86400){
 const r=await db.query(`INSERT INTO access_attempts(id,count,expires_at) VALUES($1,1,now()+($3::text||' seconds')::interval)
 ON CONFLICT(id) DO UPDATE SET count=CASE WHEN access_attempts.expires_at<=now() THEN 1 ELSE access_attempts.count+1 END,
 expires_at=CASE WHEN access_attempts.expires_at<=now() THEN now()+($3::text||' seconds')::interval ELSE access_attempts.expires_at END
 WHERE access_attempts.count<$2 OR access_attempts.expires_at<=now() RETURNING count`,[id,limit,seconds]);
 return r.rows.length>0;
}
export async function receiveWebhook(db,body){
 let count=0;
 for(const entry of body.entry||[])for(const change of entry.changes||[]){
  const v=change.value;if(change.field!=='messages'||v?.metadata?.phone_number_id!==process.env.WHATSAPP_PHONE_NUMBER_ID)continue;
  for(const status of v.statuses||[]){
   if(typeof status.id!=='string')continue;
   if(status.status==='failed')await db.query("UPDATE outbox SET state='failed',error_code=$2 WHERE provider_id=$1",[status.id,'META_'+String(status.errors?.[0]?.code||'DELIVERY_FAILED').slice(0,40)]);
   else if(['delivered','read'].includes(status.status))await db.query("UPDATE outbox SET state='delivered',error_code=NULL WHERE provider_id=$1 AND state IN ('sent','sending')",[status.id]);
  }
  for(const msg of (v.messages||[]).slice(0,100)){
   const contact=msg.from_user_id||msg.from;
   if(typeof contact!=='string'||contact.length>128||typeof msg.id!=='string'||msg.id.length>250||!Number.isFinite(Number(msg.timestamp)))continue;
   const profile=(v.contacts||[]).find(c=>c.user_id===contact||c.wa_id===contact);
   const data={contact,name:profile?.profile?.name?.slice(0,100)||'',message:msg};
   const r=await db.query('INSERT INTO inbox(id,payload) VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING id',[msg.id,seal(data)]);count+=r.rows.length;
  }
 }
 return count;
}
export async function kickWorker(){
 if(!process.env.URL)return false;
 const u=new URL(process.env.URL);if(u.protocol!=='https:')return false;
 const r=await fetch(new URL('/.netlify/functions/clinic-worker-background',u),{method:'POST',headers:{'x-worker-token':workerToken()},signal:AbortSignal.timeout(5000),redirect:'error'});
 return r.status===202;
}
export async function makeReminders(db,now=Date.now()){
 const cfg=await getConfig(db);if(!cfg.enabled||!cfg.reminders)return;
 const r=await db.query("SELECT * FROM appointments WHERE status='confirmed' AND starts_at>$1 AND starts_at<=$2",[new Date(now),new Date(now+cfg.reminderHours*3600000)]);
 for(const a of r.rows)await enqueue(db,'reminder:'+a.id+':'+new Date(a.starts_at).toISOString(),a.patient_id,{kind:'reminder',text:`Lembrete: você tem um horário em ${label(a.starts_at,cfg.timezone)} na ${cfg.name}. Se precisar remarcar, responda esta mensagem.`},a.id);
}
export async function sendQueued(db,{send=sendWhatsApp}={}){
 const rows=await db.query("SELECT * FROM outbox WHERE state='pending' AND due_at<=now() ORDER BY created_at LIMIT 30");
 for(const r of rows.rows){
  const p=await getPatient(db,r.patient_id),payload=unseal(r.payload);
  if(p.contact.startsWith('panel:')){await db.query("UPDATE outbox SET state='cancelled' WHERE id=$1",[r.id]);continue;}
  const cfg=await getConfig(db);
  if(!cfg.enabled)return;
  if(r.appointment_id){
   const a=(await db.query('SELECT * FROM appointments WHERE id=$1',[r.appointment_id])).rows[0];
   if(!a||(payload.kind==='reminder'&&(a.status!=='confirmed'||new Date(a.starts_at)<new Date()))||(payload.kind==='recovery'&&a.status!=='no_show')){await db.query("UPDATE outbox SET state='cancelled' WHERE id=$1",[r.id]);continue;}
  }
  if((p.optOut&&!payload.optOutAcknowledgement)||(p.handoff&&!['operator','handoff'].includes(payload.kind)&&!payload.optOutAcknowledgement&&!payload.consentAcknowledgement)){
   await db.query("UPDATE outbox SET state='cancelled' WHERE id=$1",[r.id]);continue;
  }
  try{messagePayload(p.contact,payload,p);}catch(e){await db.query("UPDATE outbox SET state='blocked',error_code=$2 WHERE id=$1",[r.id,e.code||'TEMPLATE_REQUIRED']);continue;}
  const claim=await db.query("UPDATE outbox SET state='sending' WHERE id=$1 AND state='pending' RETURNING id",[r.id]);if(!claim.rows.length)continue;
  try{
   const sent=await send(p.contact,payload,p);
   await db.query('UPDATE outbox SET state=$2,provider_id=$3,error_code=NULL WHERE id=$1',[r.id,sent.skipped?'cancelled':'sent',sent.id||null]);
  }catch(e){
   // Never blindly resend after timeout/network failure: provider may already have accepted it.
   const code=e instanceof AppError?e.code:'SEND_UNKNOWN';
   const state=/^PROVIDER_4\d\d$/.test(code)||code.endsWith('NOT_CONFIGURED')?'failed':'uncertain';
   await db.query('UPDATE outbox SET state=$2,error_code=$3 WHERE id=$1',[r.id,state,code]);
  }
 }
}
export async function runWorker(db,{agent=runAgent,send=sendWhatsApp,maxJobs=20}={}){
 const token=randomUUID();
 const lock=await db.query("UPDATE worker_lock SET token=$1,until_at=now()+interval '15 minutes' WHERE id=1 AND (until_at IS NULL OR until_at<now()) RETURNING id",[token]);
 if(!lock.rows.length)return {busy:true};
 let processed=0;
 try{
  const cfg=await getConfig(db);if(!cfg.enabled)return {paused:true};
  await db.query("UPDATE inbox SET state='pending' WHERE state='processing' AND attempts<3");
  await db.query("UPDATE inbox SET state='failed',error_code='INTERRUPTED' WHERE state='processing' AND attempts>=3");
  await db.query("UPDATE outbox SET state='uncertain',error_code='SEND_INTERRUPTED' WHERE state='sending'");
  for(let i=0;i<maxJobs;i++){
   const r=await transaction(db,async c=>{
    const s=await c.query("SELECT * FROM inbox WHERE state='pending' ORDER BY created_at,id FOR UPDATE SKIP LOCKED LIMIT 1");
    if(!s.rows.length)return null;await c.query("UPDATE inbox SET state='processing',attempts=attempts+1 WHERE id=$1",[s.rows[0].id]);return s.rows[0];
   });if(!r)break;
   let p;
   try{
    const data=unseal(r.payload);p=await patientFor(db,data.contact,data.name);
    await updatePatient(db,p.id,x=>{x.lastInbound=Math.max(x.lastInbound||0,Math.min(Date.now(),Number(data.message.timestamp)*1000));});
    const existing=await db.query('SELECT id FROM outbox WHERE id=$1',['reply:'+r.id]);
    if(!existing.rows.length){
     if(!await consume(db,'patient:'+p.id,50)||!await consume(db,'clinic-global',500))throw new AppError('USAGE_LIMIT','A equipe continuará este atendimento.');
     let reply;
     try{reply=await agent(db,p.id,data.message);}catch(e){if(e instanceof AppError&&e.status<500)reply={text:e.message};else throw e;}
     if(!reply.silent)await enqueue(db,'reply:'+r.id,p.id,reply);
    }
    await db.query("UPDATE inbox SET state='done',error_code=NULL WHERE id=$1",[r.id]);processed++;
   }catch(e){
    await db.query("UPDATE inbox SET state='failed',error_code=$2 WHERE id=$1",[r.id,e instanceof AppError?e.code:'PROCESSING_FAILED']);
    if(p){await updatePatient(db,p.id,x=>{x.handoff=true;x.handoffReason='Falha no processamento; equipe precisa acompanhar';});await enqueue(db,'failure:'+r.id,p.id,{text:'Não consegui concluir agora. Encaminhei sua solicitação para a equipe.',kind:'handoff',consentAcknowledgement:true});}
   }
   await sendQueued(db,{send});
  }
  await makeReminders(db);await sendQueued(db,{send});
  await db.query("DELETE FROM inbox WHERE created_at<now()-interval '1 day' AND state='done'");
  await db.query("DELETE FROM outbox WHERE created_at<now()-($1::text||' days')::interval AND state IN ('sent','delivered','cancelled')",[cfg.retentionDays]);
  await db.query('DELETE FROM access_attempts WHERE expires_at<now()');
  const stale=await db.query("SELECT id FROM patients WHERE updated_at<now()-($1::text||' days')::interval",[cfg.retentionDays]);
  for(const r of stale.rows)await updatePatient(db,r.id,x=>{x.history=[];x.referral=null;x.referralReceived=false;x.pending=null;});
  return {processed};
 }finally{await db.query('UPDATE worker_lock SET until_at=NULL,token=NULL WHERE id=1 AND token=$1',[token]);}
}
