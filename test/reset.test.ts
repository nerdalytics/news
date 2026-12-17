import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readCookie, writeCookie } from '../src/cookies.ts'
import { startFresh } from '../src/reset.ts'

describe('startFresh', () => {
	beforeEach(() => {
		vi.stubGlobal('location', { ...location, pathname: '/news/', replace: vi.fn() })
	})

	afterEach(() => {
		vi.restoreAllMocks()
		vi.unstubAllGlobals()
	})

	it('clears cookies and returns to the start page even when storage is denied', async () => {
		writeCookie('thenews_theme', 'dark')
		vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
			throw new DOMException('Blocked', 'SecurityError')
		})
		await startFresh()
		expect(readCookie('thenews_theme')).toBeUndefined()
		expect(location.replace).toHaveBeenCalledWith('/news/')
	})

	it('deletes the settings cookies and everything the app stored', async () => {
		writeCookie('thenews_sources', 'hn.github')
		writeCookie('thenews_theme', 'dark')
		writeCookie('thenews_language', 'fr')
		writeCookie('thenews_layout', 'columns')
		localStorage.setItem('thenews:feed:v1:hn', '{}')
		localStorage.setItem('thenews:read:v1', '[]')
		localStorage.setItem('thenews:blocked:v1', '["slate.com"]')
		localStorage.setItem('another-app', 'keep')

		await startFresh()

		expect(readCookie('thenews_sources')).toBeUndefined()
		expect(readCookie('thenews_theme')).toBeUndefined()
		expect(readCookie('thenews_language')).toBeUndefined()
		expect(readCookie('thenews_layout')).toBeUndefined()
		expect(Object.keys(localStorage)).toEqual(['another-app'])
		expect(location.replace).toHaveBeenCalledWith('/news/')
	})
})
