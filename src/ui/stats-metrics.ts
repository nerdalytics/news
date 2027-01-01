import { locale } from '../i18n/index.ts'
import { el } from './dom.ts'
export const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 })
export function metric(label: string, value: string, note?: string): HTMLDivElement {
	const card = el('div', 'stats-metric')
	card.append(el('dt', 'stats-label', label), el('dd', 'stats-value', value))
	if (note) card.append(el('dd', 'stats-note', note))
	return card
}

export function disclosure(title: string, className: string): HTMLDetailsElement {
	const node = el('details', `stats-section ${className}`)
	const summary = el('summary', 'stats-section-head')
	summary.append(el('h3', 'stats-heading', title))
	node.append(summary)
	return node
}
