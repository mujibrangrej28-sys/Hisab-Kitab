import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { WebSocketServer, WebSocket } from 'ws';
import {
  GoogleGenAI,
  type LiveServerMessage,
  Modality,
} from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function resolveListenPort(): number {
  const portEqArg = process.argv.find((a) => a.startsWith('--port='));
  if (portEqArg) {
    const parsed = Number(portEqArg.split('=')[1]);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  const portIdx = process.argv.indexOf('--port');
  if (portIdx !== -1 && process.argv[portIdx + 1]) {
    const parsed = Number(process.argv[portIdx + 1]);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  const envPort = Number(process.env.PORT);
  if (Number.isFinite(envPort) && envPort > 0 && envPort !== 8080) {
    return envPort;
  }
  return 3000;
}

const PORT = resolveListenPort();

const DEFAULT_SERVER_MODEL = 'gemini-4-hydrogen';
const FALLBACK_SERVER_MODEL = 'gemini-3.5-flash-lite';

const ALLOWED_SERVER_MODELS = new Set([
  'gemini-4-hydrogen',
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemini-2.5-flash-lite',
  'gemini-2.5-flash',
  'gemini-4-neon',
  'gemini-4-carbon',
  'gemini-4-argon',
]);

let cachedAiKey = '';
let cachedAiClient: GoogleGenAI | null = null;
let cachedLiveAiClient: GoogleGenAI | null = null;

/**
 * Shared server-side GoogleGenAI initializer.
 * Always reads process.env.GEMINI_API_KEY on the server and sets User-Agent to 'aistudio-build'.
 */
function getServerGeminiClient(): GoogleGenAI {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Please check the Settings > Secrets panel.'
    );
  }
  if (!cachedAiClient || cachedAiKey !== apiKey) {
    cachedAiKey = apiKey;
    cachedAiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    cachedLiveAiClient = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedAiClient;
}

function getServerLiveGeminiClient(): GoogleGenAI {
  getServerGeminiClient();
  return cachedLiveAiClient!;
}

let cachedHealthyDefaultModel: { model: string; expiresAt: number } | null = null;

function rememberHealthyDefaultModel(model: string) {
  cachedHealthyDefaultModel = {
    model,
    expiresAt: Date.now() + 5 * 60 * 1000,
  };
}

/**
 * Resolves the prioritized list of valid active Gemini models to try on the server.
 */
function getServerModelsToTry(requestedModel?: string): string[] {
  const hasHealthyCache =
    cachedHealthyDefaultModel && cachedHealthyDefaultModel.expiresAt > Date.now();
  const baseOrder = hasHealthyCache
    ? [cachedHealthyDefaultModel!.model, FALLBACK_SERVER_MODEL, DEFAULT_SERVER_MODEL]
    : [DEFAULT_SERVER_MODEL, FALLBACK_SERVER_MODEL];

  const cleanRequested = String(requestedModel || '').trim().replace(/^models\//i, '');
  if (
    cleanRequested &&
    ALLOWED_SERVER_MODELS.has(cleanRequested) &&
    !(
      hasHealthyCache &&
      cleanRequested === DEFAULT_SERVER_MODEL &&
      cachedHealthyDefaultModel!.model !== DEFAULT_SERVER_MODEL
    )
  ) {
    return Array.from(new Set([cleanRequested, ...baseOrder]));
  }
  return Array.from(new Set(baseOrder));
}

type InteractionTurn = {
  role?: 'user' | 'model';
  text?: string;
};

/**
 * Builds input payload for @google/genai `ai.interactions.create`.
 */
function buildInteractionInput(
  prompt: string,
  imageBase64?: string,
  mimeType = 'image/jpeg',
  history?: InteractionTurn[]
) {
  if (imageBase64 && imageBase64.trim().length > 0) {
    const cleanBase64 = imageBase64.includes(',')
      ? imageBase64.split(',')[1]
      : imageBase64.trim();
    return [
      {
        type: 'image' as const,
        mime_type: mimeType,
        data: cleanBase64,
      },
      {
        type: 'text' as const,
        text: prompt,
      },
    ];
  }

  const validTurns = Array.isArray(history)
    ? history.filter((h) => typeof h?.text === 'string' && h.text.trim().length > 0).slice(-4)
    : [];

  if (validTurns.length > 0) {
    const transcriptPrefix = validTurns
      .map((h) => `${h.role === 'model' ? 'Assistant' : 'User'}: ${h.text!.trim()}`)
      .join('\n');
    return `${transcriptPrefix}\nUser: ${prompt}`;
  }

  return prompt;
}

function buildInteractionGenerationConfig(
  modelName: string,
  temperature?: number,
  maxOutputTokens?: number
): Record<string, unknown> | undefined {
  const cfg: Record<string, unknown> = {};
  const isGemini4 = modelName.startsWith('gemini-4-');

  if (isGemini4) {
    cfg.thinking_level = 'low';
  } else {
    if (typeof temperature === 'number' && Number.isFinite(temperature)) {
      cfg.temperature = temperature;
    }
    if (typeof maxOutputTokens === 'number' && Number.isFinite(maxOutputTokens) && maxOutputTokens > 0) {
      cfg.max_output_tokens = maxOutputTokens;
    }
  }

  return Object.keys(cfg).length > 0 ? cfg : undefined;
}

function extractUpstreamErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err);
}

