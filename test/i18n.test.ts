import { afterEach, expect, it, vi } from 'vitest'
import { replaceCookie } from '../src/cookies.ts'
import de from '../src/i18n/de.json' with { type: 'json' }
import en from '../src/i18n/en.json' with { type: 'json' }
import es from '../src/i18n/es.json' with { type: 'json' }
import fr from '../src/i18n/fr.json' with { type: 'json' }
import { message, resolveLanguage } from '../src/i18n/index.ts'
import { destination } from '../src/route.ts'
import { required, requiredElement } from './required.ts'

afterEach(() => {
	vi.restoreAllMocks()
	vi.unstubAllGlobals()
	vi.resetModules()
	document.body.replaceChildren()
	document.head.replaceChildren()
	history.replaceState(null, '', '/news/app/')
	replaceCookie('thenews_language', null, '/news/')
	document.documentElement.lang = 'en'
	localStorage.clear()
})

const readerLink = /\/news\/app\/\?ref=share#hn$/

it('respects preference order, regional tags and unsupported browser languages', () => {
	expect(resolveLanguage('de', ['fr-CA'])).toBe('de')
	expect(resolveLanguage(null, ['pl-PL', 'FR-ca', 'en-US'])).toBe('fr')
	expect(resolveLanguage('toString', ['es-MX'])).toBe('es')
	expect(resolveLanguage('mul', ['sv-SE'])).toBe('en')
	expect(resolveLanguage(undefined, [])).toBe('en')
})
it('inserts a name as text without expanding tokens inside it', () => {
	expect(message('{b} {a}', { a: 2, b: '$& {a}' })).toBe('$& {a} 2')
})
it.each([
	['en-US', en, '2 comments', '1 year ago', '2 years ago'],
	['de-AT', de, '2 Kommentare', 'vor 1 Jahr', 'vor 2 Jahren'],
	['fr-CA', fr, '2 commentaires', 'il y a 1 an', 'il y a 2 ans'],
	['es-ES', es, '2 comentarios', 'hace 1 año', 'hace 2 años'],
] as const)(
	'uses %s for the reader, source descriptions and counts',
	async (tag, copy, comments, year, years) => {
		vi.resetModules()
		vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['pl-PL', tag])
		const { m, locale } = await import('../src/i18n/index.ts')
		const { timeAgo, count, compact } = await import('../src/format.ts')
		const { sourceById } = await import('../src/sources/index.ts')
		const { createLanguageFilter } = await import('../src/ui/language-filter.ts')
		const { describeError } = await import('../src/net.ts')
		const { DAY } = await import('../src/time.ts')
		expect(document.documentElement.lang).toBe(tag.split('-')[0])
		expect(locale).toBe(tag)
		expect(m).toEqual(copy)
		expect(count(2, 'comment')).toBe(comments)
		expect(count(1, 'comment')).toBe(`1 ${copy.counts.comment.one}`)
		expect(count(0, 'comment')).toBe(
			`0 ${tag === 'fr-CA' ? copy.counts.comment.one : copy.counts.comment.other}`
		)
		expect(compact(25123)).toBe(
			new Intl.NumberFormat(tag, { notation: 'compact', maximumFractionDigits: 1 }).format(25123)
		)
		expect(timeAgo(0, 365 * DAY)).toBe(year)
		expect(timeAgo(0, 730 * DAY)).toBe(years)
		expect(describeError(new TypeError('network'), false)).toBe(copy.feed.offline)
		const source = required(sourceById('netzpolitik'))
		expect(source.language).toBe('de')
		expect(source.tagline).toBe(copy.taglines.netzpolitik)
		const filter = createLanguageFilter(() => undefined)
		expect(filter.element.querySelector('[role=group]')?.getAttribute('aria-label')).toBe(
			copy.filters.filter
		)
		requiredElement<HTMLButtonElement>('[value=fr]', filter.element).click()
		expect(filter.matches('de')).toBe(false)
		expect(filter.matches('fr')).toBe(true)
		expect(document.documentElement.lang).toBe(tag.split('-')[0])
	}
)
it('shares a manual choice across pages without treating it as reader setup', async () => {
	history.replaceState(null, '', '/news/welcome/')
	replaceCookie('thenews_language', 'es', '/news/')
	expect(destination(new URL('https://example.org/news/'), false).pathname).toBe('/news/welcome/')
	history.replaceState(null, '', '/news/app/')
	const { language } = await import('../src/i18n/index.ts')
	expect(language).toBe('es')
	const { isFirstVisit } = await import('../src/settings.ts')
	expect(isFirstVisit()).toBe(true)
	const { interfaceLanguage } = await import('../src/ui/interface-language.ts')
	const picker = interfaceLanguage()
	expect(picker.querySelector('span')?.textContent).toBe(es.common.interface)
	expect(picker.querySelector('select')?.value).toBe('es')
	expect([...picker.querySelectorAll('option')].map((option) => option.value)).toEqual([
		'',
		'en',
		'de',
		'fr',
		'es',
	])
})
it('renders a localized setup draft, including a pick that has not loaded yet', async () => {
	history.replaceState(
		{ languageDraft: 'github.hn.wired', other: 'keep' },
		'',
		'/news/app/?lang=fr'
	)
	vi.stubGlobal(
		'fetch',
		vi.fn(() => Promise.reject(new Error('offline')))
	)
	HTMLDialogElement.prototype.showModal = function () {
		this.setAttribute('open', '')
	}
	const { showOnboarding } = await import('../src/ui/onboarding.ts')
	showOnboarding()
	expect(document.querySelector('.onboarding h1')?.textContent).toBe(fr.onboarding.title)
	expect(document.querySelector('.onboarding-hint')?.textContent).toBe(fr.onboarding.pending)
	expect(
		[...document.querySelectorAll('.check:checked')].map((el) => el.getAttribute('aria-label'))
	).toEqual(['GitHub', 'Hacker News'])
	expect(history.state).toEqual({ other: 'keep' })
	expect(document.cookie).not.toContain('thenews_sources')
})
it('uses a temporary URL language even when cookies are unavailable', async () => {
	history.replaceState(null, '', '/news/app/?lang=de')
	vi.spyOn(document, 'cookie', 'get').mockImplementation(() => {
		throw new Error('denied')
	})
	expect((await import('../src/i18n/index.ts')).language).toBe('de')
})

