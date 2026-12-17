import { safeUrl } from '../format.ts'
import { m } from '../i18n/index.ts'
import { el, icon } from './dom.ts'

export function sourceSuggestion(): HTMLAnchorElement {
	const link = el('a', 'source-suggestion', m.common.suggestSource)
	const url = safeUrl(
		`https://github.com/${__REPOSITORY__}/issues/new?template=source-suggestion.yml`
	)
	if (url) link.href = url
	link.target = '_blank'
	link.rel = 'noopener noreferrer'
	link.append(icon('arrowUpRight'))
	return link
}
