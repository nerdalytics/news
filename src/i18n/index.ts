import { readCookie } from '../cookies'
import en from './en.json' with { type: 'json' }

export const languageCookie = 'thenews_language'
export const languageNames = {
	en: 'English',
	de: 'Deutsch',
	fr: 'Français',
	es: 'Español',
} as const
export type Language = keyof typeof languageNames

export function isLanguage(value: unknown): value is Language {
	return typeof value === 'string' && Object.hasOwn(languageNames, value)
}

export function resolveLanguage(preference: unknown, languages: readonly string[]): Language {
	if (isLanguage(preference)) return preference
	for (const tag of languages) {
		const language = tag.split('-')[0]?.toLowerCase()
		if (isLanguage(language)) return language
	}
	return 'en'
}

const query =
	typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('lang')
export const languageOverride = isLanguage(query) || query === 'auto' ? query : null
const storedChoice = languageOverride ?? readCookie(languageCookie)
export const selected = isLanguage(storedChoice) ? storedChoice : ''
const browserLanguages =
	typeof navigator === 'undefined'
		? []
		: navigator.languages?.length
			? navigator.languages
			: navigator.language
				? [navigator.language]
				: []
const requested = resolveLanguage(selected, browserLanguages)
const dictionaries = {
	en: async () => ({ default: en }),
	de: () => import('./de.json'),
	fr: () => import('./fr.json'),
	es: () => import('./es.json'),
}
const dictionary = await dictionaries[requested]().catch(() => null)
export const m: typeof en = dictionary?.default ?? en
export const language = dictionary ? requested : 'en'
export const locale =
	browserLanguages.find((tag) => tag.toLowerCase().split('-')[0] === language) ?? language

if (typeof document !== 'undefined') {
	document.documentElement.lang = language
	const description = document.querySelector<HTMLMetaElement>('meta[name="description"]')
	if (description) description.content = m.common.description
}

export function message(text: string, values: Record<string, string | number>): string {
	return text.replace(/\{(\w+)\}/g, (token, key: string) => String(values[key] ?? token))
}

export const decimal = new Intl.NumberFormat(locale, {
	minimumFractionDigits: 1,
	maximumFractionDigits: 1,
})
export const plural = new Intl.PluralRules(locale)