it('changes language across both pages, keeping only allowed parameters and a single-use draft', async () => {
	history.replaceState({ other: 'keep' }, '', '/news/app/?ref=share&lang=fr&unknown=drop#hn')
	const reload = vi.fn()
	vi.stubGlobal('location', { ...location, reload })
	const { interfaceLanguage, takeLanguageDraft } = await import('../src/ui/interface-language.ts')
	const select = requiredElement(
		'select',
		interfaceLanguage(() => 'hn.-wired')
	)
	select.value = 'de'
	select.dispatchEvent(new Event('change'))
	expect(reload).toHaveBeenCalledOnce()
	expect(document.cookie).toContain('thenews_language=de')
	expect(document.URL).toMatch(readerLink)
	expect(takeLanguageDraft()).toBe('hn.-wired')
	expect(takeLanguageDraft()).toBeUndefined()
	expect(history.state).toEqual({ other: 'keep' })
})

it.each([
	['de', 'de'],
	['', 'auto'],
])('falls back to the URL for %s if cookies are read-only', async (choice, parameter) => {
	history.replaceState(null, '', '/news/welcome/?ref=share')
	replaceCookie('thenews_language', 'fr', '/news/')
	vi.spyOn(document, 'cookie', 'set').mockImplementation(() => {
		throw new Error('denied')
	})
	const reload = vi.fn()
	vi.stubGlobal('location', { ...location, reload })
	const { interfaceLanguage } = await import('../src/ui/interface-language.ts')
	const select = requiredElement('select', interfaceLanguage())
	select.value = choice
	select.dispatchEvent(new Event('change'))
	expect(new URL(document.URL).searchParams.get('lang')).toBe(parameter)
	expect(reload).toHaveBeenCalledOnce()
})

it('ignores a tampered language choice without reloading or replacing the draft', async () => {
	history.replaceState({ languageDraft: 'hn' }, '', '/news/app/')
	const reload = vi.fn()
	vi.stubGlobal('location', { ...location, reload })
	const { interfaceLanguage } = await import('../src/ui/interface-language.ts')
	const select = requiredElement('select', interfaceLanguage())
	select.append(new Option('Unknown', 'invalid'))
	select.value = 'invalid'
	select.dispatchEvent(new Event('change'))
	expect(history.state).toEqual({ languageDraft: 'hn' })
	expect(reload).not.toHaveBeenCalled()
})
