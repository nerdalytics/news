import { getSettings } from '../settings.ts'
import { sourceById } from '../sources/index.ts'
import { recordOpen } from '../stats.ts'
import type { Layout } from '../storage/settings-codecs.ts'
import { itemClick, rowAction, swipeLabel } from './article-actions.ts'
import { Column } from './column.ts'
import { DeckPrefetch, othersByDistance } from './deck-prefetch.ts'
import { DeckVisits } from './deck-visits.ts'
import { prefersReducedMotion, slideView, whenIdle } from './dom.ts'
import { navDirection, type SwipeAction } from './gestures.ts'
import { HideUndo } from './hide-undo.ts'
import { measureColumns, observeSize, windowStart, windowStep } from './layout.ts'
import { renderEmptyState, SourceTabs } from './source-tabs.ts'

interface DeckOptions {
	deck: HTMLElement
	tabs: HTMLElement
	onFirstSettled: () => void
	onManage: (sourceId?: string) => void
	onSite: (site: string, sourceId?: string) => void
	onJump: () => void
}

function scrollBehavior(): ScrollBehavior {
	return prefersReducedMotion() ? 'instant' : 'smooth'
}

export class Deck {
	private readonly hidden = new HideUndo(() => this.restyle())
	private readonly columns = new Map<string, Column>()
	private visible = new Set<string>()

	private readonly prefetch = new DeckPrefetch(this.columns, () =>
		othersByDistance(this.order, this.current, this.visible)
	)
	private readonly visits = new DeckVisits(this.columns)
	private readonly tabs: SourceTabs
	private order: string[] = []
	private current: string | undefined
	private size = 1
	private layout: Layout = 'focus'
	private settled: boolean = false
	private wasHidden: boolean = false

	constructor(private readonly options: DeckOptions) {
		this.tabs = new SourceTabs(options.tabs, this.columns)
		const openItem = (event: MouseEvent) => itemClick(event, options.onSite, () => this.restyle())
		options.deck.dataset.layout = this.layout
		observeSize(options.deck, () => this.onResize())
		options.tabs.addEventListener('click', (event) => this.onTabClick(event))
		options.deck.addEventListener('click', openItem)
		options.deck.addEventListener('auxclick', openItem)
		document.addEventListener('close', (event) => void this.onDialogClose(event), true)
		addEventListener('hashchange', () => this.showFromHash())
		addEventListener('scroll', () => this.visits.onScroll(this.current))
		document.addEventListener('visibilitychange', () => {
			if (document.visibilityState === 'hidden') this.wasHidden = true
			else this.onResume()
		})
		addEventListener('pageshow', (event) => {
			if (event.persisted) {
				this.wasHidden = true
				this.onResume()
			}
		})
	}

	sync(ids: readonly string[]): void {
		this.visits.invalidate()
		const previous = this.order
		const lost = this.current && !ids.includes(this.current) ? this.current : undefined
		this.order = ids.filter((id) => sourceById(id))
		this.removeStale()
		for (const [index, id] of this.order.entries()) this.place(id, index)
		renderEmptyState(this.options.deck, this.order.length, this.options.onManage)
		this.tabs.sync(this.order)
		if (!this.current || !this.columns.has(this.current)) {
			const at = lost ? previous.indexOf(lost) : -1
			const next =
				previous.slice(at + 1).find((id) => this.columns.has(id)) ??
				previous.slice(0, Math.max(at, 0)).findLast((id) => this.columns.has(id))
			this.current = next ?? this.order[0]
			if (lost) this.writeHash(this.current ?? '')
			scrollTo({ behavior: 'instant', top: 0 })
		}
		this.size = measureColumns(this.options.deck, this.layout)
		this.applyLayout()
		if (this.settled) void this.prefetch.run()
	}

	setNewTab(newTab: boolean): void {
		for (const column of this.columns.values()) column.setNewTab(newTab)
	}

	setLayout(layout: Layout): void {
		if (this.layout === layout) return
		this.visits.invalidate()
		this.layout = layout
		this.options.deck.dataset.layout = layout
		this.size = measureColumns(this.options.deck, this.layout)
		this.applyLayout()
	}

	select(id: string): void {
		if (!this.columns.has(id)) return
		this.show(id)
		this.writeHash(id)
	}

	restyle(): void {
		this.hidden.sync()
		for (const column of this.columns.values()) column.restyle()
	}

	refresh(element: HTMLElement): Promise<void> {
		const id = element.id.replace('source-', '')
		return this.columns.get(id)?.refresh() ?? Promise.resolve()
	}

	swipeApplies(row: HTMLElement, action: SwipeAction): boolean {
		if (action === 'next' || action === 'previous') return this.order.length > this.size
		if (action === 'block' || action === 'favorite') return row.dataset.site !== undefined
		if (action === 'comments') return row.querySelector('a.comments') !== null
		return row.dataset.url !== undefined
	}

	swipeLabel = swipeLabel

