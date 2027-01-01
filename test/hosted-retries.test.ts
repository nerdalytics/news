import { stderr } from 'node:process'
import { afterEach, expect, it, vi } from 'vitest'
import { getJson, getText } from '../scripts/hosted/lib.mjs'

const url = 'https://example.com/feed'
const captureRetry = () => vi.spyOn(stderr, 'write').mockReturnValue(true)
const failure = (status: number, value?: string) =>
	new Response('busy', { status, headers: value ? { 'Retry-After': value } : {} })

afterEach(() => {
	vi.useRealTimers()
	vi.unstubAllEnvs()
	vi.restoreAllMocks()
	vi.unstubAllGlobals()
})

it.each([
	[429, '2'],
	[503, 'Thu, 17 Dec 2026 08:00:02 GMT'],
	[403, '2'],
] as const)('waits for Retry-After on HTTP %i', async (status, value) => {
	vi.useFakeTimers()
	vi.setSystemTime(new Date('2026-12-17T08:00:00Z'))
	const warn = captureRetry()
	const fetch = vi
		.fn()
		.mockResolvedValueOnce(failure(status, value))
		.mockResolvedValueOnce(new Response('ok'))
	vi.stubGlobal('fetch', fetch)
	const result = getText(url)
	await vi.advanceTimersByTimeAsync(1999)
	expect(warn).toHaveBeenCalledExactlyOnceWith(
		expect.stringContaining(`example.com answered HTTP ${status}, retrying once after 2000 ms`)
	)
	expect(fetch).toHaveBeenCalledTimes(1)
	await vi.advanceTimersByTimeAsync(1)
	expect(await result).toBe('ok')
	expect(fetch).toHaveBeenCalledTimes(2)
})

it.each([
	[403, undefined],
	[429, undefined],
	[429, '-1'],
	[429, '1.5'],
	[429, '121'],
	[503, 'invalid'],
	[404, '1'],
] as const)('stops on HTTP %i with Retry-After %s', async (status, value) => {
	const fetch = vi.fn().mockResolvedValue(failure(status, value))
	vi.stubGlobal('fetch', fetch)
	await expect(getText(url)).rejects.toThrow(`HTTP ${status}`)
	expect(fetch).toHaveBeenCalledTimes(1)
})

it('shares the time spent waiting across both Smol Launch requests', async () => {
	const warn = captureRetry()
	const { default: load } = await import('../scripts/hosted/sources/smollaunch.mjs')
	vi.useFakeTimers()
	vi.stubEnv('HOSTED_FETCH_DEADLINE_MS', String(Date.now() + 240_000))
	const fetch = vi
		.fn()
		.mockResolvedValueOnce(failure(429, '120'))
		.mockResolvedValueOnce(Response.json({ launch_periods: [{ status: 'active', slug: 'today' }] }))
		.mockResolvedValueOnce(failure(503, '110'))
	vi.stubGlobal('fetch', fetch)
	const result = expect(load()).rejects.toThrow('retry budget')
	await vi.advanceTimersByTimeAsync(120_000)
	await result
	expect(fetch).toHaveBeenCalledTimes(3)
	expect(warn).toHaveBeenCalledExactlyOnceWith(
		'smollaunch.com answered HTTP 429, retrying once after 120000 ms\n'
	)
})

it('allows exactly enough time for the wait and a full retry with a fresh signal', async () => {
	const warn = captureRetry()
	vi.useFakeTimers()
	vi.stubEnv('HOSTED_FETCH_DEADLINE_MS', String(Date.now() + 22_000))
	vi.stubEnv('GITHUB_REPOSITORY', 'nerdalytics/news')
	const fetch = vi
		.fn()
		.mockResolvedValueOnce(failure(429, '2'))
		.mockResolvedValueOnce(new Response('done'))
	vi.stubGlobal('fetch', fetch)
	const pending = getText(url)
	await vi.advanceTimersByTimeAsync(2000)
	await expect(pending).resolves.toBe('done')
	expect(fetch.mock.calls[1]?.[1].signal).not.toBe(fetch.mock.calls[0]?.[1].signal)
	expect(fetch.mock.calls[1]?.[1].headers['User-Agent']).toBe(
		'feed-fetcher (+https://github.com/nerdalytics/news)'
	)
	expect(warn).toHaveBeenCalledExactlyOnceWith(
		'example.com answered HTTP 429, retrying once after 2000 ms\n'
	)
})

it('stops at the deadline even when it coincides exactly with the clock', async () => {
	vi.useFakeTimers()
	vi.stubEnv('HOSTED_FETCH_DEADLINE_MS', String(Date.now()))
	const fetch = vi.fn().mockResolvedValue(new Response('late'))
	vi.stubGlobal('fetch', fetch)
	await expect(getText(url)).rejects.toThrow('deadline')
	expect(fetch).not.toHaveBeenCalled()
})

it('shortens the request timeout to the remaining workflow budget', async () => {
	vi.useFakeTimers()
	vi.stubEnv('HOSTED_FETCH_DEADLINE_MS', String(Date.now() + 3500))
	const timeout = vi.spyOn(AbortSignal, 'timeout')
	vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('ok')))
	await expect(getText(url)).resolves.toBe('ok')
	expect(timeout).toHaveBeenCalledWith(3500)
})

it.each(['0', 'invalid'])(
	'rejects expired or invalid deadline %s before fetching',
	async (deadline) => {
		vi.stubEnv('HOSTED_FETCH_DEADLINE_MS', deadline)
		const fetch = vi.fn()
		vi.stubGlobal('fetch', fetch)
		await expect(getText(url)).rejects.toThrow('deadline')
		expect(fetch).not.toHaveBeenCalled()
	}
)

it('handles empty error bodies on both attempts and keeps the final status', async () => {
	const warn = captureRetry()
	vi.stubEnv('GITHUB_REPOSITORY', undefined)
	const fetch = vi
		.fn()
		.mockResolvedValueOnce(new Response(null, { status: 429, headers: { 'retry-after': '0' } }))
		.mockResolvedValueOnce(new Response(null, { status: 503 }))
	vi.stubGlobal('fetch', fetch)
	await expect(getText(url)).rejects.toThrow('HTTP 503 after retry')
	expect(fetch.mock.calls[0]?.[1].headers['User-Agent']).toBe('feed-fetcher')
	expect(warn).toHaveBeenCalledExactlyOnceWith(
		'example.com answered HTTP 429, retrying once after 0 ms\n'
	)
})

it('stops after one retry and preserves the query body', async () => {
	const warn = captureRetry()
	const fetch = vi
		.fn()
		.mockResolvedValueOnce(failure(429, '0'))
		.mockResolvedValueOnce(failure(503, '0'))
	vi.stubGlobal('fetch', fetch)
	const query = { method: 'POST', body: '{"query":"{ posts { id } }"}' }
	await expect(getJson(url, query)).rejects.toThrow('HTTP 503')
	expect(fetch).toHaveBeenCalledTimes(2)
	expect(fetch).toHaveBeenLastCalledWith(url, expect.objectContaining(query))
	expect(warn).toHaveBeenCalledExactlyOnceWith(
		'example.com answered HTTP 429, retrying once after 0 ms\n'
	)
})
