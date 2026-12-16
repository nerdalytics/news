import { afterEach, expect, it, vi } from 'vitest'
import { replaceCookie } from '../src/cookies'
import { message, resolveLanguage } from '../src/i18n'
import de from '../src/i18n/de.json' with { type: 'json' }
import en from '../src/i18n/en.json' with { type: 'json' }
import es from '../src/i18n/es.json' with { type: 'json' }
import fr from '../src/i18n/fr.json' with { type: 'json' }
import { destination } from '../src/route'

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
		const { m, locale } = await import('../src/i18n')
		const { timeAgo, count, compact } = await import('../src/format')
		const { sourceById } = await import('../src/sources/index')
		const { createLanguageFilter } = await import('../src/ui/language-filter')
		const { describeError } = await import('../src/net')
		const { DAY } = await import('../src/time')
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
		const source = sourceById('netzpolitik')!
		expect(source.language).toBe('de')
		expect(source.tagline).toBe(copy.taglines.netzpolitik)
		const filter = createLanguageFilter(() => {})
		expect(filter.element.querySelector('[role=group]')?.getAttribute('aria-label')).toBe(
			copy.filters.filter
		)
		filter.element.querySelector<HTMLButtonElement>('[value=fr]')!.click()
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
	const { language } = await import('../src/i18n')
	expect(language).toBe('es')
	const { isFirstVisit } = await import('../src/settings')
	expect(isFirstVisit()).toBe(true)
	const { interfaceLanguage } = await import('../src/ui/interface-language')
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
	const { showOnboarding } = await import('../src/ui/onboarding')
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
	expect((await import('../src/i18n')).language).toBe('de')
})
