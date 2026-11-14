import {AppError} from './security.mjs';
export const minutes=s=>Number(s.slice(0,2))*60+Number(s.slice(3));
export function parts(date,timezone){return Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:timezone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(new Date(date)).filter(x=>x.type!=='literal').map(x=>[x.type,x.value]));}
export function dateKey(date,timezone){const p=parts(date,timezone);return `${p.year}-${p.month}-${p.day}`;}
export function localToISO(day,time,timezone){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||!/^\d{2}:\d{2}$/.test(time))throw new AppError('INVALID_DATE','Data inválida.');
 const target=Date.parse(`${day}T${time}:00Z`);if(!Number.isFinite(target))throw new AppError('INVALID_DATE','Data inválida.');
 let t=target;
 for(let i=0;i<4;i++){const p=parts(t,timezone), represented=Date.parse(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}Z`);t+=target-represented;}
 const p=parts(t,timezone);if(`${p.year}-${p.month}-${p.day}`!==day||`${p.hour}:${p.minute}`!==time)throw new AppError('INVALID_DATE','Este horário não existe no fuso da clínica.');
 return new Date(t).toISOString();
}
export function shiftDay(day,n){return new Date(Date.parse(day+'T12:00:00Z')+n*86400000).toISOString().slice(0,10);}
export function label(iso,tz){return new Intl.DateTimeFormat('pt-BR',{timeZone:tz,weekday:'short',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}).format(new Date(iso));}
