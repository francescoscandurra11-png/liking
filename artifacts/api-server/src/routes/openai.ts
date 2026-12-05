import OpenAI from "openai";
import { Router, type IRouter } from "express";
import {
  GetOpenaiStatusResponse,
  SendOpenaiChatBody,
} from "@workspace/api-zod";

const router: IRouter = Router();
const MODEL = "gpt-5-mini";
const RATE_WINDOW_MS = 15 * 60 * 1000;
const MAX_REQUESTS_PER_WINDOW = 20;
const rateWindows = new Map<string, { count: number; expiresAt: number }>();

const variationDirections = {
  direct: "Vai al punto con una formulazione fresca, evitando introduzioni standard.",
  example: "Spiega attraverso un esempio concreto, poi ricava l'idea generale.",
  analogy: "Usa un'analogia utile e naturale, senza forzarla.",
  steps: "Quando serve, organizza la risposta in passaggi brevi e pratici.",
  "fresh-angle":
    "Cerca un'angolazione meno ovvia, restando accurato e davvero pertinente.",
  concise: "Rispondi in modo essenziale, senza ripetizioni né preamboli.",
} as const;

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const window = rateWindows.get(ip);

  if (!window || now >= window.expiresAt) {
    rateWindows.set(ip, { count: 1, expiresAt: now + RATE_WINDOW_MS });
    return false;
  }

  if (window.count >= MAX_REQUESTS_PER_WINDOW) {
    return true;
  }

  window.count += 1;

  if (rateWindows.size > 1000) {
    for (const [key, value] of rateWindows) {
      if (now >= value.expiresAt) {
        rateWindows.delete(key);
      }
    }
  }

  return false;
}

router.get("/openai/status", (_req, res): void => {
  res.json(
    GetOpenaiStatusResponse.parse({
      ready: Boolean(process.env.OPENAI_API_KEY),
      model: MODEL,
    }),
  );
});

router.post("/openai/chat", async (req, res): Promise<void> => {
  const parsed = SendOpenaiChatBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Il messaggio non è valido." });
    return;
  }

  const { messages, variation } = parsed.data;
  const totalCharacters = messages.reduce(
    (total, message) => total + message.content.length,
    0,
  );
  if (totalCharacters > 24000) {
    res.status(400).json({
      error: "Questa conversazione è troppo lunga per un singolo invio.",
    });
    return;
  }

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    res.status(503).json({
      error: "Il servizio AI non è configurato.",
    });
    return;
  }

  const ip = req.ip || req.socket.remoteAddress || "unknown";
  if (isRateLimited(ip)) {
    res.status(429).json({
      error: "Hai raggiunto il limite temporaneo. Riprova tra qualche minuto.",
    });
    return;
  }

  const client = new OpenAI({ apiKey, timeout: 60_000 });
  const abortController = new AbortController();
  res.on("close", () => {
    if (!res.writableEnded) {
      abortController.abort();
    }
  });

  try {
    const stream = await client.chat.completions.create(
      {
        model: MODEL,
        max_completion_tokens: 8192,
        stream: true,
        messages: [
          {
            role: "system",
            content: [
              "Sei Liking, un assistente AI amichevole, curioso e affidabile.",
              "Rispondi nella stessa lingua dell'ultimo messaggio dell'utente.",
              "Non inventare fatti: se non sai qualcosa, dillo chiaramente.",
              "Evita di ripetere parola per parola risposte già presenti nella conversazione.",
              `Per questa risposta usa un approccio diverso: ${variationDirections[variation]}`,
            ].join(" "),
          },
          ...messages,
        ],
      },
      { signal: abortController.signal },
    );

    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders();

    for await (const chunk of stream) {
      const content = chunk.choices[0]?.delta?.content;
      if (typeof content === "string" && content.length > 0) {
        res.write(`data: ${JSON.stringify({ content })}\n\n`);
      }
    }

    res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
    res.end();
  } catch (error) {
    const errorName =
      error instanceof Error ? error.name : "UnknownProviderError";
    const providerError =
      error && typeof error === "object"
        ? (error as {
            status?: unknown;
            code?: unknown;
            type?: unknown;
            cause?: { code?: unknown };
          })
        : {};
    const safeErrorDetails = {
      errorName,
      providerStatus:
        typeof providerError.status === "number"
          ? providerError.status
          : undefined,
      providerCode:
        typeof providerError.code === "string"
          ? providerError.code
          : undefined,
      providerType:
        typeof providerError.type === "string"
          ? providerError.type
          : undefined,
      networkCode:
        typeof providerError.cause?.code === "string"
          ? providerError.cause.code
          : undefined,
    };
    req.log.error(safeErrorDetails, "OpenAI chat request failed");

    if (
      safeErrorDetails.providerStatus === 429 &&
      (safeErrorDetails.providerCode === "credit_balance_exhausted" ||
        safeErrorDetails.providerType === "insufficient_quota")
    ) {
      res.status(429).json({
        error:
          "Il credito API OpenAI è esaurito. Aggiungi credito al tuo account OpenAI o configura un'altra chiave.",
      });
      return;
    }

    if (res.headersSent) {
      res.write(
        `data: ${JSON.stringify({ error: "La risposta AI si è interrotta." })}\n\n`,
      );
      res.end();
      return;
    }

    res.status(502).json({
      error: "Non riesco a raggiungere l'AI. Controlla la tua configurazione OpenAI.",
    });
  }
});

export default router;