/**
 * Executes non-streaming generation across candidate server models via `ai.interactions.create`.
 */
async function generateWithServerModels(
  ai: GoogleGenAI,
  modelsToTry: string[],
  input: ReturnType<typeof buildInteractionInput>,
  systemInstruction?: string,
  jsonMode = false,
  temperature?: number,
  maxOutputTokens?: number
): Promise<{
  ok: boolean;
  text: string;
  modelUsed?: string;
  errors: string[];
}> {
  const errors: string[] = [];

  for (let i = 0; i < modelsToTry.length; i++) {
    const modelName = modelsToTry[i];
    const hasFallback = i < modelsToTry.length - 1;
    const perModelMs = hasFallback ? 6000 : 18000;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), perModelMs);

    try {
      const generationConfig = buildInteractionGenerationConfig(
        modelName,
        temperature,
        maxOutputTokens
      );

      const interaction = await ai.interactions.create(
        {
          model: modelName,
          input,
          ...(systemInstruction ? { system_instruction: systemInstruction } : {}),
          ...(generationConfig ? { generation_config: generationConfig } : {}),
          ...(jsonMode
            ? {
                response_format: {
                  type: 'text',
                  mime_type: 'application/json',
                },
              }
            : {}),
          store: false,
        },
        { signal: controller.signal }
      );

      const text = (interaction.output_text ?? '').trim();
      if (text) {
        rememberHealthyDefaultModel(modelName);
        return {
          ok: true,
          text,
          modelUsed: modelName,
          errors,
        };
      }
      errors.push(`[${modelName}] Empty response text`);
    } catch (err: unknown) {
      if (cachedHealthyDefaultModel?.model === modelName) {
        cachedHealthyDefaultModel = null;
      }
      errors.push(`[${modelName}] ${extractUpstreamErrorMessage(err)}`);
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    ok: false,
    text: '',
    errors,
  };
}

