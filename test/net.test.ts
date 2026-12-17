import { afterEach, describe, expect, it, vi } from 'vitest'
import { locale, m } from '../src/i18n/index.ts'
import { describeError, getJson, getText, HttpError, retryAtFrom } from '../src/net.ts'

describe('retryAtFrom', () => {
	const now = 1_000_000

	it('reads Retry-After in seconds', () => {
		expect(retryAtFrom(new Headers({ 'retry-after': '30' }), now)).toBe(now + 30_000)
	})

	it('prefers a valid Retry-After delay when the rate limit reset disagrees', () => {
		const headers = new Headers({
			'retry-after': '1800',
			'x-ratelimit-remaining': '0',
			'x-ratelimit-reset': '3600',
		})
		expect(retryAtFrom(headers, now)).toBe(now + 1_800_000)
		headers.set('retry-after', '1e100')
		expect(retryAtFrom(headers, now)).toBe(3_600_000)
	})

	it('reads the GitHub rate limit reset when no requests remain', () => {
		const headers = new Headers({ 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '2000' })
		expect(retryAtFrom(headers, now)).toBe(2_000_000)
	})

	it('ignores the reset time while requests remain', () => {
		const headers = new Headers({ 'x-ratelimit-remaining': '7', 'x-ratelimit-reset': '2000' })
		expect(retryAtFrom(headers, now)).toBeUndefined()
	})

	it('ignores missing, zero, negative and unrepresentable retry times', () => {
		for (const value of ['', '0', '-5', 'late', '1e100']) {
			const headers = new Headers({
				'retry-after': value,
				'x-ratelimit-remaining': '0',
				'x-ratelimit-reset': value,
			})
			expect(retryAtFrom(headers, now)).toBeUndefined()
		}
		expect(retryAtFrom(new Headers({ 'x-ratelimit-reset': '1200' }), now)).toBeUndefined()
	})
})

describe('browser feeds', () => {
	const url = 'https://example.org/stories'

	afterEach(() => {
		vi.restoreAllMocks()
		vi.unstubAllGlobals()
	})

	it('requests JSON without credentials or a referrer and respects the caller’s priority', async () => {
		const payload = { title: 'Kopfhörer' }
		const fetch = vi.fn().mockResolvedValue(Response.json(payload))
		vi.stubGlobal('fetch', fetch)
		const timeout = vi.spyOn(AbortSignal, 'timeout')
		await expect(getJson(url, { priority: 'low' })).resolves.toEqual(payload)
		expect(timeout).toHaveBeenCalledWith(12_000)
		expect(fetch).toHaveBeenCalledExactlyOnceWith(url, {
			credentials: 'omit',
			referrerPolicy: 'no-referrer',
			headers: { Accept: 'application/json' },
			priority: 'low',
			signal: timeout.mock.results[0]?.value,
		})
	})

	it('carries the HTTP status and retry time to the localized rate-limit message', async () => {
		const now = new Date(2026, 11, 17, 9, 2).getTime()
		vi.spyOn(Date, 'now').mockReturnValue(now)
		const fetch = vi.fn().mockResolvedValue(
			new Response('busy', {
				status: 429,
				headers: { 'Retry-After': '60' },
			})
		)
		vi.stubGlobal('fetch', fetch)
		const error = await getText(url, { priority: 'high' }, 'text/xml').catch(
			(reason: unknown) => reason
		)
		expect(error).toBeInstanceOf(HttpError)
		expect(error).toMatchObject({
			name: 'HttpError',
			status: 429,
			message: 'HTTP 429',
			retryAt: now + 60_000,
		})
		const time = new Date(now + 60_000).toLocaleTimeString(locale, {
			hour: '2-digit',
			minute: '2-digit',
		})
		expect(describeError(error)).toBe(m.feed.retryAt.replace('{time}', time))
		expect(fetch).toHaveBeenCalledExactlyOnceWith(
			url,
			expect.objectContaining({ headers: { Accept: 'text/xml' }, priority: 'high' })
		)
	})
})

describe('describeError', () => {
	it('explains rate limits', () => {
		expect(describeError(new HttpError(429), true)).toBe(m.feed.limited)
		expect(describeError(new HttpError(403, Date.now() + 60_000), true)).toContain(
			'Try again after'
		)
	})

	it('reports other HTTP errors with their status', () => {
		expect(describeError(new HttpError(503), true)).toContain('HTTP error 503')
	})

	it('distinguishes offline, timeout and unreachable', () => {
		expect(describeError(new TypeError('Failed to fetch'), false)).toContain('offline')
		expect(describeError(new DOMException('timed out', 'TimeoutError'), true)).toContain('too long')
		expect(describeError(new TypeError('Failed to fetch'), true)).toContain('could not reach')
		expect(describeError(new DOMException('cancelled', 'AbortError'), true)).toBe(m.feed.unreadable)
		expect(describeError(new Error('TimeoutError'), true)).toBe(m.feed.unreadable)
		expect(describeError(new SyntaxError('invalid JSON'), true)).toBe(m.feed.unreadable)
	})
})
