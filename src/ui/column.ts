import { ageStatus } from '../age-range.ts'
import { type Feed, isFresh, peek, refresh } from '../cache.ts'
import { m } from '../i18n/index.ts'
import { describeError } from '../net.ts'
import { isRead } from '../reading/read-links.ts'
import { isSeen, markSeen } from '../reading/seen-by-source.ts'
import { reading } from '../reading/source-history.ts'
import { getSettings } from '../settings.ts'
import type { FeedItem, SourceMeta } from '../sources/types.ts'
import { columnHeader, renderStatus, retryButton } from './column-header.ts'
import { el } from './dom.ts'
import {
	applyState,
	isUnseenItem,
	renderItem,
	renderSkeleton,
	rowBlocked,
	updateRowTime,
} from './feed-row.ts'

const MAX_TIMEOUT_MS = 2 ** 31 - 1

export class Column {
	readonly el: HTMLElement
	private readonly body: HTMLElement
	private readonly foot: HTMLElement
	private pending: Promise<void> | undefined
	private shown: Feed | undefined
	private readonly rows = new Map<HTMLElement, FeedItem>()
	private readonly inRange: FeedItem[] = []
	private readonly ageNotice = el('p', 'notice', m.age.empty)
	private ageTimer: number | undefined
	private removed: boolean = false
	private visible: boolean = false
	private readonly fresh = new Set<string>()
	private readonly entered = new Set<string>()
	private observer: IntersectionObserver | undefined
	private readonly onScreen = new Set<Element>()

	constructor(
		readonly source: SourceMeta,
		private readonly onSettled: () => void,
		onSettings: (id: string) => void,
		private readonly onUnseenChange?: () => void,
		private readonly onReadable?: (visible: boolean) => void
	) {
		this.el = el('section', 'column')
		this.el.id = `source-${source.id}`
		this.el.style.setProperty('--brand-light', source.accent[0])
		this.el.style.setProperty('--brand-dark', source.accent[1])
		this.body = el('div', 'col-body')
		this.foot = el('div', 'col-foot')
		this.el.append(columnHeader(source, this.foot, onSettings), this.body)
		this.el.setAttribute('aria-labelledby', `title-${source.id}`)
		this.el.addEventListener('animationend', (event) => {
			const row = event.target
			if (!(row instanceof HTMLElement) || !row.matches('.item[data-url]')) return
			if (event.animationName === 'row-in') row.classList.remove('is-entering')
			if (event.animationName === 'flashlight') row.classList.remove('is-flashing')
		})
		const cached = peek(source.id)
		if (cached) this.render(cached)
	}

	activate(): Promise<void> {
		return this.revalidate('high')
	}

	refresh(): Promise<void> {
		return this.load('high')
	}

	prefetch(): Promise<void> {
		return this.revalidate('low')
	}

	setVisible(visible: boolean): void {
		if (this.visible === visible) return
		this.visible = visible
		this.endVisit()
		if (!visible) {
			this.observer?.disconnect()
			this.onScreen.clear()
			this.onReadable?.(false)
		}
	}

	endVisit(): void {
		this.fresh.clear()
		this.entered.clear()
		this.paintFresh()
		for (const row of this.el.querySelectorAll<HTMLElement>('.item[data-url]')) {
			row.classList.remove('is-entering')
			row.style.removeProperty('--entry-index')
		}
		if (this.visible) this.observeRows()
	}

	restyle(): void {
		window.clearTimeout(this.ageTimer)
		const range = getSettings().blocklists[this.source.id]?.age
		const now = Date.now()
		let next = Infinity
		let latest = 0
		this.inRange.length = 0
		for (const [row, item] of this.rows) {
			const status = ageStatus(item.time, range, now)
			if (status.visible) this.inRange.push(item)
			next = Math.min(next, status.next)
			applyState(row, status.visible)
			if (row.hidden || row.classList.contains('is-blocked')) this.onScreen.delete(row)
			else if (item.time && item.time <= now) latest = Math.max(latest, item.time)
			if (range && status.visible && item.time) updateRowTime(row, item.time, now)
		}
		if (latest) reading.publication(this.source.id, latest)
		if (this.visible) this.onReadable?.(this.onScreen.size > 0)
		this.ageNotice.hidden = this.inRange.length > 0
		if (Number.isFinite(next)) {
			this.ageTimer = window.setTimeout(() => this.restyle(), Math.min(next - now, MAX_TIMEOUT_MS))
		}
		this.onUnseenChange?.()
	}

	remove(): void {
		this.removed = true
		window.clearTimeout(this.ageTimer)
		this.observer?.disconnect()
		this.el.remove()
	}

	itemUrls(): ReadonlySet<string> {
		return new Set(this.inRange.map((item) => item.url))
	}

	hasUnseenItems(): boolean {
		return this.inRange.some((item) => isUnseenItem(item, this.source))
	}

