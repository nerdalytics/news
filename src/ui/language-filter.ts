import { m, message } from '../i18n'
import { LANGUAGES, type Language } from '../sources/types'
import { el } from './dom'

export function searchText(text: string): string {
	return text.trim().toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
}

export function createLanguageFilter(onChange: () => void) {
	const element = el('details', 'language-filter')
	const summary = el('summary', undefined, m.filters.languages)
	const value = el('span', 'language-value', m.filters.all)
	summary.append(value)
	const options = el('div', 'language-options')
	options.setAttribute('role', 'group')
	options.setAttribute('aria-label', m.filters.filter)
	element.append(summary, options)

	const selected = new Set<Language>()
	const languages = Object.keys(LANGUAGES) as Language[]
	const buttons = new Map<Language | '', HTMLButtonElement>()
	const toggle = (language: Language | '') => {
		if (!language) selected.clear()
		else if (selected.has(language)) selected.delete(language)
		else selected.add(language)
		if (selected.size === languages.length) selected.clear()
		for (const [code, button] of buttons)
			button.setAttribute('aria-pressed', String(code ? selected.has(code) : !selected.size))
		value.textContent =
			selected.size > 2
				? message(m.filters.selected, { n: selected.size })
				: [...selected].map((code) => LANGUAGES[code]).join(', ') || m.filters.all
		onChange()
	}

	for (const code of ['', ...languages] as const) {
		const button = el('button', undefined, code ? LANGUAGES[code] : m.filters.allLanguages)
		button.type = 'button'
		button.value = code
		if (code && code !== 'mul') button.lang = code
		button.setAttribute('aria-pressed', String(!code))
		button.onclick = () => toggle(code)
		buttons.set(code, button)
		options.append(button)
	}

	return {
		element,
		get active() {
			return selected.size > 0
		},
		matches: (language: Language) => !selected.size || selected.has(language),
	}
}
