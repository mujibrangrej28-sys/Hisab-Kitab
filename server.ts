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
  type GenerateContentResponse,
  type LiveServerMessage,
  Modality,
  ThinkingLevel,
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

const ALLOWED_SERVER_MODELS = new Set([
  'gemini-4-hydrogen',
  'gemini-3.1-flash-lite',
  'gemini-4-neon',
  'gemini-4-carbon',
  'gemini-4-argon',
  'gemini-2.5-flash',
]);

/**
 * Shared server-side GoogleGenAI initializer.
 * Always reads process.env.GEMINI_API_KEY on the server and sets User-Agent to 'aistudio-build'.
 */
function createServerGeminiClient(
  explicitKey?: string,
  apiVersion?: string
): GoogleGenAI {
  const apiKey = (explicitKey || process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Please check the Settings > Secrets panel.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    ...(apiVersion ? { apiVersion } : {}),
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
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
 * Uses fast-failover health memory when default primary model recently stalled/failed.
 */
function getServerModelsToTry(requestedModel?: string): string[] {
  const hasHealthyCache =
    cachedHealthyDefaultModel && cachedHealthyDefaultModel.expiresAt > Date.now();
  const baseOrder = hasHealthyCache
    ? [cachedHealthyDefaultModel!.model, 'gemini-3.1-flash-lite']
    : ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'];
  const cleanRequested = (requestedModel || '').trim();
  if (
    cleanRequested &&
    ALLOWED_SERVER_MODELS.has(cleanRequested) &&
    !(
      hasHealthyCache &&
      cleanRequested === 'gemini-4-hydrogen' &&
      cachedHealthyDefaultModel!.model !== 'gemini-4-hydrogen'
    )
  ) {
    return Array.from(new Set([cleanRequested, ...baseOrder]));
  }
  return Array.from(new Set(baseOrder));
}

/**
 * Builds multimodal contents payload for @google/genai generateContent / generateContentStream.
 */
function buildContentsPayload(
  prompt: string,
  imageBase64?: string,
  mimeType = 'image/jpeg'
) {
  if (imageBase64 && imageBase64.trim().length > 0) {
    const cleanBase64 = imageBase64.includes(',')
      ? imageBase64.split(',')[1]
      : imageBase64.trim();
    return {
      parts: [
        {
          inlineData: {
            mimeType,
            data: cleanBase64,
          },
        },
        {
          text: prompt,
        },
      ],
    };
  }
  return prompt;
}

/**
 * Builds model-appropriate config with low-latency thinkingConfig on Gemini 4 models.
 */
function buildGenerationConfig(
  modelName: string,
  systemInstruction?: string,
  jsonMode = false,
  abortSignal?: AbortSignal
): Record<string, unknown> | undefined {
  const config: Record<string, unknown> = {};
  if (systemInstruction) {
    config.systemInstruction = systemInstruction;
  }
  if (jsonMode) {
    config.responseMimeType = 'application/json';
  }
  if (modelName.startsWith('gemini-4-')) {
    config.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
  }
  if (abortSignal) {
    config.abortSignal = abortSignal;
  }
  return Object.keys(config).length > 0 ? config : undefined;
}

function extractUpstreamErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err);
}

/**
 * Executes non-streaming generation across candidate server models with fast failover.
 */