	hasNewUnseenItems(previous: ReadonlySet<string>): boolean {
		return this.inRange.some(
			(item) => !previous.has(item.url) && !isRead(item.url) && isUnseenItem(item, this.source)
		)
	}

	setNewTab(newTab: boolean): void {
		for (const link of this.el.querySelectorAll<HTMLAnchorElement>('.list a, .col-title a')) {
			link.target = newTab ? '_blank' : ''
		}
	}

	private revalidate(priority: RequestPriority): Promise<void> {
		const cached = peek(this.source.id)
		if (cached && cached !== this.shown) this.render(cached)
		else if (this.shown) this.renderFoot()
		if (cached && isFresh(cached, this.source)) return Promise.resolve()
		return this.load(priority)
	}

	private load(priority: RequestPriority): Promise<void> {
		this.pending ??= this.fetch(priority).finally(() => {
			this.pending = undefined
		})
		return this.pending
	}

	private async fetch(priority: RequestPriority): Promise<void> {
		this.el.setAttribute('aria-busy', 'true')
		if (!this.shown) this.body.replaceChildren(renderSkeleton())
		try {
			this.render(await refresh(this.source, priority))
		} catch (error) {
			this.renderError(describeError(error))
		} finally {
			this.el.setAttribute('aria-busy', 'false')
			this.onSettled()
		}
	}

	observeRows(): void {
		if (!this.visible || typeof IntersectionObserver === 'undefined') return
		this.observer ??= new IntersectionObserver((entries) => this.onIntersect(entries))
		this.observer.disconnect()
		this.onScreen.clear()
		for (const row of this.el.querySelectorAll<HTMLElement>('.item[data-url]')) {
			this.observer.observe(row)
		}
	}

	private onIntersect(entries: IntersectionObserverEntry[]): void {
		if (!this.visible) return
		for (const dialog of document.querySelectorAll('dialog')) {
			if (dialog.open || getComputedStyle(dialog).display !== 'none') return
		}
		for (const { target, isIntersecting } of entries) {
			if (isIntersecting && !target.matches('[hidden],.is-blocked') && this.el.contains(target))
				this.onScreen.add(target)
			else this.onScreen.delete(target)
		}
		this.onReadable?.(this.onScreen.size > 0)
		const intersecting = new Set(
			entries.filter((entry) => entry.isIntersecting).map((entry) => entry.target)
		)
		this.markArrivals(intersecting)
	}

	private markArrivals(intersecting: ReadonlySet<Element>): void {
		const arrived: string[] = []
		let entryIndex = 0
		let arrivalIndex = 0
		for (const row of this.el.querySelectorAll<HTMLElement>('.item[data-url]')) {
			if (!intersecting.has(row) || row.hidden) continue
			const url = row.dataset.url
			if (!url) continue
			if (!this.entered.has(url)) {
				this.entered.add(url)
				row.style.setProperty('--entry-index', String(entryIndex++))
				row.classList.add('is-entering')
			}
			if (isSeen(this.source.id, url)) continue
			arrived.push(url)
			if (rowBlocked(row, this.source.id) || isRead(url)) continue
			this.fresh.add(url)
			row.style.setProperty('--arrival-index', String(arrivalIndex++))
			row.classList.add('is-unseen', 'is-flashing')
		}
		if (arrived.length > 0) {
			markSeen(this.source.id, arrived)
			this.onUnseenChange?.()
		}
	}

	private paintFresh(): void {
		for (const row of this.el.querySelectorAll<HTMLElement>('.item[data-url]')) {
			const url = row.dataset.url ?? ''
			const blocked = rowBlocked(row, this.source.id)
			const unseen = !row.hidden && !blocked && !isRead(url) && this.fresh.has(url)
			row.classList.toggle('is-unseen', unseen)
			if (!unseen) row.classList.remove('is-flashing')
		}
	}

	private render(feed: Feed): void {
		if (this.removed) return
		this.shown = feed
		this.onScreen.clear()
		this.rows.clear()
		if (feed.items.length === 0) {
			this.body.replaceChildren(el('p', 'notice', m.feed.empty))
		} else {
			const list = el('ol', 'list')
			for (const [index, item] of feed.items.entries()) {
				const row = renderItem(item, index, this.source)
				this.rows.set(row, item)
				list.append(row)
			}
			this.body.replaceChildren(list, this.ageNotice)
		}
		this.restyle()
		this.paintFresh()
		if (this.visible) this.observeRows()
		this.renderFoot()
		this.onSettled()
	}

	private readonly retry = () => void this.load('high')

	private renderFoot(problem?: string): void {
		renderStatus(this.foot, this.source, this.shown, this.retry, problem)
	}

	private renderError(problem: string): void {
		if (this.shown) {
			this.renderFoot(problem)
			return
		}
		const notice = el('div', 'notice')
		notice.setAttribute('role', 'status')
		notice.append(el('p', undefined, problem), retryButton(this.retry))
		this.body.replaceChildren(notice)
	}
}
