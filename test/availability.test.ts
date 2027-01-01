import { beforeEach, describe, expect, it, vi } from 'vitest'
import { sourceById } from '../src/sources/index.ts'
import { required } from './required.ts'

const HOUR = 60 * 60 * 1000
const lobsters = required(sourceById('lobsters'))
const github = required(sourceById('github'))

function load(): Promise<typeof import('../src/availability.ts')> {
	vi.resetModules()
	return import('../src/availability.ts')
}

beforeEach(() => {
	localStorage.clear()
})

describe('source availability', () => {
	it('recovers availability after a corrupt cache and a failed storage write', async () => {
		localStorage.setItem('thenews:hosted:v1', '{')
		const availability = await load()
		expect(availability.isAvailable(lobsters)).toBe(false)
		vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => {
			throw new DOMException('Full', 'QuotaExceededError')
		})
		const now = Date.now()
		availability.setGeneratedAt('lobsters', now)
		expect(availability.isAvailable(lobsters)).toBe(true)
		expect(localStorage.getItem('thenews:hosted:v1')).toBe('{')
		availability.setGeneratedAt('lobsters', now - HOUR)
		expect((await load()).generatedAt('lobsters')).toBe(now - HOUR)
	})

	it('always lists a direct source', async () => {
		expect((await load()).isAvailable(github)).toBe(true)
	})

	it('hides a hosted source until a feed has been read', async () => {
		const availability = await load()
		expect(availability.isAvailable(lobsters)).toBe(false)
		availability.setGeneratedAt('lobsters', Date.now() - HOUR)
		expect(availability.isAvailable(lobsters)).toBe(true)
	})

	it('remembers the state across page loads', async () => {
		;(await load()).setGeneratedAt('lobsters', Date.now() - HOUR)
		expect((await load()).isAvailable(lobsters)).toBe(true)
	})

	it('hides a hosted source whose feed is older than the limit', async () => {
		const availability = await load()
		availability.setGeneratedAt('lobsters', Date.now() - availability.HOSTED_MAX_AGE_MS - HOUR)
		expect(availability.isAvailable(lobsters)).toBe(false)
	})

	it('hides a hosted source again when its feed is gone', async () => {
		const availability = await load()
		availability.setGeneratedAt('lobsters', Date.now())
		availability.setGeneratedAt('lobsters', undefined)
		expect(availability.isAvailable(lobsters)).toBe(false)
	})
})

describe('availability notifications', () => {
	it('makes feed status available immediately and groups network updates by frame', async () => {
		const availability = await load()
		const listener = vi.fn()
		availability.onAvailabilityChange(listener)
		const frames: FrameRequestCallback[] = []
		vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) =>
			frames.push(callback)
		)
		try {
			const now = Date.now()
			availability.setGeneratedAt('lobsters', now, 'frame')
			availability.setGeneratedAt('techcrunch', now, 'frame')
			expect(availability.isAvailable(lobsters)).toBe(true)
			expect(listener).not.toHaveBeenCalled()
			expect(frames).toHaveLength(1)
			frames.shift()?.(0)
			expect(listener).toHaveBeenCalledExactlyOnceWith(new Set(['lobsters', 'techcrunch']))
			availability.setGeneratedAt('lobsters', undefined, 'frame')
			expect(availability.isAvailable(lobsters)).toBe(false)
			frames.shift()?.(16)
			expect(listener).toHaveBeenLastCalledWith(new Set(['lobsters']))
		} finally {
			vi.unstubAllGlobals()
		}
	})

	it('reports only changes between available and hidden', async () => {
		const availability = await load()
		const listener = vi.fn()
		availability.onAvailabilityChange(listener)
		availability.setGeneratedAt('lobsters', Date.now() - HOUR)
		expect(listener).toHaveBeenCalledTimes(1)
		availability.setGeneratedAt('lobsters', Date.now())
		expect(listener).toHaveBeenCalledTimes(1)
		availability.setGeneratedAt('lobsters', undefined)
		expect(listener).toHaveBeenCalledTimes(2)
	})
})
