import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
vi.mock('@/lib/rate-limit', () => ({ checkRateLimit: vi.fn(), clientIp: () => '203.0.113.7' }))
import { checkRateLimit } from '@/lib/rate-limit'
import { POST } from './route'

const KEY = '0f2b6c1e-8a4d-4b7e-9c3a-5d6e7f8a9b0c'
const fetchMock = vi.fn()
const clip = (bytes = 10, type = 'audio/webm') => new Blob([new Uint8Array(bytes)], { type })
const request = (audio?: Blob, key: string | null = KEY) => {
  const form = new FormData()
  if (audio) form.append('audio', audio)
  return new Request('http://x/api/objections/transcribe', {
    method: 'POST', headers: { ...(key ? { 'x-board-key': key } : {}), 'content-length': String((audio?.size ?? 0) + 300) }, body: form,
  })
}
const sent = () => fetchMock.mock.calls[0][1].body as FormData

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('fetch', fetchMock)
  vi.stubEnv('TRANSCRIPTION_ENABLED', 'true')
  vi.stubEnv('OPENAI_API_KEY', 'k')
  vi.mocked(checkRateLimit).mockResolvedValue(true)
  fetchMock.mockResolvedValue(Response.json({ text: '  هذا الدوا غالي  ' }))
})
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals() })

describe('/api/objections/transcribe', () => {
  it('returns the Iraqi Arabic text, trimmed', async () => {
    const res = await POST(request(clip()))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ text: 'هذا الدوا غالي' })
    expect(sent().get('language')).toBe('ar')
    expect(String(sent().get('prompt'))).toContain('هسه')
  })

  it('is off without the flag or the API key', async () => {
    vi.stubEnv('TRANSCRIPTION_ENABLED', 'false')
    expect((await POST(request(clip()))).status).toBe(503)
    vi.stubEnv('TRANSCRIPTION_ENABLED', 'true')
    vi.stubEnv('OPENAI_API_KEY', '')
    expect((await POST(request(clip()))).status).toBe(503)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('needs a valid board key', async () => {
    expect((await POST(request(clip(), null))).status).toBe(400)
    expect((await POST(request(clip(), 'short'))).status).toBe(400)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('rate limits per connection and per browser before calling Whisper', async () => {
    vi.mocked(checkRateLimit).mockResolvedValueOnce(true).mockResolvedValueOnce(false)
    expect((await POST(request(clip()))).status).toBe(429)
    expect(checkRateLimit).toHaveBeenCalledWith('objections-voice-ip', '203.0.113.7', 100, 600)
    expect(checkRateLimit).toHaveBeenCalledWith('objections-voice-key', KEY, 20, 600)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('stops at the per-connection and site-wide daily caps', async () => {
    vi.mocked(checkRateLimit).mockResolvedValueOnce(true).mockResolvedValueOnce(true).mockResolvedValueOnce(false)
    expect((await POST(request(clip()))).status).toBe(429)
    expect(checkRateLimit).toHaveBeenCalledWith('objections-voice-ip-day', '203.0.113.7', 400, 86400)
    vi.mocked(checkRateLimit).mockReset()
    vi.mocked(checkRateLimit).mockResolvedValueOnce(true).mockResolvedValueOnce(true).mockResolvedValueOnce(true).mockResolvedValueOnce(false)
    expect((await POST(request(clip()))).status).toBe(429)
    expect(checkRateLimit).toHaveBeenCalledWith('objections-voice-day', 'all', 1500, 86400)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('does not count empty or oversized requests against the daily caps', async () => {
    await POST(request())
    await POST(request(clip(0)))
    const days = vi.mocked(checkRateLimit).mock.calls.filter(c => String(c[0]).endsWith('-day'))
    expect(days).toHaveLength(0)
  })

  it('refuses a declared oversized body before reading it', async () => {
    const big = new Request('http://x/api/objections/transcribe', {
      method: 'POST', headers: { 'x-board-key': KEY, 'content-length': String(3 * 1024 * 1024) }, body: 'x',
    })
    expect((await POST(big)).status).toBe(413)
    expect(checkRateLimit).not.toHaveBeenCalled()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('rejects missing, empty and oversized audio', async () => {
    expect((await POST(request())).status).toBe(400)
    expect((await POST(request(clip(0)))).status).toBe(400)
    const over = new Request('http://x/api/objections/transcribe', {
      method: 'POST', headers: { 'x-board-key': KEY, 'content-length': String(2 * 1024 * 1024 + 1000) },
      body: (() => { const f = new FormData(); f.append('audio', clip(2 * 1024 * 1024 + 1)); return f })(),
    })
    expect((await POST(over)).status).toBe(413)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('names the file after the recorder format (iPhone records mp4)', async () => {
    await POST(request(clip(10, 'audio/mp4')))
    expect((sent().get('file') as File).name).toBe('objection.mp4')
  })

  it('reports provider failures and silence without inventing text', async () => {
    fetchMock.mockResolvedValueOnce(new Response('x', { status: 500 }))
    expect((await POST(request(clip()))).status).toBe(502)
    fetchMock.mockRejectedValueOnce(new Error('network'))
    expect((await POST(request(clip()))).status).toBe(502)
    fetchMock.mockResolvedValueOnce(Response.json({ text: '   ' }))
    expect((await POST(request(clip()))).status).toBe(422)
  })

  it('caps the text at the objection limit', async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ text: 'ا'.repeat(800) }))
    expect((await (await POST(request(clip()))).json()).text).toHaveLength(500)
  })
})
