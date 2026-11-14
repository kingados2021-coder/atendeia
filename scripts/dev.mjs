import http from 'node:http';
import {readFile,stat} from 'node:fs/promises';
import path from 'node:path';
import admin from '../netlify/functions/admin.mjs';
import whatsapp from '../netlify/functions/whatsapp.mjs';
import chat from '../netlify/functions/chat.js';
const root=path.resolve('dist'),port=Number(process.env.PORT||4173);
const types={'.html':'text/html','.css':'text/css','.js':'text/javascript','.svg':'image/svg+xml'};
http.createServer(async(req,res)=>{
 try{
  const url=new URL(req.url,'http://localhost:'+port),routes={'/api/admin':admin,'/api/whatsapp':whatsapp,'/api/chat':chat};
  if(routes[url.pathname]){
   const chunks=[];for await(const b of req){chunks.push(b);if(chunks.reduce((n,x)=>n+x.length,0)>1000000){res.writeHead(413);res.end();return;}}
   const request=new Request(url,{method:req.method,headers:req.headers,...(['GET','HEAD'].includes(req.method)?{}:{body:Buffer.concat(chunks)})});
   const r=await routes[url.pathname](request,{ip:'127.0.0.1'});res.writeHead(r.status,Object.fromEntries(r.headers));res.end(Buffer.from(await r.arrayBuffer()));return;
  }
  let file=path.resolve(root,'.'+decodeURIComponent(url.pathname));if(!file.startsWith(root+'/')&&file!==root){res.writeHead(403);res.end();return;}
  if((await stat(file)).isDirectory())file=path.join(file,'index.html');const b=await readFile(file);res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream'});res.end(b);
 }catch{res.writeHead(404);res.end('Não encontrado.');}
}).listen(port,'127.0.0.1',()=>console.log('Preview: http://127.0.0.1:'+port));
