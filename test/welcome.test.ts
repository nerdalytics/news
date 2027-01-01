import { expect, it, vi } from 'vitest'
import { requiredElement } from './required.ts'
import { html, tap } from './welcome-fixture.ts'

const placeholder = /\{\w+\}/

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
	const search = requiredElement('input')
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
	const search = requiredElement<HTMLInputElement>('.tools input')
	const suggestion = requiredElement<HTMLAnchorElement>('#sources .source-suggestion')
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
	const search = requiredElement<HTMLInputElement>('.tools input')
	const find = (value: string) => {
		search.value = value
		search.dispatchEvent(new Event('input'))
		return requiredElement('.catalogue').textContent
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
	const category = requiredElement<HTMLSelectElement>('.tools select')
	category.value = 'security'
	category.dispatchEvent(new Event('change'))
	expect(find('hiese')).toContain('heise Security')
	expect(find('hiese')).not.toContain('heise online')
})

it('lets readers choose heise online and heise Security independently', () => {
	const search = requiredElement<HTMLInputElement>('.tools input')
	const category = requiredElement<HTMLSelectElement>('.tools select')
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
	const category = requiredElement<HTMLSelectElement>('.tools select')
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
	expect(document.body.textContent).not.toMatch(placeholder)
})
