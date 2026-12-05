# Liking AI

Liking è una chat AI in italiano, utilizzabile dal browser e installabile come app su telefono e computer.

## Cosa include

- Risposte in streaming con approcci che cambiano tra una domanda e l’altra.
- Cronologia privata salvata nel browser, con possibilità di riaprire o eliminare le chat.
- Condivisione dell’app e delle conversazioni.
- Interfaccia adattiva e installazione PWA su Android, iPhone, Windows e macOS.
- Limite temporaneo delle richieste per proteggere l’uso del servizio.

## AI e costi

Le risposte passano dal server all’API OpenAI. Il proprietario del progetto deve configurare `OPENAI_API_KEY` come segreto, senza inserirla nel codice o in Git. OpenAI applica i costi previsti dal suo account API; l’app non offre risposte AI gratuite o illimitate.

Le conversazioni restano nel browser e sul dispositivo che le ha create. I messaggi inviati all’AI vengono inoltrati a OpenAI per generare la risposta. Non inviare informazioni sensibili.

## Avvio nel workspace

Richiede Node.js 24 e pnpm.

1. Installa le dipendenze con `pnpm install`.
2. Configura `OPENAI_API_KEY` nell’ambiente come segreto.
3. Avvia l’API server e l’app web usando gli script dei rispettivi pacchetti.
4. Configura il routing dell’app su `/` e dell’API su `/api`.

Per rigenerare i client tipizzati dopo una modifica all’API:

```sh
pnpm --filter @workspace/api-spec run codegen
```

## Pubblicazione su GitHub Pages

Il repository include un workflow che pubblica il sito su `https://francescoscandurra11-png.github.io/liking/`. La generazione AI resta sul server API e non viene eseguita nel browser.

Per attivare la pubblicazione, configura la variabile GitHub Actions `LIKING_API_BASE_URL` con l’origine pubblica del server API, senza aggiungere `/api` (per esempio `https://api.example.com`). Il workflow usa questo indirizzo per le richieste AI. La chiave OpenAI deve restare un segreto sul server e non va mai aggiunta a GitHub o al sito statico.
