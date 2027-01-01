import { hiddenCount, showAllHidden } from '../hidden.ts'
import { language, locale, m, message } from '../i18n/index.ts'
import { readCount } from '../reading/read-links.ts'
import { getSettings, updateSettings } from '../settings.ts'
import { el } from './dom.ts'
import { type DomainListKind, openDomainListDialog } from './domain-list-dialog.ts'

import { disclosure, metric, number } from './stats-metrics.ts'

function domainMetric(kind: DomainListKind, label: string): HTMLElement {
	const card = metric(label, number.format(getSettings()[kind].length))
	const action = el('dd', 'stats-note')
	const button = el('button', 'link-btn stats-manage-domains', m.stats.manage)
	button.type = 'button'
	button.dataset.kind = kind
	button.setAttribute(
		'aria-label',
		message(m.stats.manageLabel, {
			label: language === 'de' ? label : label.toLocaleLowerCase(locale),
		})
	)
	button.addEventListener('click', () => {
		openDomainListDialog(kind).addEventListener(
			'close',
			() => {
				const value = card.querySelector('.stats-value')
				if (value) value.textContent = number.format(getSettings()[kind].length)
			},
			{ once: true }
		)
	})
	action.append(button)
	card.append(action)
	return card
}
export function libraries(): HTMLElement {
	const node = disclosure(m.stats.saved, 'stats-library')
	const list = el('dl', 'stats-library-grid')
	const hidden = el('div', 'stats-metric stats-hidden')
	const renderHidden = (): void => {
		const count = hiddenCount()
		hidden.replaceChildren(
			el('dt', 'stats-label', m.stats.hidden),
			el('dd', 'stats-value', number.format(count))
		)
		if (count === 0) return
		const action = el('dd', 'stats-note')
		const restore = el('button', 'link-btn stats-restore', m.stats.restore)
		restore.type = 'button'
		restore.addEventListener('click', () => {
			showAllHidden()
			updateSettings({})
			renderHidden()
			hidden.focus()
		})
		action.append(restore)
		hidden.append(action)
	}
	hidden.tabIndex = -1
	hidden.setAttribute('aria-live', 'polite')
	renderHidden()
	list.append(
		hidden,
		domainMetric('favorites', m.common.favorites),
		domainMetric('blocked', m.common.blocked),
		metric(m.stats.links, number.format(readCount()), m.stats.limit)
	)
	node.append(list)
	return node
}
