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
import { getSettings, subscribe, updateSettings } from '../src/settings.ts'

afterEach(() => {
	vi.restoreAllMocks()
	vi.unstubAllGlobals()
	localStorage.clear()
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

it('round trips a legacy cookie without double encoding percent signs or delimiters', () => {
	const value = 'français=50% ; 📰'
	replaceCookie('thenews_theme', value)
	expect(document.cookie).toContain(`thenews_theme=${encodeURIComponent(value)}`)
	expect(readCookie('thenews_theme')).toBe(value)
	replaceCookie('thenews_theme', null)
	expect(readCookie('thenews_theme')).toBeUndefined()
})

it('treats denied cookie access as absent preferences', () => {
	vi.spyOn(document, 'cookie', 'get').mockImplementation(() => {
		throw new DOMException('Blocked', 'SecurityError')
	})
	expect(readCookie('thenews_theme')).toBeUndefined()
})

function denyWrite(): never {
	throw new DOMException('Blocked', 'SecurityError')
}

it('keeps the rest of a settings patch and notifies once when a cookie write fails', () => {
	const notify = vi.fn()
	subscribe(notify)
	vi.spyOn(document, 'cookie', 'set').mockImplementation(denyWrite)
	const patch = { theme: 'dark', blocked: ['example.org'] } as const
	updateSettings(patch)
	expect(getSettings()).toMatchObject(patch)
	expect(localStorage.getItem('thenews:blocked:v1')).toBe('["example.org"]')
	expect(notify).toHaveBeenCalledOnce()
	expect(notify).toHaveBeenCalledWith(getSettings())
})

it('tries document cookies when Cookie Store throws synchronously', () => {
	vi.stubGlobal('cookieStore', { set: denyWrite })
	writeCookie('thenews_theme', 'dark')
	expect(readCookie('thenews_theme')).toBe('dark')
})

it('contains a denied fallback after a rejected preference write but propagates restore errors', async () => {
	vi.stubGlobal('cookieStore', { set: vi.fn().mockRejectedValue(new Error('unavailable')) })
	const setter = vi.spyOn(document, 'cookie', 'set').mockImplementation(denyWrite)
	writeCookie('thenews_theme', 'dark')
	await Promise.resolve()
	expect(setter).toHaveBeenCalledOnce()
	expect(() => replaceCookie('thenews_theme', 'dark')).toThrow('Blocked')
})
