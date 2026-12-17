import { afterEach, expect, it, vi } from 'vitest'

afterEach(() => {
	vi.restoreAllMocks()
	vi.unstubAllGlobals()
	vi.resetModules()
	delete document.documentElement.dataset.theme
})

it.each([
	[false, false, 'welcome'],
	[true, false, 'app'],
	[false, true, 'app'],
] as const)(
	'routes a fresh launch with standalone media %s and Safari standalone %s',
	async (media, standalone, page) => {
		const replace = vi.fn()
		const url = new URL('https://example.org/news/?ref=share&drop=1')
		vi.stubGlobal('location', Object.assign(url, { replace }))
		vi.stubGlobal('matchMedia', () => ({ matches: media }))
		vi.stubGlobal('navigator', { standalone })
		await import('../src/entry.ts')
		expect(replace).toHaveBeenCalledExactlyOnceWith(
			new URL(`https://example.org/news/${page}/?ref=share`)
		)
	}
)

it.each([
	['other=1; thenews_theme=dark', 'dark'],
	['thenews_theme=light; other=dark', 'light'],
	['thenews_theme=dark-mode', undefined],
	['other_thenews_theme=light', undefined],
])('applies the splash theme from %s before the reader starts', async (cookie, theme) => {
	vi.spyOn(document, 'cookie', 'get').mockReturnValue(cookie)
	await vi.importActual('../app/theme.js')
	expect(document.documentElement.dataset.theme).toBe(theme)
})

it('keeps the system theme if reading cookies fails', async () => {
	vi.spyOn(document, 'cookie', 'get').mockImplementation(() => {
		throw new Error('denied')
	})
	await vi.importActual('../app/theme.js')
	expect(document.documentElement.dataset.theme).toBeUndefined()
})
