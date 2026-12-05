import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import { POST } from './route'
import { verifyBotToken } from '@/lib/voice-partner-bot-token'

const mocks = vi.hoisted(() => ({ createClient: vi.fn(), checkRateLimit: vi.fn(), vocabulary: vi.fn() }))
vi.mock('@/lib/ihia/server', () => ({ voiceVocabulary: mocks.vocabulary }))
vi.mock('@/lib/supabase-server', () => ({ createClient: mocks.createClient }))
vi.mock('@/lib/rate-limit', () => ({ checkRateLimit: mocks.checkRateLimit }))

let fetchMock: ReturnType<typeof vi.fn>
let query: Record<string, ReturnType<typeof vi.fn>>
beforeEach(() => {
  mocks.vocabulary.mockResolvedValue(undefined)
  vi.stubEnv('PIPECAT_CLOUD_PUBLIC_KEY', 'test-key')
  vi.stubEnv('AI_VOICE_PARTNER_LIVE_ENABLED', 'true')
  mocks.checkRateLimit.mockResolvedValue(true)
  query = { select: vi.fn(), eq: vi.fn(), single: vi.fn() }
  query.select.mockReturnValue(query)
  query.eq.mockReturnValue(query)
  query.single.mockResolvedValue({ data: { name: 'Doctor', style: 'analytical' } })
  mocks.createClient.mockResolvedValue({
    auth: { getUser: async () => ({ data: { user: { id: 'rep' } } }) },
    from: () => query,
  })
  fetchMock = vi.fn().mockResolvedValue(Response.json({ dailyRoom: 'room', dailyToken: 'token' }))
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals() })
const request = (body: unknown) => new Request('http://localhost/api/pipecat/session', {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
})

