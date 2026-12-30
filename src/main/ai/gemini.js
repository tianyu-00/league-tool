/**
 * A small client for Google's Gemini API (`generateContent`), asked for JSON. The player brings
 * their own key. The key goes in a header, never in the address, and is never logged. Failures come
 * back as a typed result; nothing here throws for a network or API problem.
 *
 * @typedef {{ ok: true, data: unknown }
 *   | { ok: false, reason: 'NO_KEY' | 'BAD_KEY' | 'RATE_LIMITED' | 'FAILED', message: string }} AiResult
 */

const BASE = 'https://generativelanguage.googleapis.com/v1beta/models'
// A model name is a path segment: letters, digits, dots, dashes, underscores only.
const MODEL_NAME = /^[\w.-]{1,80}$/

/**
 * @param {{ fetchImpl?: typeof fetch, timeoutMs?: number }} [deps]
 */
export function createGeminiClient({ fetchImpl = fetch, timeoutMs = 20_000 } = {}) {
  return {
    /**
     * @param {{
     *   apiKey: string,
     *   model: string,
     *   system: string,
     *   prompt: string,
     *   schema: object,
     *   maxOutputTokens?: number,
     * }} request
     * @returns {Promise<AiResult>}
     */
    async generateJson({ apiKey, model, system, prompt, schema, maxOutputTokens = 2048 }) {
      if (!apiKey) return { ok: false, reason: 'NO_KEY', message: 'No API key.' }
      if (!MODEL_NAME.test(model)) {
        return { ok: false, reason: 'FAILED', message: 'The model name is not valid.' }
      }
      try {
        const response = await fetchImpl(`${BASE}/${model}:generateContent`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
          signal: AbortSignal.timeout(timeoutMs),
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: system }] },
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            generationConfig: {
              responseMimeType: 'application/json',
              responseSchema: schema,
              temperature: 0.3,
              maxOutputTokens,
            },
          }),
        })
        if (response.status === 401 || response.status === 403) {
          return { ok: false, reason: 'BAD_KEY', message: 'Google did not accept the API key.' }
        }
        if (response.status === 404) {
          return { ok: false, reason: 'FAILED', message: 'Google does not know this model name.' }
        }
        if (response.status === 429) {
          return { ok: false, reason: 'RATE_LIMITED', message: 'Over the API limit for now.' }
        }
        if (!response.ok) {
          return { ok: false, reason: 'FAILED', message: `The API answered ${response.status}.` }
        }
        const body = /** @type {any} */ (await response.json())
        const candidate = body?.candidates?.[0]
        const parts = candidate?.content?.parts
        // A model that thinks first spends part of the limit on it; the answer is the text parts.
        const text = Array.isArray(parts)
          ? parts
              .filter((p) => !p?.thought)
              .map((p) => p?.text ?? '')
              .join('')
          : ''
        const data = parseJson(text)
        if (data === undefined) {
          const why = body?.promptFeedback?.blockReason ?? candidate?.finishReason ?? 'no answer'
          return {
            ok: false,
            reason: 'FAILED',
            message:
              why === 'MAX_TOKENS'
                ? 'The model ran out of room before it answered.'
                : `The model did not give a usable answer (${why}).`,
          }
        }
        return { ok: true, data }
      } catch (error) {
        return {
          ok: false,
          reason: 'FAILED',
          message: `The request failed: ${/** @type {Error} */ (error)?.name ?? 'error'}.`,
        }
      }
    },
  }
}

/**
 * The JSON in a model's text (some wrap it in a code fence), or undefined when there is none.
 *
 * @param {string} text
 */
function parseJson(text) {
  const bare = text
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '')
  try {
    return JSON.parse(bare)
  } catch {
    return undefined
  }
}

/** @typedef {ReturnType<typeof createGeminiClient>} GeminiClient */