	swipe(row: HTMLElement, action: SwipeAction): void {
		if (action === 'next' || action === 'previous') {
			this.step(action === 'next' ? 1 : -1)
			return
		}
		const { site, url } = row.dataset
		if (!url) return
		const comments = row.querySelector<HTMLAnchorElement>('a.comments')?.href
		const sourceId = row.closest<HTMLElement>('[id^="source-"]')?.id.replace('source-', '')
		if (action === 'hide') this.hidden.add(url, sourceId)
		else rowAction(action, url, site, comments, sourceId)
		this.restyle()
	}

	private step(delta: 1 | -1): void {
		const count = this.order.length
		if (count < 2) return
		const index = this.current ? this.order.indexOf(this.current) : 0
		const target = this.order[windowStep(index, count, this.size, delta)]
		if (!target) return
		this.show(target)
		this.writeHash(target)
	}

	showFromHash(): void {
		const id = location.hash.slice(1)
		if (this.columns.has(id)) this.show(id)
	}

	private removeStale(): void {
		for (const [id, column] of this.columns) {
			if (this.order.includes(id)) continue
			this.visits.remove(id)
			column.remove()
			this.columns.delete(id)
			this.visible.delete(id)
		}
	}

	private create(id: string): Column | undefined {
		const source = sourceById(id)
		if (!source) return undefined
		const column = new Column(
			source,
			() => this.onSettled(),
			(sourceId) => this.options.onManage(sourceId),
			() => this.tabs.updateUnseen(id),
			(shown) => this.visits.visible(id, shown)
		)
		this.columns.set(id, column)
		return column
	}

	private place(id: string, index: number): void {
		const deck = this.options.deck
		const existing = this.columns.get(id)
		const column = existing ?? this.create(id)
		if (!column) return
		const reference = deck.children[index] ?? null
		if (reference === column.el) return
		deck.insertBefore(column.el, reference)
	}

	private onResize(): void {
		const size = measureColumns(this.options.deck, this.layout)
		if (size === this.size) return
		this.visits.invalidate()
		this.size = size
		this.applyLayout()
	}

	private window(): string[] {
		const index = this.current ? this.order.indexOf(this.current) : 0
		const start = windowStart(index, this.order.length, this.size)
		return this.order.slice(start, start + this.size)
	}

	private applyLayout(onActivated?: (id: string) => void, animate = false): void {
		this.visits.select(this.current)
		this.visible = new Set(this.window())
		this.options.tabs.classList.toggle('is-multi', this.visible.size > 1)
		for (const [id, column] of this.columns) {
			const visible = this.visible.has(id)
			column.el.hidden = !visible
			column.setVisible(visible)
			if (visible) {
				this.visits.activate(id, column, onActivated)
			}
		}
		this.tabs.mark(this.visible, this.current, animate)
	}

	private onTabClick(event: MouseEvent): void {
		const tab = (event.target as Element).closest<HTMLElement>('.tab')
		const id = tab?.dataset.id
		if (!id || event.metaKey || event.ctrlKey || event.shiftKey) return
		event.preventDefault()
		if (id === this.current) {
			this.visits.invalidate()
			scrollTo({ behavior: scrollBehavior(), top: 0 })
		} else this.show(id, event.detail > 0 || this.size > 1)
		this.writeHash(id)
	}

	private show(id: string, animate = false): void {
		if (!this.columns.has(id)) return
		const navigation = this.visits.invalidate()
		recordOpen(id)
		const from = this.current ? this.order.indexOf(this.current) : 0
		const to = this.order.indexOf(id)
		const update = (): void => {
			if (!this.visits.isCurrent(navigation)) return

			this.visits.leave(this.window()[0], this.visible)
			this.current = id
			this.visits.restore(navigation, id, this.window(), (activate) =>
				this.applyLayout(activate, animate)
			)
			this.options.onJump()
		}
		if (animate && this.size > 1 && !this.options.deck.hasAttribute('data-settling')) {
			slideView(update, navDirection(from, to))
		} else {
			update()
		}
	}

	private writeHash(id: string): void {
		if (location.hash.slice(1) !== id) {
			const url = new URL(location.href)
			url.hash = id
			history.replaceState(history.state, '', url)
		}
	}

	private onSettled(): void {
		if (this.settled) return
		this.settled = true
		this.options.onFirstSettled()
		whenIdle(() => void this.prefetch.run())
	}

	private onResume(): void {
		if (document.visibilityState !== 'visible') return
		const navigation = this.visits.invalidate()
		const returning = this.wasHidden
		this.wasHidden = false
		for (const [id, column] of this.columns) {
			if (getSettings().blocklists[id]?.age) column.restyle()
		}
		for (const id of this.visible) {
			const column = this.columns.get(id)
			if (returning) column?.endVisit()
		}
		this.visits.restore(
			navigation,
			this.current,
			this.window(),
			(activate) => this.applyLayout(activate),
			true
		)
		void this.prefetch.run()
	}

	private async onDialogClose(event: Event): Promise<void> {
		const dialog = event.target
		if (!(dialog instanceof HTMLDialogElement)) return
		await Promise.allSettled(dialog.getAnimations().map((animation) => animation.finished))
		for (const id of this.visible) this.columns.get(id)?.observeRows()
	}
}
