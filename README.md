# AtendeIA — Bella para clínicas

A Bella comercial original continua em `/` e `/api/chat`, com o limite existente de 10 mensagens por visitante em 24 horas. Esta versão acrescenta o fluxo de atendimento do vídeo de referência: áudio, foto de encaminhamento, agenda por profissional, reserva de uma série de sessões, lembretes e remarcação após falta.

## Entregas

| Área | Caminho | Comportamento |
|---|---|---|
| Site comercial | `/` | Demonstração da consultora Bella original preservada |
| Experiência interativa | `/experimente/` | Roteiro com dados fictícios, sem consumir API ou enviar mensagens |
| Painel protegido | `/painel/` | Agenda, presenças, faltas, conversas, atendimento humano e configuração |
| WhatsApp | `/api/whatsapp` | Verificação Meta, assinatura HMAC, fila persistente e deduplicação |
| Processamento | `clinic-worker-background` | IA, ferramentas de agenda, transcrição e leitura de fotos |
| Agendador | `clinic-schedule` | Aciona o processamento a cada minuto quando configurado |

**Estado de ativação:** código implementado e testado localmente com PostgreSQL embarcado (PGlite) e APIs externas simuladas. A conta Meta, número WhatsApp, banco de produção, senha do painel e chave de proteção precisam estar configurados. Nenhuma dessas conexões é criada pelo código. O acesso ao Netlify e ao site existente exigiu autenticação durante a implementação; publicação em produção e troca de mensagens reais não foram verificadas. `Configurado` no painel indica presença de variável, não um teste bem-sucedido do provedor.

## Configuração de produção

1. Preserve a `OPENAI_API_KEY` e o `ATENDEIA_VISITOR_SALT` já existentes no Netlify. Não coloque chaves em arquivos públicos, no repositório ou no chat.
2. Conecte uma instância PostgreSQL da clínica com `DATABASE_URL`, seguindo a configuração TLS verificada do provedor. As tabelas próprias são criadas de forma aditiva na primeira conexão; não há importação de agendas externas. Use uma base separada por clínica.
3. Defina `ATENDEIA_ADMIN_PASSWORD` (senha única e forte, mínimo 16 caracteres) e `ATENDEIA_ENCRYPTION_KEY` (32 bytes aleatórios em base64) nas variáveis secretas do Netlify. Guarde a chave de criptografia em local seguro: trocá-la sem uma migração torna os registros anteriores ilegíveis.
4. Configure `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_APP_SECRET` e `WHATSAPP_VERIFY_TOKEN`. A conta e o número precisam estar habilitados na WhatsApp Business Platform. O projeto não cria conta Facebook/Meta nem registra números.
5. No aplicativo Meta, cadastre `https://SEU-DOMINIO/api/whatsapp`, use o verify token definido e assine o campo `messages`. A verificação HMAC usa o app secret e o corpo bruto.
6. Cadastre dois modelos de utilidade aprovados em português, **sem variáveis**, e informe seus nomes exatos em `WHATSAPP_REMINDER_TEMPLATE` e `WHATSAPP_RECOVERY_TEMPLATE`. Exemplos de texto em `docs/ativacao.md`. A Meta decide a aprovação e a categoria. Fora da janela de atendimento de 24 horas o sistema não envia mensagens livres.
7. Faça o deploy no Netlify. O build publica somente `dist/`; código de servidor, testes, configurações e dependências ficam fora dos arquivos públicos.
8. Entre em `/painel/`, preencha nome, profissionais, fuso, expediente, duração, valores e base de conhecimento. Habilite a Bella após realizar o teste com um número da equipe. Os dados da demonstração pública nunca alimentam a agenda real.

Variáveis e modelos estão documentados em `.env.example`. A variável `URL` é fornecida pelo Netlify e é usada somente para acionar a própria função de processamento. O agendador retorna imediatamente quando as conexões essenciais não estão configuradas.

