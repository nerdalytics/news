import { safeUrl } from '../format.ts'
import { hide } from '../hidden.ts'
import { m, message } from '../i18n/index.ts'
import { markRead, markUnread } from '../read.ts'
import { reading } from '../reading.ts'
import {
	getSettings,
	isBlocked,
	isFavorite,
	type Layout,
	setBlocked,
	setFavorite,
} from '../settings.ts'
import { sourceById } from '../sources/index.ts'
import { recordClick, recordOpen, recordScroll } from '../stats.ts'
import { HEAT, recordHeat, recordRead } from '../temperature.ts'
import { Column } from './column.ts'
import { el, mountBadgeIcon, popBadge, prefersReducedMotion, slideView, whenIdle } from './dom.ts'
import { navDirection, SWIPE_LABELS, type SwipeAction } from './gestures.ts'
import { capacity, windowStart, windowStep } from './layout.ts'
import { openInBrowser } from './open.ts'
import { ReadingVisit } from './reading-visit.ts'

interface DeckOptions {
	deck: HTMLElement
	tabs: HTMLElement
	onFirstSettled: () => void
	onManage: (sourceId?: string) => void
	onSite: (site: string, sourceId?: string) => void
	onJump: () => void
}

const COLUMN_MIN = '--column-min'
const TAB_MARGIN_PX = 12

function savesData(): boolean {
	const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection
	return connection?.saveData === true
}

function scrollBehavior(): ScrollBehavior {
	return prefersReducedMotion() ? 'instant' : 'smooth'
}

export class Deck {
	private readonly visit = new ReadingVisit((id) => reading.read(id))
	private readonly columns = new Map<string, Column>()
	private readonly tabs = new Map<string, HTMLAnchorElement>()
	private visible = new Set<string>()
	private readonly scrollTops = new Map<string, number>()
	private readonly scrollDistance = new Map<string, number>()
	private lastScrollY = 0
	private scrollRevision = 0
	private navigation = 0
	private readonly lastVisitItems = new Map<string, ReadonlySet<string>>()
	private order: string[] = []
	private current: string | undefined
	private size = 1
	private layout: Layout = 'focus'
	private settled: boolean = false
	private prefetching: boolean = false
	private prefetchAgain: boolean = false
	private wasHidden: boolean = false
	private resizeQueued: boolean = false

	constructor(private readonly options: DeckOptions) {
		options.deck.dataset.layout = this.layout
		new ResizeObserver(() => {
			if (this.resizeQueued) return
			this.resizeQueued = true
			requestAnimationFrame(() => {
				this.resizeQueued = false
				this.onResize()
			})
		}).observe(options.deck)
		options.tabs.addEventListener('click', (event) => this.onTabClick(event))
		options.deck.addEventListener('click', (event) => this.onItemClick(event))
		options.deck.addEventListener('auxclick', (event) => this.onItemClick(event))
		document.addEventListener('close', (event) => void this.onDialogClose(event), true)
		addEventListener('hashchange', () => this.showFromHash())
		addEventListener('scroll', () => this.onScroll())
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
		this.navigation++
		const previous = this.order
		const lost = this.current && !ids.includes(this.current) ? this.current : undefined
		this.order = ids.filter((id) => sourceById(id))
		this.removeStale()
		for (const [index, id] of this.order.entries()) this.place(id, index)
		this.renderEmptyState()
		this.renderTabs()
		if (!this.current || !this.columns.has(this.current)) {
			const at = lost ? previous.indexOf(lost) : -1
			const next =
				previous.slice(at + 1).find((id) => this.columns.has(id)) ??
				previous.slice(0, Math.max(at, 0)).findLast((id) => this.columns.has(id))
			this.current = next ?? this.order[0]
			if (lost) this.writeHash(this.current ?? '')
			scrollTo({ behavior: 'instant', top: 0 })
		}
		this.size = this.measure()
		this.applyLayout()
		if (this.settled) void this.prefetchOthers()
	}

	setNewTab(newTab: boolean): void {
		for (const column of this.columns.values()) column.setNewTab(newTab)
	}

	setLayout(layout: Layout): void {
		if (this.layout === layout) return
		this.navigation++
		this.layout = layout
		this.options.deck.dataset.layout = layout
		this.size = this.measure()
		this.applyLayout()
	}

	select(id: string): void {
		if (!this.columns.has(id)) return
		this.show(id)
		this.writeHash(id)
	}

