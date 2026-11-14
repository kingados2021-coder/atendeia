# Ativação da Bella — 13/11/2026

## O que foi construído a partir do vídeo

| Habilidade | Implementação | Validação disponível |
|---|---|---|
| Receber WhatsApp fora do expediente | Webhook autenticado e fila persistente | Testes de lote, assinatura, deduplicação e processamento |
| Entender áudio | Download autenticado e transcrição OpenAI | Contrato implementado; exige teste com credenciais reais |
| Ler foto do pedido | Visão com saída estruturada, sem diagnóstico | Contrato implementado; exige teste com credenciais reais |
| Consultar horários dos profissionais | Agenda PostgreSQL e expediente da clínica | Horários ocupados, duração, fuso e dias fechados testados |
| Reservar avaliação e várias sessões | Proposta com confirmação e transação | Série de 10 sessões, disputa de horário e rollback testados |
| Acompanhar tratamento | Agenda, situação de cada sessão e histórico | Presença/falta registrada pela equipe |
| Lembrar e recuperar uma falta | Agendador, fila e modelos WhatsApp | Deduplicação e exigência de template testadas |
| Remarcar | Nova proposta, conferência de disponibilidade e atualização | Propriedade do agendamento e atualização testadas |
| Atendimento humano | Pausa por contato e resposta no painel | Pausa da IA e histórico preservado |

O vídeo usa uma clínica de fisioterapia como exemplo. A base real permanece vazia para receber as informações da clínica contratante; os nomes, valores e dez sessões da experiência pública são fictícios. Não foram reproduzidas promessas de faturamento ou de atendimento em dez segundos.

## Dependências que precisam ser conectadas

- Acesso autenticado ao projeto existente no Netlify para configurar variáveis e conferir o deploy.
- Banco PostgreSQL de produção da clínica, senha administrativa e chave de proteção dos registros.
- Conta Meta habilitada, número WhatsApp Cloud API e suas credenciais.
- Nome, equipe, expediente, regras e preços reais da clínica.
- Modelos de utilidade aprovados pela Meta para contatos fora da janela de 24 horas.

Sugestão de modelo sem variáveis para lembrete: “Olá! Você tem um atendimento agendado conosco em breve. Responda esta mensagem para consultar o horário ou solicitar uma remarcação.”

Sugestão de modelo sem variáveis para retorno: “Olá! Gostaríamos de ajudar a reorganizar seu atendimento. Responda esta mensagem se quiser consultar um novo horário.”

São propostas de texto para submissão pela clínica, não modelos já aprovados ou mensagens enviadas.

## Teste de ativação com a equipe

1. Envie uma mensagem ao número de teste e escolha continuar com a IA.
2. Envie um áudio fictício e uma foto de pedido fictício legível. Confira a transcrição e a leitura.
3. Consulte horários, peça uma série de sessões e confira os dias no botão de confirmação.
4. Confirme. Confira que o painel recebeu a série uma única vez.
5. Use outro número para tentar o mesmo horário; ele deve estar indisponível.
6. Remarque uma sessão e confira que o horário anterior foi liberado.
7. Teste “falar com a equipe”; novas mensagens devem continuar visíveis com a Bella pausada.
8. Após uma sessão de teste passada, registre falta; confirme um único contato de retorno.
9. Teste o modelo aprovado fora da janela de 24 horas e acompanhe o estado de entrega da Meta.
10. Envie `PARAR`; novos contatos automáticos devem ser suprimidos. `INICIAR` permite refazer a escolha.

Não iniciar atendimento a clientes reais antes de concluir a ativação com dados fictícios.
