import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { localizeHtml } from '../scripts/localize-html.ts'

const html = localizeHtml(readFileSync('welcome/index.html', 'utf8'))
let redraw: () => void
let visibility: (entries: { target: Element; isIntersecting: boolean }[]) => void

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
			observe() {}
		}
	)
	vi.stubGlobal(
		'ResizeObserver',
		class {
			constructor(change: typeof redraw) {
				redraw = change
			}
			observe() {}
		}
	)
	vi.stubGlobal('fetch', vi.fn())
	localStorage.setItem('thenews:stats:v1', '{"hn":{}}')
	await import('../src/welcome/main.ts')
}, 30_000)
afterEach(() => {
	expect(fetch).not.toHaveBeenCalled()
	expect({ ...localStorage }).toEqual({ 'thenews:stats:v1': '{"hn":{}}' })
	expect(document.cookie).toBe('')
	vi.unstubAllGlobals()
	document.body.replaceChildren()
	localStorage.clear()
})
function tap(selector: string) {
	document.querySelector<HTMLButtonElement>(selector)!.click()
}
it('previews samples through both source controls without a reader session', () => {
	tap('.tile[aria-label="GitHub"]')
	expect(document.querySelector('.sample-title strong')?.textContent).toBe('GitHub')
	expect(document.querySelector('.dock [aria-pressed=true]')?.getAttribute('aria-label')).toBe(
		'GitHub'
	)
	tap('.dock [aria-label="Mastodon"]')
	expect(document.querySelector('.sample-title strong')?.textContent).toBe('Mastodon')
	expect(document.querySelectorAll('.paths .selected')).toHaveLength(1)
})

it('routes preview lines to the nearest side of the phone and tracks selection and visibility', () => {
	const stage = document.querySelector<HTMLElement>('.stage')!
	const phone = stage.querySelector<HTMLElement>('.phone')!
	const [left, right] = stage.querySelectorAll<HTMLElement>('.tile')
	stage.getBoundingClientRect = () => new DOMRect(10, 20, 600, 400)
	phone.getBoundingClientRect = () => new DOMRect(210, 30, 200, 380)
	left!.getBoundingClientRect = () => new DOMRect(40, 200, 40, 40)
	right!.getBoundingClientRect = () => new DOMRect(540, 200, 40, 40)
	redraw()
	expect(stage.querySelector('.paths')?.getAttribute('viewBox')).toBe('0 0 600 400')
	const routes = stage.querySelectorAll('.paths g')
	const [start, end] = [...routes].slice(0, 2).map((group) => {
		const path = group.querySelector('path')?.getAttribute('d')
		expect(group.querySelector('.pulse')?.getAttribute('d')).toBe(path)
		return path
	})
	expect(start).toMatch(/^M50,200 .* 200,200$/)
	expect(end).toMatch(/^M550,200 .* 400,200$/)
	visibility([{ target: stage, isIntersecting: true }])
	right!.click()
	expect(stage.querySelector('.in-view .selected .pulse')).toBe(routes[1]!.querySelector('.pulse'))
	visibility([{ target: stage, isIntersecting: false }])
	expect(stage.querySelector('.in-view .selected .pulse')).toBeNull()
	left!.click()
	expect(stage.querySelector('.selected')).toBe(routes[0])
})

