import {getStore} from "@netlify/blobs";
import {authorize,validateKnowledge,KNOWLEDGE_STORE,ACTIVE_KEY,MAX_BYTES} from "../lib/private-knowledge.mjs";
const reply=(data,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
function statusOf(internal){return internal?{installed:true,version:internal.payload?.version,sha256:internal.sha256,bytes:internal.bytes,uploadedAt:internal.uploadedAt}:{installed:false};}
export default async function handler(request) {
  if(!["GET","POST"].includes(request.method))return reply({error:"Método inválido."},405);
  const token=process.env.ATENDEIA_KNOWLEDGE_TOKEN;
  if(!token||token.length<24)return reply({error:"Configure a chave administrativa do conhecimento no Netlify (mínimo 24 caracteres)."},503);
  if(!authorize(request.headers.get("authorization"),token))return reply({error:"Acesso administrativo negado."},401);
  const origin=request.headers.get("origin");
  if(origin && origin!==new URL(request.url).origin)return reply({error:"Origem inválida."},403);
  try{
    const store=getStore({name:KNOWLEDGE_STORE,consistency:"strong"});
    if(request.method==="GET")return reply(statusOf(await store.get(ACTIVE_KEY,{type:"json"})));
    if(!request.headers.get("content-type")?.startsWith("application/json"))return reply({error:"Use JSON."},415);
    if(Number(request.headers.get("content-length")||0)>MAX_BYTES)return reply({error:"Arquivo muito grande."},413);
    const raw=await request.text();
    if(Buffer.byteLength(raw)>MAX_BYTES)return reply({error:"Arquivo muito grande."},413);
    let validated;
    try{validated=validateKnowledge(JSON.parse(raw));}catch(e){return reply({error:"Pacote inválido ou incompleto; use o arquivo integral exportado."},400);}
    const entry={...validated,uploadedAt:new Date().toISOString()};
    await store.setJSON(ACTIVE_KEY,entry);
    return reply(statusOf(entry));
  }catch(e){console.error("Knowledge storage error",e?.name||"Error");return reply({error:"Falha no armazenamento privado."},503);}
}