## Operação

- O cliente escolhe continuar com a IA ou falar com a equipe. Áudios e imagens só são enviados à IA depois dessa escolha. Para reativar após `PARAR`, envie `INICIAR` e escolha continuar.
- Áudios são transcritos pelo endpoint de transcrição; fotos JPG, PNG e WebP são lidas com visão. O aplicativo limita arquivos a 8 MB. Documentos ilegíveis são solicitados novamente; a leitura não autentica um pedido e não substitui a avaliação da equipe.
- As ferramentas da IA só **propõem** reservas, remarcações e cancelamentos. Um botão do cliente confirma a proposta, com nova verificação de conflitos dentro da transação PostgreSQL. Uma série é gravada por inteiro ou rejeitada por inteiro.
- A agenda é interna da AtendeIA. Todos os profissionais usam o expediente e a duração configurados. Não há sincronização automática com Google/Apple Calendar, prontuário, pagamento, convênios ou agenda externa. Não habilite uma agenda vazia como se representasse os compromissos de outro sistema.
- A equipe registra presença e falta. Uma falta registrada gera uma única mensagem de retorno; o sistema não deduz falta apenas porque o horário passou.
- Lembretes dependem da opção na configuração. Mensagens fora da janela da Meta ficam bloqueadas se não houver modelo aprovado. Após configurar o modelo, a equipe pode revisar o reenvio no painel.
- A fila registra `sent` quando a API aceita o envio, e `delivered` quando chega o evento da Meta. Falhas de entrega são exibidas para revisão. Timeouts e resultados ambíguos não são reenviados automaticamente para evitar contatos duplicados.
- O painel permite assumir a conversa, pausar a IA, responder e retomar. Mensagens recebidas durante a pausa continuam no histórico; anexos nessa situação ficam para consulta no WhatsApp da equipe.
- O teste privado do painel usa a agenda real sob o nome “Teste do administrador”. Ele não envia mensagens ao WhatsApp. Cancele os horários de teste ao terminar.

## Limites e proteção

Uma instalação atende uma clínica e um número WhatsApp. A agenda usa transações e uma trava da clínica para impedir reservas concorrentes. Contatos, histórico e conteúdos das filas usam AES-256-GCM; credenciais permanecem no servidor. Cookies administrativos são assinados, `HttpOnly`, `Secure` e `SameSite=Strict`, com validade de 8 horas. Há verificação de origem e limite persistente de tentativas de login. São permitidas até 50 mensagens por contato e 500 no total da clínica por janela de 24 horas. O teste privado permite 100 mensagens por janela. Os limites comerciais originais são independentes.

O histórico de conversa e a leitura do encaminhamento são limpos após o período de inatividade configurado (7 a 90 dias). Mensagens concluídas da entrada ficam por até 24 horas. Filas com problemas ficam disponíveis para análise. Nome/contato e registros de agenda são mantidos para a continuidade operacional; não é um sistema de prontuário ou de exclusão integral automática de dados. A clínica precisa definir suas próprias políticas de acesso, retenção e uso antes de receber clientes reais.

## Desenvolvimento e verificação

```sh
npm ci
npm test
npm run build
npm run dev
```

O servidor de desenvolvimento atende em `http://127.0.0.1:4173`. A simulação pública funciona sem credenciais. O painel e as APIs reais falham de forma fechada quando faltam configurações. Os testes usam dados fictícios e não consomem créditos OpenAI nem enviam mensagens.

Fontes dos contratos usados: [OpenAI Function calling](https://developers.openai.com/api/docs/guides/function-calling), [OpenAI transcrição](https://developers.openai.com/api/docs/guides/speech-to-text), [WhatsApp webhooks](https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/overview), [Netlify Background Functions](https://docs.netlify.com/build/functions/background-functions/) e [Scheduled Functions](https://docs.netlify.com/build/functions/scheduled-functions/).

