import { GoogleGenAI, ThinkingLevel } from '@google/genai';

export const DEFAULT_GEMINI_MODEL = 'gemini-4-hydrogen';
export const FALLBACK_GEMINI_MODEL = 'gemini-3.1-flash-lite';

export function resolveGeminiModel(): string {
  const configured = (process.env.GEMINI_MODEL || '').trim();
  return configured || DEFAULT_GEMINI_MODEL;
}

export function createGeminiClient(): GoogleGenAI | null {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function getCompactThinkingLevel(model: string): ThinkingLevel | undefined {
  if (model === 'gemini-3.1-flash-lite') return ThinkingLevel.MINIMAL;
  if (model === 'gemini-4-hydrogen' || model === 'gemini-4-neon') return ThinkingLevel.LOW;
  return undefined;
}

export function isRateLimitError(err: any): boolean {
  const status = Number(err?.status || err?.statusCode || 0);
  const msg = String(err?.message || err || '');
  return status === 429 || /RESOURCE_EXHAUSTED|429|quota/i.test(msg);
}

function isRetryableError(err: any): boolean {
  const status = Number(err?.status || err?.statusCode || 0);
  return isRateLimitError(err) || status === 500 || status === 502 || status === 503 || status === 504;
}

export async function generateContentWithRetry(
  ai: GoogleGenAI,
  params: {
    contents: string;
    systemInstruction?: string;
    primaryModel?: string;
  }
): Promise<{ text: string; model: string }> {
  const primary = params.primaryModel || resolveGeminiModel();
  const candidates =
    primary === FALLBACK_GEMINI_MODEL ? [primary] : [primary, FALLBACK_GEMINI_MODEL];

  let lastErr: unknown;

  for (const model of candidates) {
    const thinkingLevel = getCompactThinkingLevel(model);
    const maxAttempts = model === primary ? 2 : 1;

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      try {
        const res = await ai.models.generateContent({
          model,
          contents: params.contents,
          config: {
            ...(params.systemInstruction ? { systemInstruction: params.systemInstruction } : {}),
            ...(thinkingLevel ? { thinkingConfig: { thinkingLevel } } : {}),
          },
        });
        return { text: (res.text ?? '').trim(), model };
      } catch (err: any) {
        lastErr = err;
        const canRetrySameModel = isRetryableError(err) && attempt + 1 < maxAttempts;
        if (canRetrySameModel) {
          const delayMs = 1200 * Math.pow(2, attempt) + Math.floor(Math.random() * 300);
          await new Promise((r) => setTimeout(r, delayMs));
          continue;
        }
        break;
      }
    }
  }

  throw lastErr;
}

export function formatGeminiError(err: any): { status: number; message: string } {
  const rawMessage = String(err?.message || err || 'Gemini API request failed');
  const status = Number(err?.status || err?.statusCode || 0);

  if (status === 400 || status === 403 || /API_KEY_INVALID|PERMISSION_DENIED/i.test(rawMessage)) {
    return {
      status: status || 403,
      message: 'Gemini API key was rejected. Check GEMINI_API_KEY in Settings > Secrets.',
    };
  }
  if (isRateLimitError(err)) {
    return {
      status: 429,
      message: 'Gemini API quota exceeded (429). Retry shortly or select a billing-enabled API key in Settings > Secrets.',
    };
  }
  if (status === 404 || /NOT_FOUND/i.test(rawMessage)) {
    return {
      status: 404,
      message: `Requested Gemini model "${resolveGeminiModel()}" was not found. Use a supported model such as "${DEFAULT_GEMINI_MODEL}".`,
    };
  }

  return {
    status: status >= 400 && status < 600 ? status : 502,
    message: rawMessage,
  };
}