async function generateWithServerModels(
  ai: GoogleGenAI,
  modelsToTry: string[],
  contents: ReturnType<typeof buildContentsPayload>,
  systemInstruction?: string,
  jsonMode = false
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
    const perModelMs = hasFallback ? 4500 : 12000;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), perModelMs);

    try {
      const config = buildGenerationConfig(
        modelName,
        systemInstruction,
        jsonMode,
        controller.signal
      );
      const response: GenerateContentResponse = await ai.models.generateContent({
        model: modelName,
        contents,
        config,
      });
      const text = (response.text ?? '').trim();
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
      defaultModel: 'gemini-4-hydrogen',
      supportedModels: ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'],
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
   * Server-side generation (text, structured JSON, or multimodal vision bill scan).
   */
  app.post('/api/gemini/generate', async (req: Request, res: Response) => {
    const {
      prompt,
      imageBase64,
      mimeType = 'image/jpeg',
      model,
      systemInstruction,
      jsonMode = false,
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
      ai = createServerGeminiClient();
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
    const contents = buildContentsPayload(prompt, imageBase64, mimeType);
    const result = await generateWithServerModels(
      ai,
      modelsToTry,
      contents,
      systemInstruction,
      Boolean(jsonMode)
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
   * True Server-Sent Events (SSE) streaming endpoint using ai.models.generateContentStream.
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
      ai = createServerGeminiClient();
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
    const contents = buildContentsPayload(prompt, imageBase64, mimeType);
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
      // Abort stalled primary model if no first token arrives within 3.5s so fallback streams quickly
      let firstTokenTimer: ReturnType<typeof setTimeout> | undefined = setTimeout(
        () => controller.abort(),
        hasFallback ? 3500 : 18000
      );
      const onDisconnect = () => controller.abort();
      res.once('close', onDisconnect);

      let emittedForModel = false;
      try {
        const config = buildGenerationConfig(
          modelName,
          systemInstruction,
          Boolean(jsonMode),
          controller.signal
        );
        const streamResponse = await ai.models.generateContentStream({
          model: modelName,
          contents,
          config,
        });

        for await (const chunk of streamResponse) {
          if (clientDisconnected) break;
          const chunkText = chunk.text ?? '';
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
   * POST /api/ai/override
   * Executes Hidden Free API Override calls (Google Gemini override, OpenRouter, or Custom OpenAI-compatible)
   * strictly from the server so no browser-direct AI API fetches happen.
   */
  app.post('/api/ai/override', async (req: Request, res: Response) => {
    const {
      provider,
      baseUrl,
      model,
      apiKey,
      prompt,
      imageBase64,
      mimeType = 'image/jpeg',
      jsonMode = false,
      testOnly = false,
    } = req.body || {};

    const finalPrompt = testOnly
      ? 'Reply with only the word OK'
      : typeof prompt === 'string'
      ? prompt
      : '';

    if (!finalPrompt) {
      res.status(400).json({ ok: false, error: 'Prompt is required.' });
      return;
    }

    const cleanModel = String(model || '').trim();
    const cleanKey = String(apiKey || '').trim();
    const cleanBase = String(baseUrl || '').trim().replace(/\/+$/, '');

    try {
      if (provider === 'google_gemini') {
        const ai = createServerGeminiClient(cleanKey || undefined);
        const preferred = cleanModel || 'gemini-4-hydrogen';
        const candidates = Array.from(
          new Set([preferred, 'gemini-4-hydrogen', 'gemini-3.1-flash-lite'])
        );
        const contents = buildContentsPayload(
          finalPrompt,
          testOnly ? undefined : imageBase64,
          mimeType
        );

        const result = await generateWithServerModels(
          ai,
          candidates,
          contents,
          undefined,
          Boolean(jsonMode && !testOnly)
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
          error: result.errors[0] || 'Google Gemini request failed.',
        });
        return;
      }

      // OpenRouter / Custom OpenAI-compatible endpoint
      if (!cleanBase || !cleanModel || !cleanKey) {
        res.status(400).json({
          ok: false,
          error: 'Please provide Base URL, Model, and API Key before activating.',
        });
        return;
      }

      const chatUrl = cleanBase.endsWith('/chat/completions')
        ? cleanBase
        : `${cleanBase}/chat/completions`;

      const cleanB64 =
        !testOnly && imageBase64
          ? String(imageBase64).includes(',')
            ? String(imageBase64).split(',')[1]
            : String(imageBase64)
          : undefined;

      const userContent = cleanB64
        ? [
            { type: 'text', text: finalPrompt },
            {
              type: 'image_url',
              image_url: { url: `data:${mimeType};base64,${cleanB64}` },
            },
          ]
        : finalPrompt;

      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cleanKey}`,
      };
      if (chatUrl.includes('openrouter.ai')) {
        headers['HTTP-Referer'] = process.env.APP_URL || 'https://hisabkitab.app';
        headers['X-Title'] = 'Hisab Kitab';
      }

      const upstreamRes = await fetch(chatUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model: cleanModel,
          temperature: testOnly ? 0 : 0.1,
          messages: [{ role: 'user', content: userContent }],
        }),
      });

      const oaData = await upstreamRes.json().catch(() => null);
      const rawContent = oaData?.choices?.[0]?.message?.content;
      const oaText =
        typeof rawContent === 'string'
          ? rawContent
          : Array.isArray(rawContent)
          ? rawContent
              .map((part: { text?: string }) => part?.text || '')
              .join('')
          : '';

      if (upstreamRes.ok && oaText.trim()) {
        res.json({
          ok: true,
          text: oaText.trim(),
          modelUsed: cleanModel,
        });
        return;
      }

      const errMsg =
        oaData?.error?.message ||
        (typeof oaData?.error === 'string'
          ? oaData.error
          : `HTTP ${upstreamRes.status}`);

      res.status(upstreamRes.status >= 400 ? upstreamRes.status : 502).json({
        ok: false,
        error: `HTTP ${upstreamRes.status} (${cleanModel}): ${errMsg}`,
      });
    } catch (err: unknown) {
      res.status(500).json({
        ok: false,
        error: extractUpstreamErrorMessage(err),
      });
    }
  });

  /**
   * WebSocket Server for Gemini Live API (/api/gemini/live)
   * Bridges browser audio/text/video over WebSocket to server-side ai.live.connect.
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
    let ai: GoogleGenAI;
    try {
      ai = createServerGeminiClient(undefined, 'v1beta');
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
      ? 'gemini-3.8-live'
      : 'gemini-3.5-transcribe-live';

    let isClientClosed = false;
    let liveSession: Awaited<ReturnType<typeof ai.live.connect>> | null = null;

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
      const sessionPromise = ai.live.connect({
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
