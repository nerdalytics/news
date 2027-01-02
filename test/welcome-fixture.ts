import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, vi } from 'vitest'
import { localizeHtml } from '../scripts/localize-html.ts'
import { requiredElement } from './required.ts'

export const html = localizeHtml(readFileSync('welcome/index.html', 'utf8'))
export let redraw: () => void
export let visibility: (entries: { target: Element; isIntersecting: boolean }[]) => void

beforeEach(async () => {
	vi.resetModules()
	history.replaceState(null, '', '/news/welcome/')
	document.body.innerHTML = new DOMParser().parseFromString(html, 'text/html').body.innerHTML
	vi.stubGlobal('matchMedia', () => ({ matches: true }))
	vi.stubGlobal(
		'IntersectionObserver',
		class {
			constructor(change: typeof visibility) {
				visibility = change
			}
			observe = vi.fn()
		}
	)
	vi.stubGlobal(
		'ResizeObserver',
		class {
			constructor(change: typeof redraw) {
				redraw = change
			}
			observe = vi.fn()
		}
	)
	vi.stubGlobal('fetch', vi.fn())
	localStorage.setItem('thenews:stats:v1', '{"hn":{}}')
	await import('../src/welcome/main.ts')
}, 30_000)
afterEach(() => {
	if (vi.mocked(fetch).mock.calls.length) throw new Error('Unexpected request from the demo')
	if (localStorage.length !== 1 || localStorage.getItem('thenews:stats:v1') !== '{"hn":{}}')
		throw new Error('Demo changed reader data')
	if (document.cookie !== '') throw new Error('Demo wrote cookies')
	vi.unstubAllGlobals()
	document.body.replaceChildren()
	localStorage.clear()
})
export function tap(selector: string) {
	requiredElement<HTMLButtonElement>(selector).click()
}
