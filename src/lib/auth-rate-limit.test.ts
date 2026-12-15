import { beforeEach, describe, expect, it, vi } from 'vitest'
const m = vi.hoisted(() => ({ rpc: vi.fn(), blobs: vi.fn() }))
vi.mock('./supabase-admin', () => ({ createAdminClient: () => ({ rpc: (n: string, a: unknown) => ({ abortSignal: () => m.rpc(n, a) }) }) }))
vi.mock('./rate-limit', () => ({ checkRateLimit: m.blobs }))
import { checkAuthRateLimits } from './auth-rate-limit'

const checks = [{ bucket: 'ip', key: '1.1.1.1', limit: 30 }, { bucket: 'num', key: '0790', limit: 8 }]
beforeEach(() => { vi.resetAllMocks(); vi.spyOn(console, 'warn').mockImplementation(() => {}) })

describe('checkAuthRateLimits', () => {
  it('asks the database once, in order, and takes its answer', async () => {
    for (const answer of [true, false]) {
      m.rpc.mockResolvedValue({ data: answer, error: null })
      expect(await checkAuthRateLimits(checks)).toBe(answer)
    }
    expect(m.rpc).toHaveBeenCalledWith('check_auth_rate_limits', { p_keys: ['ip:1.1.1.1', 'num:0790'], p_limits: [30, 8], p_window_sec: 600 })
    expect(m.blobs).not.toHaveBeenCalled()
  })
  it('still limits, in the same order, when the database cannot answer', async () => {
    for (const broken of [() => m.rpc.mockResolvedValue({ data: null, error: { code: 'PGRST202' } }), () => m.rpc.mockRejectedValue(new Error('down')), () => m.rpc.mockResolvedValue({ data: null, error: null })]) {
      broken(); m.blobs.mockReset().mockResolvedValue(true)
      expect(await checkAuthRateLimits(checks)).toBe(true)
      expect(m.blobs.mock.calls).toEqual([['ip', '1.1.1.1', 30, 600], ['num', '0790', 8, 600]])
      m.blobs.mockReset().mockResolvedValue(false)
      expect(await checkAuthRateLimits(checks)).toBe(false)
      expect(m.blobs).toHaveBeenCalledTimes(1)
    }
  })
})
