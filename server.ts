import 'dotenv/config';
import express, { Request, Response } from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { WebSocketServer, WebSocket } from 'ws';
import {
  GoogleGenAI,
  GenerateContentResponse,
  LiveServerMessage,
  Modality,
  ThinkingLevel,
} from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

/**
 * Shared server-side GoogleGenAI initializer.
 * Always reads process.env.GEMINI_API_KEY on the server and sets User-Agent to 'aistudio-build'.
 */
function createServerGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Please check the Settings > Secrets panel.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

/**
 * Resolves the prioritized list of valid Gemini models to try on the server.
 */
function getServerModelsToTry(requestedModel?: string): string[] {
  const defaultModels = [
    'gemini-3.1-flash-lite',
    'gemini-3-flash-preview',
    'gemini-4-hydrogen',
  ];
  const cleanRequested = (requestedModel || '').trim();
  if (
    cleanRequested &&
    defaultModels.includes(cleanRequested)
  ) {
    return Array.from(new Set([cleanRequested, ...defaultModels]));
  }
  return defaultModels;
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
  systemInstruction?: string
): Record<string, unknown> | undefined {
  const config: Record<string, unknown> = {};
  if (systemInstruction) {
    config.systemInstruction = systemInstruction;
  }
  if (modelName.startsWith('gemini-4-')) {
    config.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
  }
  return Object.keys(config).length > 0 ? config : undefined;
}

/**
 * Executes a fast parallel race across candidate server models.
 */
async function generateWithServerModels(
  ai: GoogleGenAI,
  modelsToTry: string[],
  contents: ReturnType<typeof buildContentsPayload>,
  systemInstruction?: string
): Promise<{
  ok: boolean;
  text: string;
  modelUsed?: string;
  errors: string[];
}> {
  const errors: string[] = [];
  const candidates = Array.from(
    new Set([
      'gemini-3.1-flash-lite',
      ...modelsToTry,
    ])
  );

  for (const modelName of candidates) {
    try {
      const config = buildGenerationConfig(modelName, systemInstruction);
      const response: GenerateContentResponse = await ai.models.generateContent({
        model: modelName,
        contents,
        config,
      });
      const text = (response.text ?? '').trim();
      if (text) {
        return {
          ok: true,
          text,
          modelUsed: modelName,
          errors,
        };
      }
      errors.push(`[${modelName}] Empty response text`);
    } catch (err: unknown) {
      errors.push(err instanceof Error ? err.message : String(err));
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
      defaultModel: 'gemini-3.1-flash-lite',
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
      const rootFiles = [
        'package.json',
        'tsconfig.json',
        'vite.config.ts',
        'capacitor.config.json',
        'index.html',
        'metadata.json',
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
            /\.(ts|tsx|css|json|md|svg|html)$/i.test(entry.name)
          ) {
            files[entryRel] = fs.readFileSync(
              path.join(__dirname, entryRel),
              'utf-8'
            );
          }
        }
      };

      collectDir('src');

      res.json({
        ok: true,
        fileCount: Object.keys(files).length,
        skillMd: files['SKILL.md'] || '',
        files,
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
   * Server-side generation (text, JSON, or multimodal vision bill scan).
   */
  app.post('/api/gemini/generate', async (req: Request, res: Response) => {
    const {
      prompt,
      imageBase64,
      mimeType = 'image/jpeg',
      model,
      systemInstruction,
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
      systemInstruction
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
   * Server-Sent Events (SSE) streaming endpoint.
   * Streams chunks to the client using SSE format (`data: {...}\n\n`).
   */
  app.post('/api/gemini/stream', async (req: Request, res: Response) => {
    const {
      prompt,
      imageBase64,
      mimeType = 'image/jpeg',
      model,
      systemInstruction,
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

    const result = await generateWithServerModels(
      ai,
      modelsToTry,
      contents,
      systemInstruction
    );

    if (result.ok && result.text) {
      res.write(
        `data: ${JSON.stringify({
          text: result.text,
          modelUsed: result.modelUsed,
        })}\n\n`
      );
      res.write('data: [DONE]\n\n');
      res.end();
      return;
    }

    res.write(
      `data: ${JSON.stringify({
        error: result.errors[0] || 'Gemini streaming request failed.',
      })}\n\n`
    );
    res.write('data: [DONE]\n\n');
    res.end();
  });

  /**
   * WebSocket Server for Gemini Live API (/api/gemini/live)
   * Bridges browser audio/text over WebSocket to server-side ai.live.connect.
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
      ai = createServerGeminiClient();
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

    const reqUrl = new URL(request.url || '/api/gemini/live', `http://localhost:${PORT}`);
    const mode = reqUrl.searchParams.get('mode') || 'transcribe';
    const isVoiceAudioMode = mode === 'audio';
    const liveModel = isVoiceAudioMode ? 'gemini-3.8-live' : 'gemini-3.5-transcribe-live';

    let sessionPromise: ReturnType<typeof ai.live.connect> | null = null;

    try {
      sessionPromise = ai.live.connect({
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

      clientWs.on('close', () => {
        try {
          session.close();
        } catch {
          // ignore close errors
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
