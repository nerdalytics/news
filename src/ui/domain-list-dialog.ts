import { m, message } from '../i18n/index.ts'
import { getSettings, setBlocked, setFavorite } from '../settings.ts'
import { dialogCloseButton, el, enableOutsideDismiss } from './dom.ts'

export type DomainListKind = 'favorites' | 'blocked'

function renderDomains(
	kind: DomainListKind,
	list: HTMLUListElement,
	empty: HTMLElement,
	status: HTMLElement,
	done: HTMLButtonElement
) {
	const blocked = kind === 'blocked'
	const render = (removedIndex?: number): void => {
		const domains = getSettings()[kind]
		const buttons: HTMLButtonElement[] = []
		list.replaceChildren(
			...domains.map((domain, index) => {
				const row = el('li', 'domain-list-row')
				const action = el(
					'button',
					'link-btn domain-list-remove',
					blocked ? m.actions.unblock : m.actions.unfavorite
				)
				action.type = 'button'
				action.setAttribute(
					'aria-label',
					message(blocked ? m.sites.unblock : m.sites.remove, { site: domain })
				)
				action.addEventListener('click', () => {
					if (blocked) setBlocked(domain, false)
					else setFavorite(domain, false)
					status.textContent = blocked
						? message(m.sites.unblocked, { site: domain })
						: message(m.sites.removed, { site: domain })
					render(index)
				})
				buttons.push(action)
				row.append(el('span', 'domain-list-name', domain), action)
				return row
			})
		)
		list.hidden = domains.length === 0
		empty.hidden = domains.length > 0
		empty.textContent = blocked ? m.sites.noBlocked : m.sites.noFavorites
		if (removedIndex !== undefined)
			(buttons[Math.min(removedIndex, buttons.length - 1)] ?? done).focus()
	}
	render()
}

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
	const title = el('h2', undefined, blocked ? m.common.blocked : m.common.favorites)
	title.id = 'domain-list-title'
	const done = dialogCloseButton(dialog, 'link-btn done', m.common.done)
	head.append(title, done)
	const body = el('div', 'sheet-body domain-list-body')
	const hint = el('p', 'domain-list-hint', blocked ? m.sites.blockedIntro : m.sites.favoriteIntro)
	const list = el('ul', 'domain-list')
	const empty = el('p', 'domain-list-empty')
	const status = el('p', 'domain-list-status')
	status.setAttribute('role', 'status')
	renderDomains(kind, list, empty, status, done)
	body.append(hint, list, empty, status)
	dialog.append(head, body)
	dialog.addEventListener('close', () => dialog.remove(), { once: true })
	enableOutsideDismiss(dialog)
	document.body.append(dialog)
	dialog.showModal()
	return dialog
}
