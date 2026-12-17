import { readCookie, replaceCookie } from '../cookies.ts'
import { MAX_URL_LENGTH } from '../feed-input.mjs'
import { isLanguage, languageCookie, languageNames, m, selected } from '../i18n/index.ts'
import { navigationQuery } from '../route.ts'
import { el } from './dom.ts'

export function interfaceLanguage(draft?: () => string): HTMLLabelElement {
	const label = el('label', 'interface-language')
	const select = el('select', 'select')
	select.append(new Option(m.common.automatic, ''))
	for (const [code, name] of Object.entries(languageNames)) {
		const option = new Option(name, code)
		option.lang = code
		select.append(option)
	}
	select.value = selected
	select.onchange = () => {
		const url = new URL(location.href)
		url.search = navigationQuery(url.search)
		const choice = select.value
		if (choice && !isLanguage(choice)) return
		let saved: boolean
		try {
			replaceCookie(languageCookie, choice || null, new URL('../', document.baseURI).pathname)
			saved = (readCookie(languageCookie) ?? '') === choice
		} catch {
			saved = false
		}
		if (saved) url.searchParams.delete('lang')
		else url.searchParams.set('lang', choice || 'auto')
		history.replaceState({ ...history.state, languageDraft: draft?.() }, '', url)
		location.reload()
	}
	label.append(el('span', undefined, m.common.interface), select)
	return label
}

export function takeLanguageDraft(): string | undefined {
	const draft: unknown = history.state?.languageDraft
	if (typeof draft !== 'string' || draft.length > MAX_URL_LENGTH) return undefined
	const { languageDraft: _draft, ...state } = history.state
	history.replaceState(state, '')
	return draft
}
