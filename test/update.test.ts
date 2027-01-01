import { setImmediate } from 'node:timers/promises'
import { afterEach, expect, it, vi } from 'vitest'
import { MINUTE } from '../src/time.ts'
import { watchForUpdates } from '../src/update.ts'

afterEach(() => {
	vi.restoreAllMocks()
	vi.unstubAllGlobals()
	sessionStorage.clear()
})

it('checks when returning to the reader, throttles checks and reloads only once per new build', async () => {
	const now = vi.spyOn(performance, 'now').mockReturnValue(10)
	const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
	const version = (build: string) => Response.json({ build })
	const next = 'fedcba654321'
	const fetch = vi
		.fn()
		.mockResolvedValueOnce(version(__BUILD_ID__))
		.mockResolvedValueOnce(version('invalid'))
		.mockResolvedValueOnce(new Response(' '.repeat(1024) + JSON.stringify({ build: next })))
		.mockResolvedValueOnce(new Response(null, { status: 503 }))
		.mockResolvedValueOnce(version(next))
		.mockResolvedValueOnce(version(next))
		.mockResolvedValueOnce(version('111111111111'))
	vi.stubGlobal('fetch', fetch)
	const reload = vi.fn()
	watchForUpdates(reload)
	const show = () => document.dispatchEvent(new Event('visibilitychange'))
	show()
	visibility.mockReturnValue('visible')
	window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: false }))
	expect(fetch).not.toHaveBeenCalled()
	window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }))
	expect(fetch).toHaveBeenCalledExactlyOnceWith(new URL('version.json', location.href), {
		cache: 'no-store',
	})
	now.mockReturnValue(10 + 10 * MINUTE - 1)
	show()
	expect(fetch).toHaveBeenCalledTimes(1)
	const checkAgain = async (interval: number, expectedReloads: number) => {
		now.mockReturnValue(10 + interval * 10 * MINUTE)
		show()
		await setImmediate()
		expect(fetch).toHaveBeenCalledTimes(interval + 1)
		expect(reload).toHaveBeenCalledTimes(expectedReloads)
	}
	await checkAgain(1, 0)
	await checkAgain(2, 0)
	await checkAgain(3, 0)
	await checkAgain(4, 1)
	await checkAgain(5, 1)
	await checkAgain(6, 2)
})
