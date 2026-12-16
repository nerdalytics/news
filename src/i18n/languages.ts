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
