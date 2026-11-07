
exports.handler = async (event) => {
  if (event.httpMethod !== "POST") {
    return { statusCode: 405, body: "Método não permitido" };
  }

  const key = process.env.OPENAI_API_KEY;

  if (!key) {
    return {
      statusCode: 503,
      body: JSON.stringify({
        error: "IA ainda não configurada."
      })
    };
  }

  try {
    const data = JSON.parse(event.body || "{}");
    const message = String(data.message || "").slice(0, 2000);

    if (!message.trim()) {
      return {
        statusCode: 400,
        body: JSON.stringify({ error: "Mensagem vazia." })
      };
    }

    const response = await fetch(
      "https://api.openai.com/v1/responses",
      {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${key}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          model: "gpt-5-mini",
          instructions: `Você é a AtendeIA, uma assistente virtual
          profissional, simpática e objetiva.
          Responda em português brasileiro.
          Ajude com dúvidas, serviços e agendamentos.
          Nunca invente preços, horários ou disponibilidade.
          Quando necessário, ofereça atendimento humano.
          Não confirme agendamentos sem integração real.`,
          input: message,
          max_output_tokens: 350
        })
      }
    );

    const result = await response.json();

    if (!response.ok) {
      throw new Error("Falha na API da OpenAI");
    }

    const answer = (result.output || [])
      .flatMap(item => item.content || [])
      .filter(item => item.type === "output_text")
      .map(item => item.text)
      .join("\n");

    return {
      statusCode: 200,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        reply: answer || "Pode reformular sua pergunta?"
      })
    };
  } catch (error) {
    return {
      statusCode: 500,
      body: JSON.stringify({
        error: "Não foi possível responder agora."
      })
    };
  }
};
