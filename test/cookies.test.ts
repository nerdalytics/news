import { afterEach, expect, it, vi } from 'vitest'
import {
	deleteCookie,
	encodeCookie,
	onCookieChange,
	parseCookies,
	readCookie,
	replaceCookie,
	writeCookie,
} from '../src/cookies.ts'

afterEach(() => {
	vi.restoreAllMocks()
	vi.unstubAllGlobals()
	replaceCookie('thenews_theme', null)
})

it('counts bytes after encoding and ignores malformed or duplicate values', () => {
	const limit = 'a'.repeat(4094)
	expect(encodeCookie('a', limit)).toBe(limit)
	expect(encodeCookie('a', `${limit}b`)).toBeUndefined()
	expect(encodeCookie('a', 'ü'.repeat(700))).toBeUndefined()
	expect(encodeCookie('a', '\ud800')).toBeUndefined()
	expect(encodeCookie('a', 'line\nbreak')).toBeUndefined()
	expect(parseCookies(`a=${limit}; a=second; b=%ZZ; c=a%3Db; =bad; d=%0A; e=${limit}a`)).toEqual(
		new Map([
			['a', limit],
			['c', 'a=b'],
		])
	)
})

it('falls back to document cookies when the Cookie Store API rejects a write or deletion', async () => {
	const api = {
		set: vi.fn().mockRejectedValue(new Error('unavailable')),
		delete: vi.fn().mockRejectedValue(new Error('unavailable')),
	}
	vi.stubGlobal('cookieStore', api)
	writeCookie('thenews_theme', 'dark')
	await Promise.resolve()
	expect(api.set).toHaveBeenCalledOnce()
	expect(readCookie('thenews_theme')).toBe('dark')
	await deleteCookie('thenews_theme')
	expect(api.delete).toHaveBeenCalledOnce()
	expect(readCookie('thenews_theme')).toBeUndefined()
})

it('notifies once for a batch of watched changes and ignores unrelated cookies', () => {
	const store = new EventTarget()
	vi.stubGlobal('cookieStore', store)
	const notify = vi.fn()
	onCookieChange(['thenews_theme', 'thenews_sources'], notify)
	const change = (changed: string[], deleted: string[]) =>
		store.dispatchEvent(
			Object.assign(new Event('change'), {
				changed: changed.map((name) => ({ name })),
				deleted: deleted.map((name) => ({ name })),
			})
		)
	change(['unrelated', ''], ['other'])
	expect(notify).not.toHaveBeenCalled()
	change(['thenews_theme'], ['thenews_sources'])
	expect(notify).toHaveBeenCalledOnce()
	change([], ['thenews_sources'])
	expect(notify).toHaveBeenCalledTimes(2)
})
