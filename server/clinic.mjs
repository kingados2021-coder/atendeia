import {randomUUID} from 'node:crypto';
import {AppError,seal,unseal,digest} from './security.mjs';
import {transaction} from './database.mjs';
import {getConfig} from './config.mjs';
import {parts,dateKey,shiftDay,minutes,localToISO,label} from './time.mjs';

export async function patientFor(db,contact,name=''){
 const h=digest('contact:'+contact),id=randomUUID();
 await db.query('INSERT INTO patients(id,contact_hash,payload) VALUES($1,$2,$3) ON CONFLICT(contact_hash) DO NOTHING',[id,h,seal({contact,name,consent:false,optOut:false,handoff:false,history:[],lastInbound:0,pending:null})]);
 const r=await db.query('SELECT * FROM patients WHERE contact_hash=$1',[h]);return {id:r.rows[0].id,...unseal(r.rows[0].payload)};
}
export async function getPatient(db,id,lock=false){
 const r=await db.query('SELECT * FROM patients WHERE id=$1'+(lock?' FOR UPDATE':''),[id]);
 if(!r.rows.length)throw new AppError('PATIENT_NOT_FOUND','Contato não encontrado.',404);
 return {id,...unseal(r.rows[0].payload)};
}
export async function savePatient(db,p){const {id,...data}=p;await db.query('UPDATE patients SET payload=$2,updated_at=now() WHERE id=$1',[id,seal(data)]);}
export async function updatePatient(db,id,fn){return transaction(db,async c=>{const p=await getPatient(c,id,true);const result=await fn(p,c);await savePatient(c,p);return result??p;});}
export async function addHistory(db,id,role,text){return updatePatient(db,id,p=>{p.history=[...(p.history||[]),{role,content:String(text).slice(0,3000)}].slice(-20);});}
export async function bookings(db,patientId){const r=await db.query('SELECT * FROM appointments WHERE patient_id=$1 ORDER BY starts_at DESC LIMIT 100',[patientId]);return r.rows;}
function assertSlot(c,professionalId,iso,now){
 if(!c.enabled)throw new AppError('CLINIC_PAUSED','O atendimento automático está pausado.',503);
 if(!c.professionals.some(p=>p.id===professionalId))throw new AppError('INVALID_PROFESSIONAL','Selecione um profissional cadastrado.');
 const t=Date.parse(iso);if(!Number.isFinite(t)||t<now+30*60000||t>now+180*86400000)throw new AppError('INVALID_SLOT','Escolha um horário com ao menos 30 minutos de antecedência e até 180 dias.');
 const p=parts(t,c.timezone),day=dateKey(t,c.timezone),weekday=new Date(day+'T12:00:00Z').getUTCDay(),m=Number(p.hour)*60+Number(p.minute);
 if(!c.weekdays.includes(weekday)||m<minutes(c.open)||m+c.durationMinutes>minutes(c.close)||Number(p.second)!==0||(m-minutes(c.open))%c.durationMinutes!==0||t%1000!==0)throw new AppError('OUTSIDE_HOURS','Este horário está fora da grade de atendimento.');
 return {start:new Date(t).toISOString(),end:new Date(t+c.durationMinutes*60000).toISOString()};
}
async function conflict(db,professionalId,start,end,except=null){
 const r=await db.query("SELECT id FROM appointments WHERE professional_id=$1 AND status IN ('confirmed','attended') AND starts_at<$3 AND ends_at>$2 AND ($4::text IS NULL OR id<>$4) LIMIT 1",[professionalId,start,end,except]);return r.rows.length>0;
}
export async function findSlots(db,{fromDate,days=7,professionalId},now=Date.now()){
 const c=await getConfig(db);if(!c.enabled)return [];
 const day=fromDate||dateKey(now,c.timezone);
 if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||!Number.isFinite(Date.parse(day+'T00:00:00Z')))throw new AppError('INVALID_DATE','Informe a data no formato AAAA-MM-DD.');
 const count=Math.max(1,Math.min(Number(days)||7,14)),found=[];
 const professionals=c.professionals.filter(p=>!professionalId||p.id===professionalId);
 for(let d=0;d<count;d++)for(const p of professionals)for(let m=minutes(c.open);m+c.durationMinutes<=minutes(c.close);m+=c.durationMinutes){
  let slot;try{const iso=localToISO(shiftDay(day,d),`${String(Math.floor(m/60)).padStart(2,'0')}:${String(m%60).padStart(2,'0')}`,c.timezone);slot=assertSlot(c,p.id,iso,now);}catch{continue;}
  if(!await conflict(db,p.id,slot.start,slot.end))found.push({professionalId:p.id,professional:p.name,startsAt:slot.start,endsAt:slot.end,label:label(slot.start,c.timezone)});
  if(found.length>=40)return found;
 }
 return found;
}
export async function propose(db,patientId,proposal,now=Date.now()){
 return transaction(db,async c=>{
  const cfg=await getConfig(c),p=await getPatient(c,patientId,true);
  if(!p.consent||p.optOut||p.handoff)throw new AppError('CONSENT_REQUIRED','O atendimento depende da confirmação do cliente.');
  const type=proposal.type;
  if(!['book','reschedule','cancel'].includes(type))throw new AppError('INVALID_ACTION','Ação inválida.');
  let slots=[];
  if(type!=='book'){
   const a=await c.query("SELECT * FROM appointments WHERE id=$1 AND patient_id=$2 AND status IN ('confirmed','no_show')",[proposal.appointmentId,patientId]);
   if(!a.rows.length)throw new AppError('INVALID_APPOINTMENT','Agendamento não encontrado para este cliente.');
   proposal.professionalId=a.rows[0].professional_id;
  }
  if(type!=='cancel'){
   if(!Array.isArray(proposal.starts)||proposal.starts.length<1||proposal.starts.length>20||new Set(proposal.starts).size!==proposal.starts.length||(type==='reschedule'&&proposal.starts.length!==1))throw new AppError('INVALID_SERIES','Escolha de 1 a 20 horários distintos.');
   slots=proposal.starts.map(s=>assertSlot(cfg,proposal.professionalId,s,now));
   for(let i=0;i<slots.length;i++)for(let j=0;j<i;j++)if(slots[i].start<slots[j].end&&slots[i].end>slots[j].start)throw new AppError('OVERLAPPING_SERIES','Há sessões sobrepostas na proposta.');
   for(const s of slots)if(await conflict(c,proposal.professionalId,s.start,s.end,type==='reschedule'?proposal.appointmentId:null))throw new AppError('SLOT_TAKEN','Um dos horários foi ocupado. Consulte novamente a agenda.',409);
  }
  if(cfg.requireReferral&&type==='book'&&!p.referralReceived)throw new AppError('REFERRAL_REQUIRED','Envie uma foto legível do encaminhamento antes do agendamento.');
  const id=randomUUID(),professional=cfg.professionals.find(x=>x.id===proposal.professionalId)?.name||'';
  const summary=type==='cancel'?'Cancelar o agendamento selecionado?':`${type==='reschedule'?'Remarcar':'Agendar'} ${slots.length} sessão(ões) com ${professional}:\n${slots.map(s=>label(s.start,cfg.timezone)).join('\n')}${cfg.priceCents?'\nValor agendado: '+(slots.length*cfg.priceCents/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'}):''}\nConfirme abaixo para reservar.`;
  p.pending={id,type,professionalId:proposal.professionalId,appointmentId:proposal.appointmentId||null,slots,summary,expiresAt:now+10*60000,priceCents:cfg.priceCents};
  await savePatient(c,p);return {proposalId:id,summary,requiresConfirmation:true};
 });
}
export async function confirmProposal(db,patientId,proposalId,now=Date.now()){
 return transaction(db,async c=>{
  // All schedule changes take this same row lock. Recheck every slot inside the transaction.
  await c.query('SELECT id FROM clinic_settings WHERE id=1 FOR UPDATE');
  const cfg=await getConfig(c),p=await getPatient(c,patientId,true),v=p.pending;
  if(p.lastConfirmation?.id===proposalId)return p.lastConfirmation.result;
  if(!v||v.id!==proposalId||v.expiresAt<now)throw new AppError('PROPOSAL_EXPIRED','A confirmação expirou ou já foi usada. Consulte os horários novamente.',409);
  if(!cfg.enabled||p.handoff||p.optOut||!p.consent)throw new AppError('CLINIC_PAUSED','O atendimento automático está pausado.',409);
  if(v.priceCents!==cfg.priceCents)throw new AppError('PRICE_CHANGED','O valor foi atualizado. Solicite uma nova proposta.',409);
  for(const s of v.slots){const current=assertSlot(cfg,v.professionalId,s.start,now);if(current.end!==s.end)throw new AppError('SCHEDULE_CHANGED','A grade foi atualizada. Consulte novamente.',409);if(await conflict(c,v.professionalId,s.start,s.end,v.type==='reschedule'?v.appointmentId:null))throw new AppError('SLOT_TAKEN','Esse horário acabou de ser reservado. Escolha outro.',409);}
  const ids=[];
  if(v.type==='book'){
   const series=randomUUID();
   for(const s of v.slots){const id=randomUUID();await c.query('INSERT INTO appointments(id,patient_id,series_id,professional_id,starts_at,ends_at,price_cents) VALUES($1,$2,$3,$4,$5,$6,$7)',[id,patientId,series,v.professionalId,s.start,s.end,v.priceCents]);ids.push(id);}
  }else{
   const current=await c.query("SELECT id FROM appointments WHERE id=$1 AND patient_id=$2 AND status IN ('confirmed','no_show')",[v.appointmentId,patientId]);
   if(!current.rows.length)throw new AppError('APPOINTMENT_CHANGED','Esse agendamento já foi alterado.',409);
   if(v.type==='cancel')await c.query("UPDATE appointments SET status='cancelled' WHERE id=$1",[v.appointmentId]);
   else await c.query("UPDATE appointments SET starts_at=$2,ends_at=$3,status='confirmed',price_cents=$4 WHERE id=$1",[v.appointmentId,v.slots[0].start,v.slots[0].end,cfg.priceCents]);
   await c.query("UPDATE outbox SET state='cancelled' WHERE appointment_id=$1 AND state IN ('pending','blocked')",[v.appointmentId]);ids.push(v.appointmentId);
  }
  p.pending=null;
  const reply=v.type==='cancel'?'Agendamento cancelado.':`${v.type==='reschedule'?'Remarcação confirmada':'Agendamento confirmado'}:\n${v.slots.map(s=>label(s.start,cfg.timezone)).join('\n')}\n${cfg.name}${cfg.address?' · '+cfg.address:''}`;
  p.lastConfirmation={id:proposalId,result:{reply,appointmentIds:ids}};
  p.history=[...(p.history||[]),{role:'assistant',content:reply}].slice(-20);await savePatient(c,p);
  return {reply,appointmentIds:ids};
 });
}
export async function setAttendance(db,id,status){
 if(!['attended','no_show','cancelled'].includes(status))throw new AppError('INVALID_STATUS','Situação inválida.');
 return transaction(db,async c=>{
  await c.query('SELECT id FROM clinic_settings WHERE id=1 FOR UPDATE');
  const r=await c.query('SELECT * FROM appointments WHERE id=$1 FOR UPDATE',[id]),a=r.rows[0];
  if(!a)throw new AppError('NOT_FOUND','Sessão não encontrada.',404);
  if(a.status===status)return a;
  if(status!=='cancelled'&&new Date(a.starts_at)>new Date())throw new AppError('FUTURE_SESSION','A sessão ainda não começou.');
  if(a.status!=='confirmed')throw new AppError('STATUS_CHANGED','Esta sessão já foi encerrada.',409);
  await c.query('UPDATE appointments SET status=$2 WHERE id=$1',[id,status]);
  await c.query("UPDATE outbox SET state='cancelled' WHERE appointment_id=$1 AND state IN ('pending','blocked')",[id]);
  if(status==='no_show')await enqueue(c,'recovery:'+id, a.patient_id,{kind:'recovery',text:'Sentimos sua falta no horário combinado. Quer consultar um novo horário?'},id);
  return {...a,status};
 });
}
export async function enqueue(db,id,patientId,payload,appointmentId=null,due=new Date()){
 await db.query('INSERT INTO outbox(id,patient_id,appointment_id,payload,due_at) VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING',[id,patientId,appointmentId,seal(payload),due]);
}
export async function dashboard(db){
 const cfg=await getConfig(db),pr=await db.query('SELECT * FROM patients ORDER BY updated_at DESC LIMIT 200'),ar=await db.query('SELECT * FROM appointments WHERE starts_at>now()-interval \'90 days\' ORDER BY starts_at LIMIT 1000'),qr=await db.query("SELECT id,state,error_code,created_at FROM inbox WHERE state IN ('failed','processing') ORDER BY created_at DESC LIMIT 30"),out=await db.query("SELECT id,state,error_code,created_at FROM outbox WHERE state IN ('blocked','uncertain','failed','sending') ORDER BY created_at DESC LIMIT 30");
 return {config:cfg,patients:pr.rows.map(r=>({id:r.id,...unseal(r.payload)})),appointments:ar.rows,inboxIssues:qr.rows,outboxIssues:out.rows};
}
