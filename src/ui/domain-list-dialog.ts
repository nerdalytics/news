import { getSettings, setBlocked, setFavorite } from '../settings'
import { el, enableOutsideDismiss } from './dom'

export type DomainListKind = 'favorites' | 'blocked'

export function openDomainListDialog(kind: DomainListKind): HTMLDialogElement {
	const existing = document.querySelector<HTMLDialogElement>('.domain-list-sheet[open]')
	if (existing) {
		existing.querySelector<HTMLButtonElement>('.done')?.focus()
		return existing
	}
	const blocked = kind === 'blocked'
	const dialog = el('dialog', 'sheet domain-list-sheet')
	dialog.dataset.kind = kind
	dialog.setAttribute('aria-labelledby', 'domain-list-title')
	dialog.setAttribute('closedby', 'any')
	const head = el('header', 'sheet-head')
	const title = el('h2', undefined, blocked ? 'Blocked domains' : 'Favorite domains')
	title.id = 'domain-list-title'
	const done = el('button', 'link-btn done', 'Done')
	done.type = 'button'
	done.addEventListener('click', () => dialog.close())
	head.append(title, done)
	const body = el('div', 'sheet-body domain-list-body')
	const hint = el(
		'p',
		'domain-list-hint',
		blocked
			? 'Manage the domains you blocked. Changes apply immediately.'
			: 'Remove a favorite to stop highlighting its entries. Changes apply immediately.'
	)
	const list = el('ul', 'domain-list')
	const empty = el('p', 'domain-list-empty')
	const status = el('p', 'domain-list-status')
	status.setAttribute('role', 'status')
	const render = (removedIndex?: number): void => {
		const domains = getSettings()[kind]
		const buttons: HTMLButtonElement[] = []
		list.replaceChildren(
			...domains.map((domain, index) => {
				const row = el('li', 'domain-list-row')
				const action = el(
					'button',
					'link-btn domain-list-remove',
					blocked ? 'Unblock' : 'Unfavorite'
				)
				action.type = 'button'
				action.setAttribute('aria-label', `${blocked ? 'Unblock' : 'Unfavorite'} ${domain}`)
				action.addEventListener('click', () => {
					if (blocked) setBlocked(domain, false)
					else setFavorite(domain, false)
					status.textContent = blocked
						? `${domain} unblocked.`
						: `${domain} removed from favorites.`
					render(index)
				})
				buttons.push(action)
				row.append(el('span', 'domain-list-name', domain), action)
				return row
			})
		)
		list.hidden = domains.length === 0
		empty.hidden = domains.length > 0
		empty.textContent = blocked ? 'No blocked domains.' : 'No favorite domains.'
		if (removedIndex !== undefined)
			(buttons[Math.min(removedIndex, buttons.length - 1)] ?? done).focus()
	}
	render()
	body.append(hint, list, empty, status)
	dialog.append(head, body)
	dialog.addEventListener('close', () => dialog.remove(), { once: true })
	enableOutsideDismiss(dialog)
	document.body.append(dialog)
	dialog.showModal()
	return dialog
}
