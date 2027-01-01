import { m, message } from '../i18n/index.ts'
import { sourceById } from '../sources/index.ts'
import type { Column } from './column.ts'
import { el, mountBadgeIcon, prefersReducedMotion } from './dom.ts'
import { observeSize } from './layout.ts'

const TAB_MARGIN_PX = 12

export class SourceTabs {
	private readonly tabs = new Map<string, HTMLAnchorElement>()
	constructor(
		private readonly strip: HTMLElement,
		private readonly columns: ReadonlyMap<string, Column>
	) {
		observeSize(strip, () => {
			const tab = strip.querySelector<HTMLElement>('.tab[aria-current]')
			if (tab) this.position(tab, false)
		})
	}

	sync(order: readonly string[]): void {
		for (const [id, tab] of this.tabs) {
			if (order.includes(id)) continue
			tab.remove()
			this.tabs.delete(id)
		}
		for (const [index, id] of order.entries()) {
			const source = sourceById(id)
			if (!source) continue
			let tab = this.tabs.get(id)
			if (!tab) {
				tab = el('a', 'tab')
				tab.href = `#${id}`
				tab.dataset.id = id
				tab.title = source.name
				const badge = el('span', 'badge', source.mark)
				badge.style.setProperty('--badge-bg', source.badge[0])
				badge.style.setProperty('--badge-fg', source.badge[1])
				mountBadgeIcon(badge, source)
				tab.append(badge, el('span', 'tab-label', source.name))
				this.tabs.set(id, tab)
			}
			const reference = this.strip.children[index] ?? null
			if (reference !== tab) this.strip.insertBefore(tab, reference)
			this.updateUnseen(id)
		}
	}

	updateUnseen(id: string): void {
		const tab = this.tabs.get(id)
		const source = sourceById(id)
		if (!tab || !source) return
		const unseen = this.columns.get(id)?.hasUnseenItems() ?? false
		tab.classList.toggle('has-unseen', unseen)
		tab.setAttribute(
			'aria-label',
			unseen ? message(m.feed.unseen, { name: source.name }) : source.name
		)
	}

	mark(visible: ReadonlySet<string>, current: string | undefined, animate: boolean): void {
		for (const [id, tab] of this.tabs) {
			tab.classList.toggle('is-visible', visible.has(id))
			if (id === current) tab.setAttribute('aria-current', 'true')
			else tab.removeAttribute('aria-current')
		}
		const tab = current ? this.tabs.get(current) : undefined
		if (tab) this.position(tab, animate)
		else this.strip.style.removeProperty('--indicator-x')
	}

	private position(tab: HTMLElement, animate: boolean): void {
		const strip = this.strip
		const left = tab.offsetLeft
		const width = tab.offsetWidth
		const single = !strip.classList.contains('is-multi')
		strip.classList.toggle('slide-indicator', single && animate && !prefersReducedMotion())
		if (single) strip.style.setProperty('--indicator-x', `${left + width / 2}px`)
		const start = left - TAB_MARGIN_PX
		const end = left + width + TAB_MARGIN_PX
		if (start < strip.scrollLeft) strip.scrollTo({ left: start })
		else if (end > strip.scrollLeft + strip.clientWidth) {
			strip.scrollTo({ left: end - strip.clientWidth })
		}
	}
}

export function renderEmptyState(deck: HTMLElement, count: number, onManage: () => void): void {
	deck.querySelector('.empty')?.remove()
	if (count > 0) return
	const empty = el('div', 'empty')
	const button = el('button', 'primary-btn', m.common.manageSources)
	button.type = 'button'
	button.addEventListener('click', () => onManage())
	empty.append(
		el('h2', undefined, m.common.noneEnabled),
		el('p', undefined, m.common.enableFirst),
		button
	)
	deck.append(empty)
}