	restyle(): void {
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

	swipeLabel(row: HTMLElement, action: SwipeAction): string {
		const site = row.dataset.site
		if (action === 'block' && site) return isBlocked(site) ? m.actions.unblock : m.actions.block
		if (action === 'favorite' && site)
			return isFavorite(site) ? m.actions.unfavorite : m.actions.favorite
		return SWIPE_LABELS[action]
	}

	swipe(row: HTMLElement, action: SwipeAction): void {
		if (action === 'next' || action === 'previous') {
			this.step(action === 'next' ? 1 : -1)
			return
		}
		const { site, url } = row.dataset
		if (!url) return
		const comments = row.querySelector<HTMLAnchorElement>('a.comments')?.href
		const sourceId = row.closest<HTMLElement>('[id^="source-"]')?.id.replace('source-', '')
		this.rowAction(action, url, site, comments, sourceId)
		this.restyle()
	}

	private rowAction(
		action: SwipeAction,
		url: string,
		site: string | undefined,
		comments: string | undefined,
		sourceId: string | undefined
	): void {
		const heat = (amount: number): void => {
			if (sourceId) recordHeat(sourceId, amount)
		}
		const actions: Partial<Record<SwipeAction, () => void>> = {
			read: () => {
				markRead(url)
				if (sourceId) reading.read(sourceId)
				heat(HEAT.read)
			},
			unread: () => markUnread(url),
			hide: () => {
				hide(url)
				heat(HEAT.hide)
			},
			block: () => {
				if (site) {
					setBlocked(site, !isBlocked(site))
					heat(isBlocked(site) ? HEAT.block : -HEAT.block)
				}
			},
			favorite: () => {
				if (site) {
					setFavorite(site, !isFavorite(site))
					if (sourceId && isFavorite(site)) reading.read(sourceId)
					heat(isFavorite(site) ? HEAT.favorite : -HEAT.favorite)
				}
			},
			comments: () => {
				if (comments) {
					if (sourceId) reading.read(sourceId)
					this.navigate(comments)
					heat(HEAT.read)
				}
			},
			browser: () => {
				if (sourceId) reading.read(sourceId)
				openInBrowser(url)
				heat(HEAT.read)
			},
		}
		actions[action]?.()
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

	private onScroll(): void {
		const id = this.current
		const column = id ? this.columns.get(id) : undefined
		if (!id || !column) return
		const y = scrollY
		const delta = Math.abs(y - this.lastScrollY)
		this.lastScrollY = y
		if (delta === 0) return
		this.scrollRevision++
		this.visit.scroll()
		recordScroll(id, delta)
		const height = column.el.scrollHeight
		if (height <= 0) return
		const distance = (this.scrollDistance.get(id) ?? 0) + delta
		this.scrollDistance.set(id, distance)
		const span = 2 * height
		const rise =
			(Math.min(1, distance / span) - Math.min(1, (distance - delta) / span)) * HEAT.scrollFull
		if (rise > 0) recordHeat(id, rise)
	}

	private navigate(value: string): void {
		const url = safeUrl(value)
		if (!url) return
		if (getSettings().newTab) window.open(url, '_blank', 'noopener')
		else location.assign(url)
	}

	private onItemClick(event: MouseEvent): void {
		const target = event.target as Element
		const sourceId = target.closest<HTMLElement>('[id^="source-"]')?.id.replace('source-', '')
		const site = target.closest<HTMLElement>('.site')?.dataset.site
		if (site) {
			this.options.onSite(site, sourceId)
			return
		}
		const link = target.closest<HTMLAnchorElement>('a.title, a.comments')
		if (!link || event.button > 1) return
		if (sourceId) {
			recordRead(sourceId)
			recordClick(sourceId)
			reading.read(sourceId)
		}
		if (link.classList.contains('title')) {
			markRead(link.href)
			this.restyle()
		}
	}

	showFromHash(): void {
		const id = location.hash.slice(1)
		if (this.columns.has(id)) this.show(id)
	}

	private removeStale(): void {
		for (const [id, column] of this.columns) {
			if (this.order.includes(id)) continue
			this.visit.visible(id, false)
			column.remove()
			this.columns.delete(id)
			this.visible.delete(id)
			this.scrollTops.delete(id)
			this.lastVisitItems.delete(id)
		}
	}

	private create(id: string): Column | undefined {
		const source = sourceById(id)
		if (!source) return undefined
		const column = new Column(
			source,
			() => this.onSettled(),
			(sourceId) => this.options.onManage(sourceId),
			() => this.updateTabUnseen(id),
			(shown) => this.visit.visible(id, shown)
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

	private renderEmptyState(): void {
		const deck = this.options.deck
		deck.querySelector('.empty')?.remove()
		if (this.order.length > 0) return
		const empty = el('div', 'empty')
		const button = el('button', 'primary-btn', m.common.manageSources)
		button.type = 'button'
		button.addEventListener('click', () => this.options.onManage())
		empty.append(
			el('h2', undefined, m.common.noneEnabled),
			el('p', undefined, m.common.enableFirst),
			button
		)
		deck.append(empty)
	}

	private renderTabs(): void {
		for (const [id, tab] of this.tabs) {
			if (this.order.includes(id)) continue
			tab.remove()
			this.tabs.delete(id)
		}
		for (const [index, id] of this.order.entries()) {
			const source = sourceById(id)
			if (!source) continue
			let tab = this.tabs.get(id)
			if (!tab) {
				tab = el('a', 'tab')
				tab.href = `#${id}`
				tab.dataset.id = id
				tab.title = source.name
				const node = tab
				tab.addEventListener('animationend', () => node.classList.remove('is-tapped'))
				const badge = el('span', 'badge', source.mark)
				badge.style.setProperty('--badge-bg', source.badge[0])
				badge.style.setProperty('--badge-fg', source.badge[1])
				mountBadgeIcon(badge, source)
				tab.append(badge, el('span', 'tab-label', source.name))
				this.tabs.set(id, tab)
			}
			const reference = this.options.tabs.children[index] ?? null
			if (reference !== tab) this.options.tabs.insertBefore(tab, reference)
			this.updateTabUnseen(id)
		}
	}

	private updateTabUnseen(id: string): void {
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

	private measure(): number {
		if (this.layout === 'focus') return 1
		const deck = this.options.deck
		const style = getComputedStyle(deck)
		const value = style.getPropertyValue(COLUMN_MIN)
		const columnMin = value.endsWith('px') ? Number.parseFloat(value) : Number.NaN
		const padding =
			(Number.parseFloat(style.paddingLeft) || 0) + (Number.parseFloat(style.paddingRight) || 0)
		return capacity(deck.getBoundingClientRect().width - padding, columnMin)
	}

	private onResize(): void {
		const size = this.measure()
		if (size === this.size) return
		this.navigation++
		this.size = size
		this.applyLayout()
	}

	private window(): string[] {
		const index = this.current ? this.order.indexOf(this.current) : 0
		const start = windowStart(index, this.order.length, this.size)
		return this.order.slice(start, start + this.size)
	}

	private applyLayout(onActivated?: (id: string) => void): void {
		this.visit.select(this.current)
		this.visible = new Set(this.window())
		this.options.tabs.classList.toggle('is-multi', this.visible.size > 1)
		for (const [id, column] of this.columns) {
			const visible = this.visible.has(id)
			column.el.hidden = !visible
			column.setVisible(visible)
			if (visible) {
				if (!this.lastVisitItems.has(id)) this.lastVisitItems.set(id, column.itemUrls())
				const initial = this.lastVisitItems.get(id)
				const activated = column.activate()
				if (initial?.size === 0) {
					void activated.then(() => {
						if (this.lastVisitItems.get(id) === initial)
							this.lastVisitItems.set(id, column.itemUrls())
					})
				}
				if (onActivated) void activated.then(() => onActivated(id))
			}
		}
		this.markTabs()
	}

	private onTabClick(event: MouseEvent): void {
		const tab = (event.target as Element).closest<HTMLElement>('.tab')
		const id = tab?.dataset.id
		if (!id || event.metaKey || event.ctrlKey || event.shiftKey) return
		event.preventDefault()
		if (tab) popBadge(tab)
		if (id === this.current) {
			this.navigation++
			scrollTo({ behavior: scrollBehavior(), top: 0 })
		} else this.show(id, true)
		this.writeHash(id)
	}

	private show(id: string, animate = false): void {
		if (!this.columns.has(id)) return
		const navigation = ++this.navigation
		recordOpen(id)
		const from = this.current ? this.order.indexOf(this.current) : 0
		const to = this.order.indexOf(id)
		const update = (): void => {
			if (navigation !== this.navigation) return
			const previous = this.window()[0]
			if (previous) {
				this.scrollTops.set(previous, scrollY)
				if ((this.scrollDistance.get(previous) ?? 0) === 0) recordHeat(previous, HEAT.swipePast)
				this.scrollDistance.delete(previous)
			}
			for (const visibleId of this.visible) {
				const column = this.columns.get(visibleId)
				const snapshot = this.lastVisitItems.get(visibleId)
				if (column && (snapshot === undefined || !column.hasNewUnseenItems(snapshot))) {
					this.lastVisitItems.set(visibleId, column.itemUrls())
				}
			}
			this.current = id
			const first = this.window()[0]
			this.restoreVisit(navigation, (first && this.scrollTops.get(first)) || 0)
			this.options.onJump()
		}
		if (animate && this.size > 1 && !this.options.deck.hasAttribute('data-settling')) {
			slideView(update, navDirection(from, to))
		} else {
			update()
		}
	}

	private restoreVisit(navigation: number, savedTop: number): void {
		const id = this.current
		const visible = this.window()
		const first = visible[0]
		const snapshots = new Map(
			visible.map((sourceId) => [sourceId, this.lastVisitItems.get(sourceId)])
		)
		const hasNewItems = (sourceId: string): boolean => {
			const snapshot = snapshots.get(sourceId)
			return (
				snapshot !== undefined && (this.columns.get(sourceId)?.hasNewUnseenItems(snapshot) ?? false)
			)
		}
		let restoredY = 0
		let scrollRevision = this.scrollRevision
		this.applyLayout((sourceId) => {
			const scroller = document.scrollingElement ?? document.documentElement
			const maximum = Math.max(0, scroller.scrollHeight - scroller.clientHeight)
			const atRestoredPosition =
				scrollY === restoredY || (maximum < restoredY && scrollY === maximum)
			if (
				navigation !== this.navigation ||
				this.current !== id ||
				scrollRevision !== this.scrollRevision ||
				!atRestoredPosition
			)
				return
			restoredY = scrollY
			this.lastScrollY = restoredY
			if (hasNewItems(sourceId) && scrollY > 0) {
				scrollTo({ behavior: 'instant', top: 0 })
				restoredY = scrollY
				this.lastScrollY = restoredY
				if (first) this.scrollTops.set(first, restoredY)
			}
			const column = this.columns.get(sourceId)
			if (column) this.lastVisitItems.set(sourceId, column.itemUrls())
		})
		const target = visible.some(hasNewItems) ? 0 : savedTop
		if (id) this.scrollDistance.delete(id)
		scrollTo({ behavior: 'instant', top: target })
		restoredY = scrollY
		this.lastScrollY = restoredY
		scrollRevision = this.scrollRevision
		for (const sourceId of visible) {
			const column = this.columns.get(sourceId)
			const snapshot = column?.itemUrls()
			if (snapshot && snapshot.size > 0) this.lastVisitItems.set(sourceId, snapshot)
		}
	}

	private markTabs(): void {
		for (const [id, tab] of this.tabs) {
			tab.classList.toggle('is-visible', this.visible.has(id))
			if (id === this.current) tab.setAttribute('aria-current', 'true')
			else tab.removeAttribute('aria-current')
		}
		const tab = this.current ? this.tabs.get(this.current) : undefined
		if (tab) this.revealTab(tab)
	}

	private revealTab(tab: HTMLElement): void {
		const strip = this.options.tabs
		const start = tab.offsetLeft - TAB_MARGIN_PX
		const end = tab.offsetLeft + tab.offsetWidth + TAB_MARGIN_PX
		if (start < strip.scrollLeft) strip.scrollTo({ left: start })
		else if (end > strip.scrollLeft + strip.clientWidth) {
			strip.scrollTo({ left: end - strip.clientWidth })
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
		whenIdle(() => void this.prefetchOthers())
	}

	private othersByDistance(): string[] {
		const origin = this.current ? this.order.indexOf(this.current) : 0
		return this.order
			.filter((id) => !this.visible.has(id))
			.sort(
				(a, b) =>
					Math.abs(this.order.indexOf(a) - origin) - Math.abs(this.order.indexOf(b) - origin)
			)
	}

	private async prefetchOthers(): Promise<void> {
		if (savesData()) return
		if (this.prefetching) {
			this.prefetchAgain = true
			return
		}
		this.prefetching = true
		try {
			let queue = Promise.resolve()
			for (const id of this.othersByDistance()) {
				queue = queue.then(() => this.columns.get(id)?.prefetch())
			}
			await queue
		} finally {
			this.prefetching = false
		}
		if (!this.prefetchAgain) return
		this.prefetchAgain = false
		void this.prefetchOthers()
	}

	private onResume(): void {
		if (document.visibilityState !== 'visible') return
		const navigation = ++this.navigation
		const returning = this.wasHidden
		this.wasHidden = false
		for (const [id, column] of this.columns) {
			if (getSettings().blocklists[id]?.age) column.restyle()
		}
		for (const id of this.visible) {
			const column = this.columns.get(id)
			if (returning) column?.endVisit()
		}
		this.restoreVisit(navigation, scrollY)
		void this.prefetchOthers()
	}

	private async onDialogClose(event: Event): Promise<void> {
		const dialog = event.target
		if (!(dialog instanceof HTMLDialogElement)) return
		await Promise.allSettled(dialog.getAnimations().map((animation) => animation.finished))
		for (const id of this.visible) this.columns.get(id)?.observeRows()
	}
}