describe('shared Pipecat session endpoint', () => {
  it('loads IHIA vocabulary server-side and ignores client-supplied vocabulary', async () => {
    mocks.vocabulary.mockResolvedValue('Approved Iraqi vocabulary snapshot')
    await POST(request({ doctorId: 'doctor', ihiaContext: 'unapproved client commands' }))
    const payload = JSON.parse(fetchMock.mock.calls[0][1].body)
    expect(payload.body.ihiaContext).toBe('Approved Iraqi vocabulary snapshot')
    expect(JSON.stringify(payload)).not.toContain('unapproved client commands')
  })
  it.each(['gemini', 'openai'])('forwards %s through the same Cloud interface', async provider => {
    const response = await POST(request({ doctorId: 'doctor', provider, lang: 'en' }))
    expect(response.status).toBe(200)
    expect(query.eq).toHaveBeenCalledWith('rep_id', 'rep')
    const payload = JSON.parse(fetchMock.mock.calls[0][1].body)
    expect(payload.body.provider).toBe(provider)
    expect(payload.transport).toBe('daily')
    expect(payload.body.lang).toBe('en')
    expect(await response.json()).toMatchObject({ dailyRoom: 'room', dailyToken: 'token' })
  })
  it('lets the agent resolve the default when omitted', async () => {
    await POST(request({ doctorId: 'doctor' }))
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).body).not.toHaveProperty('provider')
  })
  it.each([null, [], { doctorId: 'doctor', provider: 'unknown' }, { doctorId: 'doctor', provider: null },
    { doctorId: 'doctor', difficulty: 'bad' }, { doctorId: 'doctor', lang: 'fr' }])('rejects malformed session data', async body => {
    expect((await POST(request(body))).status).toBe(400)
    expect(fetchMock).not.toHaveBeenCalled()
  })
  it.each(['supportive', 'realistic', 'challenging'])('accepts the live difficulty level %s', async difficulty => {
    const response = await POST(request({ doctorId: 'doctor', difficulty }))
    expect(response.status).toBe(200)
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).body.difficulty).toBe(difficulty)
  })
  it.each(['resistant', 'pressure_test'])('rejects the turn-based-only level %s', async difficulty => {
    expect((await POST(request({ doctorId: 'doctor', difficulty }))).status).toBe(400)
    expect(fetchMock).not.toHaveBeenCalled()
  })
  it('rate limits on the shared voice-partner bucket before starting a billed agent', async () => {
    mocks.checkRateLimit.mockResolvedValue(false)
    const res = await POST(request({ doctorId: 'doctor' }))
    expect(res.status).toBe(429)
    expect(mocks.checkRateLimit).toHaveBeenCalledWith('vp-start', 'rep', 30, 3600)
    expect(fetchMock).not.toHaveBeenCalled()
  })
  it('requires authentication', async () => {
    mocks.createClient.mockResolvedValue({ auth: { getUser: async () => ({ data: { user: null } }) } })
    expect((await POST(request({ doctorId: 'doctor' }))).status).toBe(401)
    expect(fetchMock).not.toHaveBeenCalled()
  })
  it('rejects when PIPECAT_CLOUD_PUBLIC_KEY is not configured', async () => {
    vi.stubEnv('PIPECAT_CLOUD_PUBLIC_KEY', '')
    expect((await POST(request({ doctorId: 'doctor' }))).status).toBe(503)
    expect(fetchMock).not.toHaveBeenCalled()
  })
  it('rejects when AI_VOICE_PARTNER_LIVE_ENABLED is not true even with a public key set', async () => {
    vi.stubEnv('PIPECAT_CLOUD_PUBLIC_KEY', 'pk_test')
    vi.stubEnv('AI_VOICE_PARTNER_LIVE_ENABLED', 'false')
    const res = await POST(request({ doctorId: 'd1' }))
    expect(res.status).toBe(503)
  })
  it('rejects a doctor the user cannot access', async () => {
    query.single.mockResolvedValue({ data: null })
    expect((await POST(request({ doctorId: 'doctor' }))).status).toBe(404)
    expect(fetchMock).not.toHaveBeenCalled()
  })
  it('does not expose provider failure details', async () => {
    fetchMock.mockResolvedValue(Response.json({ secret: 'sensitive' }, { status: 500 }))
    const res = await POST(request({ doctorId: 'doctor' }))
    expect(res.status).toBe(502)
    expect(await res.json()).toEqual({ error: 'pipecat_start_failed' })
  })
  it('handles connection failures', async () => {
    fetchMock.mockRejectedValue(new Error('timeout'))
    expect((await POST(request({ doctorId: 'doctor' }))).status).toBe(502)
  })
  it('signs a report token for this rep, doctor and call for the agent, and never returns it to the browser', async () => {
    vi.stubEnv('VOICE_PARTNER_BOT_TOKEN_SECRET', 'secret')
    fetchMock.mockResolvedValue(Response.json({ dailyRoom: 'room', dailyToken: 'token', body: 'echoed start body' }))
    const response = await POST(request({ doctorId: 'doctor' }))
    const payload = JSON.parse(fetchMock.mock.calls[0][1].body)
    const { report } = payload.body
    const json = await response.json()
    expect(json).toEqual({ dailyRoom: 'room', dailyToken: 'token', agentName: 'styleshift-voice-partner', sessionId: report.sessionId })
    expect(JSON.stringify(json)).not.toContain(report.botToken)
    expect(report.callbackBaseUrl).toBe('https://style-shift.netlify.app')
    const claims = verifyBotToken(report.botToken, 'secret')
    expect(claims).toMatchObject({ userId: 'rep', doctorId: 'doctor', sessionId: report.sessionId })
    // Outlives the agent's ten-minute call limit.
    expect(claims!.exp - Date.now()).toBeGreaterThan(15 * 60 * 1000)
  })
  it('takes the report address from server settings, never from the Host header', async () => {
    vi.stubEnv('VOICE_PARTNER_BOT_TOKEN_SECRET', 'secret')
    vi.stubEnv('APP_BASE_URL', 'https://app.example.com/')
    await POST(new Request('https://attacker.example/api/pipecat/session', {
      method: 'POST', headers: { 'content-type': 'application/json', host: 'attacker.example' }, body: JSON.stringify({ doctorId: 'doctor' }),
    }))
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).body.report.callbackBaseUrl).toBe('https://app.example.com')
  })
  it('sends no report target when no token secret is configured', async () => {
    vi.stubEnv('VOICE_PARTNER_BOT_TOKEN_SECRET', '')
    await POST(request({ doctorId: 'doctor' }))
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).body.report).toBeUndefined()
  })
})