it('keeps a pick from the expanded catalogue after collapsing and removes it on a second tap', () => {
	const tools = document.querySelector<HTMLElement>('.tools')!
	tools.scrollIntoView = vi.fn()
	const count = () => document.querySelectorAll('.catalogue button').length
	const next = document.querySelector<HTMLAnchorElement>('#continue')!
	const initial = count()
	tap('#more')
	expect(count()).toBeGreaterThan(initial)
	tap('.catalogue button:last-child')
	const pick = next.hash
	expect(pick).toMatch(/^#pick=.+/)
	tap('#more')
	expect(count()).toBe(initial)
	expect(next.hash).toBe(pick)
	tap('#more')
	tap('.catalogue [aria-pressed=true]')
	expect(next.hash).toBe('')
	expect(tools.scrollIntoView).toHaveBeenCalledWith({ block: 'start' })
})

it('announces a manual keyboard reorder after sorting by temperature', () => {
	const button = document.querySelector<HTMLElement>('#sort')!
	const original = button.textContent
	for (const row of document.querySelectorAll('.sort-list li')) row.getAnimations = () => []
	vi.stubGlobal('matchMedia', () => ({ matches: false }))
	button.click()
	expect(document.querySelector('#order-status')?.textContent).toMatch(/GitHub.*Mastodon/)
	vi.stubGlobal('matchMedia', () => ({ matches: true }))
	document
		.querySelector('.sort-list .handle')!
		.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
	expect(button.textContent).toBe(original)
	expect(document.querySelector('.sort-list li')?.getAttribute('data-id')).toBe('mastodon')
	expect(document.querySelector('#order-status')?.textContent).toMatch(/Mastodon.*GitHub/)
})
it('shows a new headline and marks an edit unread in place, then resets the sample', () => {
	const rows = () => [...document.querySelectorAll('#fresh li')]
	const original = rows().map((row) => row.textContent)
	const replay = document.querySelector('#replay')!
	const label = replay.textContent
	expect(rows()[1]?.classList.contains('read')).toBe(true)
	tap('#replay')
	const [arrival, edited, unchanged] = rows()
	expect(arrival?.textContent).toContain('camera')
	expect(arrival?.classList.contains('new')).toBe(true)
	expect(edited?.textContent).toBe(original[1])
	expect(edited?.classList.contains('new')).toBe(true)
	expect(unchanged?.textContent).toBe(original[2])
	expect(unchanged?.classList.contains('read')).toBe(true)
	expect(replay.textContent).not.toBe(label)
	tap('#replay')
	expect(rows().map((row) => row.textContent)).toEqual(original)
	expect(rows()[1]?.classList.contains('read')).toBe(true)
	expect(replay.textContent).toBe(label)
})

it('previews sorting, filtering and activity in isolation', () => {
	tap('#sort')
	expect(document.querySelector('.sort-list li')?.getAttribute('data-id')).toBe('github')
	tap('#sort')
	expect(document.querySelector('.sort-list li')?.getAttribute('data-id')).toBe('hn')
	tap('button[value=hide]')
	expect(document.querySelector('#filtered')?.getAttribute('data-mode')).toBe('hide')
	expect(document.querySelector('#privacy')?.textContent).toContain('After 30 days')
	expect(document.querySelector('.activity figcaption')?.textContent).toContain('Reading days')
	expect(document.querySelector('.chart strong')?.textContent).toBe('23')
	const mastodon = [...document.querySelectorAll('.chart > div')].find(
		(row) => row.querySelector('span')?.textContent === 'Mastodon'
	)
	expect(mastodon?.querySelector('strong')?.textContent).toBe('0')
	tap('.activity button:last-child')
	expect(document.querySelector('.activity figcaption')?.textContent).toContain('Source opens')
	expect(document.querySelector('.chart strong')?.textContent).toBe('108')
	expect(mastodon?.querySelector('strong')?.textContent).toBe('9')
	expect(document.querySelector('[data-copy="welcome.readingHelp"]')?.textContent).toContain(
		'Mastodon has 9 opens and no reading days'
	)
})
it('carries picks through every reader link and leaves installation links intact', () => {
	const links = [...document.querySelectorAll<HTMLAnchorElement>('a')].filter(
		(link) => link.pathname === '/news/app/' && !link.hash
	)
	expect(links).toContain(document.querySelector('header .pill'))
	tap('.catalogue button')
	for (const link of links) expect(link.hash).toBe('#pick=hn')
	expect(document.querySelector<HTMLAnchorElement>('.devices a:first-child')?.hash).toBe(
		'#install-apple'
	)
	expect(document.querySelector<HTMLAnchorElement>('.devices a:last-child')?.hash).toBe(
		'#install-android'
	)
	tap('.catalogue button')
	for (const link of links) expect(link.hash).toBe('')
})

it('keeps picks across searches and passes only source IDs to the reader', () => {
	const search = document.querySelector('input')!
	tap('.catalogue button')
	search.value = 'WIRED'
	search.dispatchEvent(new Event('input'))
	expect(document.querySelectorAll('.catalogue button')).toHaveLength(1)
	tap('.catalogue button')
	expect(document.querySelector<HTMLAnchorElement>('#continue')?.href).toBe(
		`${location.origin}/news/app/#pick=hn,wired`
	)
	search.value = 'nonexistent-source'
	search.dispatchEvent(new Event('input'))
	expect(document.querySelector('#results')?.textContent).toContain('No matches')
})

it('offers the GitHub suggestion form below the catalogue without sharing picks or searches', () => {
	const search = document.querySelector<HTMLInputElement>('.tools input')!
	const suggestion = document.querySelector<HTMLAnchorElement>('#sources .source-suggestion')!
	expect(suggestion.textContent).toContain('Suggest a source on GitHub')
	tap('.catalogue button')
	search.value = 'private search'
	search.dispatchEvent(new Event('input'))
	expect(document.querySelectorAll('.catalogue button')).toHaveLength(0)
	expect(suggestion.isConnected).toBe(true)
	expect(suggestion.closest('[hidden]')).toBeNull()
	expect(suggestion.href).toBe(
		`https://github.com/${__REPOSITORY__}/issues/new?template=source-suggestion.yml`
	)
	expect(suggestion.target).toBe('_blank')
	expect(suggestion.relList.contains('noreferrer')).toBe(true)
	expect(document.querySelector<HTMLAnchorElement>('#continue')?.hash).toBe('#pick=hn')
})

it('matches abbreviations, transpositions and missing accents while keeping catalogue filters', () => {
	const search = document.querySelector<HTMLInputElement>('.tools input')!
	const find = (value: string) => {
		search.value = value
		search.dispatchEvent(new Event('input'))
		return document.querySelector('.catalogue')!.textContent
	}
	expect(find('gthb')).toContain('GitHub')
	expect(find('GITHBU')).toContain('GitHub')
	expect(find('dev.to')).toContain('DEV')
	expect(find('  grAfficA ')).toContain('Gràffica')
	expect(find('graffcia')).toContain('Gràffica')
	expect(find('digital rights')).toContain('netzpolitik.org')
	expect(find('righst digtal')).toContain('netzpolitik.org')
	expect(find('onlien hiese')).toContain('heise online')
	expect(find('hiese onlien')).toEqual(find('onlien hiese'))
	expect(find('hiese onlien')).not.toContain('heise Security')
	expect(find('HACKER   nwes')).toContain('Hacker News')
	expect(find('hiese')).not.toContain('Schneier')
	expect(find('hn')).not.toContain('WIRED')
	expect(find('hn')).not.toContain('Huntress')
	expect(find('???')).toBe('')
	tap('.language-options [value=de]')
	expect(find('graffcia')).toBe('')
	expect(find('hiese')).toContain('heise online')
	const category = document.querySelector<HTMLSelectElement>('.tools select')!
	category.value = 'security'
	category.dispatchEvent(new Event('change'))
	expect(find('hiese')).toContain('heise Security')
	expect(find('hiese')).not.toContain('heise online')
})

it('lets readers choose heise online and heise Security independently', () => {
	const search = document.querySelector<HTMLInputElement>('.tools input')!
	const category = document.querySelector<HTMLSelectElement>('.tools select')!
	search.value = 'heise'
	search.dispatchEvent(new Event('input'))
	tap('.language-options [value=de]')
	for (const [group, name] of [
		['news', 'heise online'],
		['security', 'heise Security'],
	] as const) {
		category.value = group
		category.dispatchEvent(new Event('change'))
		expect(document.querySelectorAll('.catalogue button')).toHaveLength(1)
		expect(document.querySelector('.catalogue')?.textContent).toContain(name)
		tap('.catalogue button')
	}
	expect(document.querySelector<HTMLAnchorElement>('#continue')?.hash).toBe(
		'#pick=heiseonline,heise'
	)
})

it('narrows a category by language and preserves picks across filters', () => {
	const category = document.querySelector<HTMLSelectElement>('.tools select')!
	category.value = 'design'
	category.dispatchEvent(new Event('change'))
	tap('.language-options [value=es]')
	expect(document.querySelectorAll('.catalogue button')).toHaveLength(1)
	expect(document.querySelector('.catalogue')?.textContent).toContain('Gràffica')
	tap('.catalogue button')
	tap('.language-options [value=fr]')
	tap('.language-options [value=es]')
	expect(document.querySelector('.catalogue')?.textContent).toContain('Journal du Design')
	tap('.catalogue button')
	tap('.language-options [value=""]')
	expect(document.querySelectorAll('.catalogue button').length).toBeGreaterThan(2)
	expect(document.querySelector<HTMLAnchorElement>('#continue')?.href).toBe(
		`${location.origin}/news/app/#pick=graffica,journaldesign`
	)
})

it('shows localized samples and passes the temporary UI language and draft picks to the reader', async () => {
	vi.resetModules()
	history.replaceState({ languageDraft: 'hn,unknown' }, '', '/news/welcome/?lang=es')
	document.body.innerHTML = new DOMParser().parseFromString(html, 'text/html').body.innerHTML
	await import('../src/welcome/main.ts')
	expect(document.documentElement.lang).toBe('es')
	expect(document.querySelector('.intro h1 em')?.textContent).toBe('tus sitios favoritos?')
	expect(document.querySelector('input')?.placeholder).toBe('Buscar fuentes')
	expect(document.querySelector('.sample')?.textContent).toContain(
		'Un buscador para un millón de libros'
	)
	expect(document.querySelector('#continue')?.getAttribute('href')).toBe(
		`${location.origin}/news/app/?lang=es#pick=hn`
	)
	expect(document.querySelector('.catalogue [aria-pressed=true]')?.textContent).toContain(
		'Hacker News'
	)
	expect(document.querySelector('.devices a')?.getAttribute('href')).toBe(
		`${location.origin}/news/app/?lang=es#install-apple`
	)
	expect(document.body.textContent).not.toMatch(/\{\w+\}/)
})
