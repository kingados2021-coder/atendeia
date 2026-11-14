import {AppError} from './security.mjs';
export const defaults={enabled:false,name:'',timezone:'America/Sao_Paulo',address:'',service:'Avaliação',durationMinutes:60,priceCents:0,open:'08:00',close:'18:00',weekdays:[1,2,3,4,5],professionals:[],knowledge:'',requireReferral:false,reminders:false,reminderHours:24,retentionDays:30};
export function validateConfig(v){
 const c={...defaults};
 for(const k of Object.keys(defaults))if(Object.hasOwn(v,k))c[k]=v[k];
 for(const k of ['enabled','requireReferral','reminders'])if(typeof c[k]!=='boolean')throw new AppError('INVALID_CONFIG','Confira as opções da clínica.');
 for(const k of ['name','address','service','knowledge'])if(typeof c[k]!=='string' || c[k].length>(k==='knowledge'?10000:200))throw new AppError('INVALID_CONFIG','Texto de configuração inválido.');
 try{new Intl.DateTimeFormat('pt-BR',{timeZone:c.timezone}).format();}catch{throw new AppError('INVALID_TIMEZONE','Fuso horário inválido.');}
 if(!Number.isInteger(c.durationMinutes)||c.durationMinutes<15||c.durationMinutes>180)throw new AppError('INVALID_DURATION','A duração deve ser de 15 a 180 minutos.');
 if(!Number.isInteger(c.priceCents)||c.priceCents<0||c.priceCents>10000000)throw new AppError('INVALID_PRICE','Valor inválido.');
 if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(c.open)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(c.close)||c.open>=c.close)throw new AppError('INVALID_HOURS','Confira o início e o fim do expediente.');
 if(!Array.isArray(c.weekdays)||!c.weekdays.length||c.weekdays.some(x=>!Number.isInteger(x)||x<0||x>6))throw new AppError('INVALID_DAYS','Selecione os dias de atendimento.');
 if(!Array.isArray(c.professionals)||c.professionals.length>20||c.professionals.some(p=>!p||!/^[a-z0-9_-]{1,40}$/.test(p.id)||typeof p.name!=='string'||!p.name.trim()||p.name.length>100)||new Set(c.professionals.map(p=>p.id)).size!==c.professionals.length)throw new AppError('INVALID_PROFESSIONALS','Confira os profissionais e seus identificadores únicos.');
 if(![1,2,4,12,24,48].includes(c.reminderHours)||![7,15,30,60,90].includes(c.retentionDays))throw new AppError('INVALID_CONFIG','Prazo de lembrete ou retenção inválido.');
 if(c.enabled&&(!c.name.trim()||!c.professionals.length))throw new AppError('INCOMPLETE_CONFIG','Informe o nome da clínica e ao menos um profissional.');
 return c;
}
export async function getConfig(db){const r=await db.query('SELECT data FROM clinic_settings WHERE id=1');return {...defaults,...r.rows[0].data};}
export async function saveConfig(db,data){const c=validateConfig(data);await db.query('UPDATE clinic_settings SET data=$1 WHERE id=1',[JSON.stringify(c)]);return c;}
export function readiness(){return {openai:!!process.env.OPENAI_API_KEY,database:!!process.env.DATABASE_URL,protection:Buffer.from(process.env.ATENDEIA_ENCRYPTION_KEY||'','base64').length===32,admin:(process.env.ATENDEIA_ADMIN_PASSWORD||'').length>=16,whatsapp:!!(process.env.WHATSAPP_ACCESS_TOKEN&&process.env.WHATSAPP_PHONE_NUMBER_ID&&process.env.WHATSAPP_APP_SECRET&&process.env.WHATSAPP_VERIFY_TOKEN),reminderTemplate:!!process.env.WHATSAPP_REMINDER_TEMPLATE,recoveryTemplate:!!process.env.WHATSAPP_RECOVERY_TEMPLATE};}
