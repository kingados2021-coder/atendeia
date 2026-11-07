
exports.handler = async (event) => {
  const headers = {
    "Content-Type": "application/json"
  };

  const send = (statusCode, data) => ({
    statusCode,
    headers,
    body: JSON.stringify(data)
  });

  if (event.httpMethod !== "POST") {
    return send(405, {
      error: "Método não permitido."
    });
  }

  const key = process.env.OPENAI_API_KEY;

  if (!key) {
    return send(503, {
      error: "OPENAI_API_KEY não configurada."
    });
  }

  try {
    const data = JSON.parse(event.body || "{}");
    const message = String(data.message || "")
      .trim()
      .slice(0, 2000);

    if (!message) {
      return send(400, {
        error: "Mensagem vazia."
      });
    }

    const response = await fetch(
      "https://api.openai.com/v1/responses",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${key}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          model: "gpt-5-mini",
          instructions:
            "Você é a AtendeIA, uma assistente virtual " +
            "profissional e simpática. Responda em " +
            "português brasileiro. Ajude com serviços " +
            "e dúvidas. Não invente preços, horários " +
            "ou agendamentos. Ofereça atendimento humano " +
            "quando necessário.",
          input: message,
          max_output_tokens: 350
        })
      }
    );

    if (!response.ok) {
      let details = {};

      try {
        details = await response.json();
      } catch (_) {}

      const code = details.error?.code || "";

      console.error("OpenAI request failed", {
        status: response.status,
        code
      });

      if (response.status === 401) {
        return send(502, {
          error: "Falha na autenticação da OpenAI.",
          diagnostic: "AUTH_ERROR"
        });
      }

      if (response.status === 429) {
        return send(503, {
          error: "Limite ou créditos da API.",
          diagnostic: code || "RATE_LIMIT"
        });
      }

      return send(502, {
        error: "Falha na comunicação com a OpenAI.",
        diagnostic: "UPSTREAM_ERROR"
      });
    }

    const result = await response.json();

    const answer = (result.output || [])
      .flatMap(item => item.content || [])
      .filter(item => item.type === "output_text")
      .map(item => item.text)
      .join("\n");

    return send(200, {
      reply: answer ||
        "Pode reformular sua pergunta?"
    });

  } catch (error) {
    console.error("AtendeIA server error", {
      name: error.name,
      message: error.message
    });

    return send(500, {
      error: "Erro interno do servidor.",
      diagnostic: "SERVER_ERROR"
    });
  }
};
