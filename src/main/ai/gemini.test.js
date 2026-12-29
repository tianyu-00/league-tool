import { describe, expect, it, vi } from 'vitest'
import { createGeminiClient } from './gemini.js'

const request = {
  apiKey: 'AIzaSECRET',
  model: 'gemini-flash-lite-latest',
  system: 's',
  prompt: 'p',
  schema: {},
}
const reply = (status, body) =>
  vi.fn(async () => ({ ok: status < 400, status, json: async () => body }))

describe('the Gemini client', () => {
  it('sends the key in a header, never in the address, and returns the JSON the model wrote', async () => {
    const fetchImpl = reply(200, { candidates: [{ content: { parts: [{ text: '{"a":1}' }] } }] })
    const result = await createGeminiClient({ fetchImpl }).generateJson(request)
    expect(result).toEqual({ ok: true, data: { a: 1 } })
    const [url, init] = fetchImpl.mock.calls[0]
    expect(url).not.toContain('AIzaSECRET')
    expect(url).toContain('/gemini-flash-lite-latest:generateContent')
    expect(init.headers['x-goog-api-key']).toBe('AIzaSECRET')
  })

  it('says what went wrong without throwing', async () => {
    const run = (fetchImpl, over = {}) =>
      createGeminiClient({ fetchImpl }).generateJson({ ...request, ...over })
    expect((await run(reply(403, {}))).reason).toBe('BAD_KEY')
    expect((await run(reply(429, {}))).reason).toBe('RATE_LIMITED')
    expect((await run(reply(404, {}))).message).toMatch(/model name/)
    expect((await run(reply(500, {}))).reason).toBe('FAILED')
    expect((await run(reply(200, { candidates: [] }))).reason).toBe('FAILED') // not JSON
    // the limit was used up before an answer: say that, not "SyntaxError"
    const cut = await run(
      reply(200, {
        candidates: [
          { finishReason: 'MAX_TOKENS', content: { parts: [{ thought: true, text: 'hmm' }] } },
        ],
      }),
    )
    expect(cut.message).toMatch(/ran out of room/)
    expect(
      (
        await run(
          vi.fn(async () => {
            throw new Error('offline')
          }),
        )
      ).reason,
    ).toBe('FAILED')
    expect((await run(reply(200, {}), { apiKey: '' })).reason).toBe('NO_KEY')
  })

  it('reads the answer after the thinking, and out of a code fence', async () => {
    const fetchImpl = reply(200, {
      candidates: [
        {
          content: {
            parts: [{ thought: true, text: 'let me think' }, { text: '```json\n{"a":2}\n```' }],
          },
        },
      ],
    })
    expect(await createGeminiClient({ fetchImpl }).generateJson(request)).toEqual({
      ok: true,
      data: { a: 2 },
    })
  })

  it('does not put a model name that is not a plain name into the address', async () => {
    const fetchImpl = reply(200, {})
    const result = await createGeminiClient({ fetchImpl }).generateJson({
      ...request,
      model: '../../evil?x=',
    })
    expect(result.ok).toBe(false)
    expect(fetchImpl).not.toHaveBeenCalled()
  })
})
