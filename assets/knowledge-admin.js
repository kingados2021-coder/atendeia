const el=id=>document.getElementById(id);
const msg=text=>el("status").textContent=text;
const endpoint="/.netlify/functions/knowledge";
function token(){const x=el("token").value.trim();if(x.length<24)throw Error("Use uma chave administrativa com pelo menos 24 caracteres.");return x;}
function show(data){if(!data.installed){msg("Nenhum pacote integral instalado. A versão resumida continua ativa.");return;}msg("Base integral ativa: "+data.version+"\nTamanho: "+data.bytes+" bytes\nInstalada em: "+data.uploadedAt+"\nIdentificador SHA-256: "+data.sha256);}
async function call(method,body){const response=await fetch(endpoint,{method,headers:{Authorization:"Bearer "+token(),...(body?{"Content-Type":"application/json"}:{})},...(body?{body}:{})});const data=await response.json();if(!response.ok)throw Error(data.error||"Falha ao conectar.");show(data);}
el("generate").onclick=()=>{const bytes=crypto.getRandomValues(new Uint8Array(32));el("token").value=Array.from(bytes,v=>v.toString(16).padStart(2,"0")).join("");msg("Chave gerada neste dispositivo. Copie e guarde em segurança; cadastre-a como variável secreta no Netlify antes de instalar.");};
el("copy").onclick=async()=>{try{await navigator.clipboard.writeText(token());msg("Chave copiada. Cole apenas no Netlify ou no seu gerenciador de senhas.");}catch(e){msg(e.message);}};
el("verify").onclick=async()=>{try{await call("GET");}catch(e){msg(e.message);}};
el("form").onsubmit=async e=>{e.preventDefault();const b=el("install");b.disabled=true;try{const file=el("file").files[0];if(!file||file.size>220000)throw Error("Selecione o arquivo integral válido de até 220 KB.");const content=await file.text();const data=JSON.parse(content);if(data.format!=="atendeia-full-skill-v1")throw Error("Arquivo não reconhecido.");if(!confirm("Instalar este pacote privado e substituir a versão integral ativa?"))return;msg("Instalando...");await call("POST",content);}catch(err){msg(err.message);}finally{b.disabled=false;}};