async function startServer() {
  const app = express();
  const server = http.createServer(app);

  // Accept base64 bill images up to 10MB
  app.use(express.json({ limit: '10mb' }));

  /**
   * GET /api/gemini/status
   * Checks whether GEMINI_API_KEY is present on the server without exposing the secret.
   */
  app.get('/api/gemini/status', (_req: Request, res: Response) => {
    const hasKey = Boolean(
      process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0
    );
    res.json({
      ok: true,
      configured: hasKey,
      defaultModel: DEFAULT_SERVER_MODEL,
      supportedModels: [
        DEFAULT_SERVER_MODEL,
        FALLBACK_SERVER_MODEL,
        'gemini-3.1-flash-lite',
        'gemini-2.5-flash-lite',
      ],
    });
  });

  /**
   * GET /api/developer/source-bundle
   * Returns all source code files + SKILL.md so the user can export the entire application
   * as a .zip bundle for Google Enterprise / Developer handover.
   */
  app.get('/api/developer/source-bundle', (_req: Request, res: Response) => {
    try {
      const files: Record<string, string> = {};
      const binaryFiles: Record<string, string> = {};
      const rootFiles = [
        'package.json',
        'tsconfig.json',
        'vite.config.ts',
        'capacitor.config.json',
        'index.html',
        'metadata.json',
        'antigem-plugins.json',
        '.env.example',
        'server.ts',
        'SKILL.md',
        '.github/workflows/build-apk.yml',
        'skills/hisab-kitab-enterprise/SKILL.md',
        'public/icon.svg',
      ];

      for (const relPath of rootFiles) {
        const absPath = path.join(__dirname, relPath);
        if (fs.existsSync(absPath) && fs.statSync(absPath).isFile()) {
          files[relPath] = fs.readFileSync(absPath, 'utf-8');
        }
      }

      const collectDir = (dirRel: string) => {
        const absDir = path.join(__dirname, dirRel);
        if (!fs.existsSync(absDir)) return;
        for (const entry of fs.readdirSync(absDir, { withFileTypes: true })) {
          const entryRel = path.posix.join(dirRel, entry.name);
          if (entry.isDirectory()) {
            collectDir(entryRel);
          } else if (
            entry.isFile() &&
            /\.(ts|tsx|js|css|json|md|svg|html)$/i.test(entry.name)
          ) {
            files[entryRel] = fs.readFileSync(
              path.join(__dirname, entryRel),
              'utf-8'
            );
          } else if (
            entry.isFile() &&
            /\.(png|jpg|jpeg|webp)$/i.test(entry.name)
          ) {
            binaryFiles[entryRel] = fs
              .readFileSync(path.join(__dirname, entryRel))
              .toString('base64');
          }
        }
      };

      collectDir('src');
      collectDir('hisab-kitab');

      res.json({
        ok: true,
        fileCount: Object.keys(files).length + Object.keys(binaryFiles).length,
        skillMd: files['SKILL.md'] || '',
        files,
        binaryFiles,
      });
    } catch (err: unknown) {
      res.status(500).json({
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : 'Failed to bundle source files.',
      });
    }
  });

  /**
   * POST /api/gemini/generate
   * Server-side generation (text, structured JSON, or multimodal vision bill scan) via Interactions API.
   */
  app.post('/api/gemini/generate', async (req: Request, res: Response) => {
    const {
      prompt,
      imageBase64,
      mimeType = 'image/jpeg',
      model,
      systemInstruction,
      jsonMode = false,
      temperature,
      maxOutputTokens,
      history,
    } = req.body || {};

    if (!prompt || typeof prompt !== 'string') {
      res.status(400).json({
        ok: false,
        error: 'Prompt is required.',
      });
      return;
    }

    let ai: GoogleGenAI;
    try {
      ai = getServerGeminiClient();
    } catch (err: unknown) {
      res.status(500).json({
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : 'Server Gemini client initialization failed.',
      });
      return;
    }

    const modelsToTry = getServerModelsToTry(model);
    const input = buildInteractionInput(prompt, imageBase64, mimeType, history);
    const result = await generateWithServerModels(
      ai,
      modelsToTry,
      input,
      typeof systemInstruction === 'string' ? systemInstruction : undefined,
      Boolean(jsonMode),
      typeof temperature === 'number' ? temperature : undefined,
      typeof maxOutputTokens === 'number' ? maxOutputTokens : undefined
    );

    if (result.ok && result.text) {
      res.json({
        ok: true,
        text: result.text,
        modelUsed: result.modelUsed,
      });
      return;
    }

    res.status(502).json({
      ok: false,
      error: result.errors[0] || 'Failed to generate content from Gemini API.',
      details: result.errors,
    });
  });

  /**
   * POST /api/gemini/stream
   * Server-Sent Events (SSE) streaming endpoint using `ai.interactions.create({ stream: true })`.
   * Streams incremental chunks to the client (`data: {"text": "...", "modelUsed": "..."}\n\n`).
   */
  app.post('/api/gemini/stream', async (req: Request, res: Response) => {
    const {
      prompt,
      imageBase64,
      mimeType = 'image/jpeg',
      model,
      systemInstruction,
      jsonMode = false,
      temperature,
      maxOutputTokens,
      history,
    } = req.body || {};

    if (!prompt || typeof prompt !== 'string') {
      res.status(400).json({
        ok: false,
        error: 'Prompt is required.',
      });
      return;
    }

    let ai: GoogleGenAI;
    try {
      ai = getServerGeminiClient();
    } catch (err: unknown) {
      res.status(500).json({
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : 'Server Gemini client initialization failed.',
      });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const modelsToTry = getServerModelsToTry(model);
    const input = buildInteractionInput(prompt, imageBase64, mimeType, history);
    const errors: string[] = [];
    let streamSucceeded = false;
    let clientDisconnected = false;

    res.on('close', () => {
      if (!res.writableEnded) {
        clientDisconnected = true;
      }
    });

    for (let i = 0; i < modelsToTry.length; i++) {
      if (clientDisconnected) break;
      const modelName = modelsToTry[i];
      const hasFallback = i < modelsToTry.length - 1;
      const controller = new AbortController();
      let firstTokenTimer: ReturnType<typeof setTimeout> | undefined = setTimeout(
        () => controller.abort(),
        hasFallback ? 5000 : 18000
      );
      const onDisconnect = () => controller.abort();
      res.once('close', onDisconnect);

      let emittedForModel = false;
      try {
        const generationConfig = buildInteractionGenerationConfig(
          modelName,
          typeof temperature === 'number' ? temperature : undefined,
          typeof maxOutputTokens === 'number' ? maxOutputTokens : undefined
        );

        const streamResponse = await ai.interactions.create(
          {
            model: modelName,
            input,
            ...(typeof systemInstruction === 'string' && systemInstruction
              ? { system_instruction: systemInstruction }
              : {}),
            ...(generationConfig ? { generation_config: generationConfig } : {}),
            ...(jsonMode
              ? {
                  response_format: {
                    type: 'text',
                    mime_type: 'application/json',
                  },
                }
              : {}),
            stream: true,
            store: false,
          },
          { signal: controller.signal }
        );

        for await (const event of streamResponse) {
          if (clientDisconnected) break;
          if (event.event_type === 'step.delta' && event.delta?.type === 'text') {
            const chunkText = event.delta.text ?? '';
            if (chunkText) {
              if (!emittedForModel && firstTokenTimer) {
                clearTimeout(firstTokenTimer);
                firstTokenTimer = undefined;
              }
              emittedForModel = true;
              res.write(
                `data: ${JSON.stringify({
                  text: chunkText,
                  modelUsed: modelName,
                })}\n\n`
              );
            }
          }
        }

        if (emittedForModel) {
          rememberHealthyDefaultModel(modelName);
          streamSucceeded = true;
          break;
        }
        errors.push(`[${modelName}] Empty stream output`);
      } catch (err: unknown) {
        errors.push(`[${modelName}] ${extractUpstreamErrorMessage(err)}`);
        if (emittedForModel) {
          break;
        }
      } finally {
        if (firstTokenTimer) clearTimeout(firstTokenTimer);
        res.removeListener('close', onDisconnect);
      }
    }

    if (!clientDisconnected) {
      if (!streamSucceeded && errors.length > 0) {
        res.write(
          `data: ${JSON.stringify({
            error: errors[0],
          })}\n\n`
        );
      }

      res.write('data: [DONE]\n\n');
      res.end();
    }
  });

  /**
   * WebSocket Server for Gemini Live API (/api/gemini/live)
   * Bridges browser audio/text/video over WebSocket to server-side `liveAi.live.connect` (`v1beta`).
   */
  const wss = new WebSocketServer({ noServer: true });
  const noopWss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    const pathname = request.url ? request.url.split('?')[0] : '';
    if (pathname === '/api/gemini/live') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    } else {
      noopWss.handleUpgrade(request, socket, head, (ws) => {
        try {
          ws.send(JSON.stringify({ type: 'connected' }));
        } catch {
          // ignore
        }
      });
    }
  });

  wss.on('connection', async (clientWs: WebSocket, request) => {
    let liveAi: GoogleGenAI;
    try {
      liveAi = getServerLiveGeminiClient();
    } catch (err: unknown) {
      clientWs.send(
        JSON.stringify({
          error:
            err instanceof Error
              ? err.message
              : 'GEMINI_API_KEY is not configured on the server.',
        })
      );
      clientWs.close();
      return;
    }

    const reqUrl = new URL(
      request.url || '/api/gemini/live',
      `http://localhost:${PORT}`
    );
    const mode = reqUrl.searchParams.get('mode') || 'transcribe';
    const isVoiceAudioMode = mode === 'audio';
    const liveModel = isVoiceAudioMode
      ? 'gemini-4-live'
      : 'gemini-3.5-transcribe-live';

    let isClientClosed = false;
    let liveSession: Awaited<ReturnType<typeof liveAi.live.connect>> | null = null;

    clientWs.on('close', () => {
      isClientClosed = true;
      if (liveSession) {
        try {
          liveSession.close();
        } catch {
          // ignore close errors
        }
      }
    });

    try {
      const sessionPromise = liveAi.live.connect({
        model: liveModel,
        config: isVoiceAudioMode
          ? {
              responseModalities: [Modality.AUDIO],
              inputAudioTranscription: {},
              outputAudioTranscription: {},
              speechConfig: {
                voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Zephyr' } },
              },
              systemInstruction:
                'You are Hisab Kitab Voice Assistant for an Indian household and kirana expense tracker.',
            }
          : {
              responseModalities: [Modality.TEXT],
              inputAudioTranscription: {
                languageCodes: [],
              },
            },
        callbacks: {
          onmessage: (message: LiveServerMessage) => {
            if (clientWs.readyState !== WebSocket.OPEN) return;
            const content = message.serverContent;

            if (content?.interimInputTranscription?.text) {
              clientWs.send(
                JSON.stringify({
                  interimTranscript: content.interimInputTranscription.text,
                })
              );
            }
            if (content?.inputTranscription?.text) {
              clientWs.send(
                JSON.stringify({
                  transcript: content.inputTranscription.text,
                })
              );
            }
            if (content?.outputTranscription?.text) {
              clientWs.send(
                JSON.stringify({
                  outputTranscript: content.outputTranscription.text,
                })
              );
            }
            for (const part of content?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                clientWs.send(JSON.stringify({ audio: part.inlineData.data }));
              }
              if (part.text) {
                clientWs.send(JSON.stringify({ text: part.text }));
              }
            }
            if (content?.turnComplete) {
              clientWs.send(JSON.stringify({ turnComplete: true }));
            }
            if (content?.interrupted) {
              clientWs.send(JSON.stringify({ interrupted: true }));
            }
          },
          onerror: (err: unknown) => {
            if (clientWs.readyState === WebSocket.OPEN) {
              clientWs.send(
                JSON.stringify({
                  error: err instanceof Error ? err.message : 'Live session error',
                })
              );
            }
          },
        },
      });

      const session = await sessionPromise;
      liveSession = session;

      if (isClientClosed) {
        try {
          session.close();
        } catch {
          // ignore
        }
        return;
      }

      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify({ ready: true, model: liveModel }));
      }

      clientWs.on('message', (rawData) => {
        try {
          const parsed = JSON.parse(rawData.toString());
          if (parsed.audio) {
            session.sendRealtimeInput({
              audio: {
                data: parsed.audio,
                mimeType: parsed.mimeType || 'audio/pcm;rate=16000',
              },
            });
          } else if (parsed.video) {
            session.sendRealtimeInput({
              video: {
                data: parsed.video,
                mimeType: parsed.mimeType || 'image/jpeg',
              },
            });
          } else if (parsed.text) {
            session.sendRealtimeInput({
              text: String(parsed.text),
            });
          }
        } catch {
          // ignore malformed client frame
        }
      });
    } catch (err: unknown) {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(
          JSON.stringify({
            error:
              err instanceof Error
                ? err.message
                : 'Failed to connect to Gemini Live API.',
          })
        );
        clientWs.close();
      }
    }
  });

  // Mount Vite middleware in development or serve built assets in production
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Hisab Kitab server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
