import { ageStatus } from '../age-range.ts'
import { generatedAt } from '../availability.ts'
import { isKeywordBlocked } from '../blocklist.ts'
import { type Feed, isFresh, peek, refresh } from '../cache.ts'
import { count, hostOf, safeUrl, timeAgo } from '../format.ts'
import { isHidden } from '../hidden.ts'
import { m, message } from '../i18n/index.ts'
import { describeError } from '../net.ts'
import { isRead } from '../read.ts'
import { reading } from '../reading.ts'
import { isSeen, markSeen } from '../seen.ts'
import { getSettings, isBlocked, isFavorite } from '../settings.ts'
import type { FeedItem, SourceMeta } from '../sources/types.ts'
import { el, icon, mountBadgeIcon } from './dom.ts'

const SKELETON_ROWS = 8
const MAX_TIMEOUT_MS = 2 ** 31 - 1
const LEGACY_BREACH_SUFFIX = / breach$/

function externalLink(className: string, href: string, text: string): HTMLAnchorElement {
	const link = el('a', className, text)
	const url = safeUrl(href)
	if (url) link.href = url
	link.rel = 'noopener'
	if (getSettings().newTab) link.target = '_blank'
	return link
}

function timeElement(time: number): HTMLTimeElement {
	const node = el('time', undefined, timeAgo(time))
	node.dateTime = new Date(time).toISOString()
	return node
}

export function siteOf(item: FeedItem, source: SourceMeta): string | undefined {
	const host = hostOf(item.url)
	return host === hostOf(source.home) ? undefined : host
}

function siteButton(site: string, label: string): HTMLButtonElement {
	const button = el('button', 'site', label)
	button.type = 'button'
	button.dataset.site = site
	button.setAttribute('aria-haspopup', 'dialog')
	button.setAttribute('aria-label', message(m.feed.options, { label, site }))
	return button
}

function tagOf(item: FeedItem, source: SourceMeta): Node | string | undefined {
	const site = siteOf(item, source)
	return site ? siteButton(site, item.tag ?? site) : item.tag
}

function metaParts(item: FeedItem, source: SourceMeta): Array<Node | string> {
	const parts: Array<Node | string> = []
	if (item.score) parts.push(count(item.score.value, item.score.label))
	if (item.comments) {
		const label = count(item.comments.count, item.comments.label)
		parts.push(externalLink('comments', item.comments.url, label))
	}
	if (item.time) parts.push(timeElement(item.time))
	const tag = tagOf(item, source)
	if (tag) parts.push(tag)
	return parts
}

function renderMeta(item: FeedItem, source: SourceMeta): HTMLElement {
	const meta = el('div', 'meta')
	for (const part of metaParts(item, source)) {
		if (meta.childNodes.length > 0) meta.append(el('span', 'dot', '·'))
		meta.append(typeof part === 'string' ? el('span', undefined, part) : part)
	}
	return meta
}

function isUnseenItem(item: FeedItem, source: SourceMeta): boolean {
	const site = siteOf(item, source)
	return (
		!isSeen(source.id, item.url) &&
		!isHidden(item.url) &&
		!(site !== undefined && isBlocked(site)) &&
		!isKeywordBlocked(source.id, item.title, item.url)
	)
}

function rowBlocked(row: HTMLElement, sourceId?: string): boolean {
	const { site, url, title } = row.dataset
	return (
		(site !== undefined && isBlocked(site)) ||
		isKeywordBlocked(sourceId ?? row.dataset.source, title, url)
	)
}

function applyState(row: HTMLElement, inRange: boolean): void {
	const { site, url, title, source } = row.dataset
	const settings = getSettings()
	const siteBlocked = site !== undefined && isBlocked(site)
	const keywordBlocked = isKeywordBlocked(source, title, url)
	row.hidden =
		!inRange ||
		(url !== undefined && isHidden(url)) ||
		(siteBlocked && settings.blockedMode === 'hide') ||
		(keywordBlocked && source !== undefined && settings.blocklists[source]?.mode === 'hide')
	const read = url !== undefined && isRead(url)
	row.classList.toggle('is-read', read)
	const blocked = siteBlocked || keywordBlocked
	row.classList.toggle('is-blocked', blocked)
	row.classList.toggle('is-favorite', site !== undefined && isFavorite(site))
	if (row.hidden || blocked || read) row.classList.remove('is-unseen', 'is-flashing')
}

function renderItem(item: FeedItem, index: number, source: SourceMeta): HTMLLIElement {
	const row = el('li', 'item')
	row.dataset.url = item.url
	row.dataset.title = item.title
	row.dataset.source = source.id
	const site = siteOf(item, source)
	if (site) row.dataset.site = site
	const content = el('div', 'item-body')
	const breach = source.id === 'hibp'
	const headline = breach
		? message(m.feed.breach, { name: item.title.replace(LEGACY_BREACH_SUFFIX, '') })
		: item.title
	const title = externalLink('title', item.url, headline)
	if (!breach && source.language !== 'mul') title.lang = source.language
	content.append(title)
	if (item.description) {
		const description = el('p', 'desc', item.description)
		if (source.language !== 'mul') description.lang = source.language
		content.append(description)
	}
	content.append(renderMeta(item, source))
	row.append(el('span', 'rank', String(item.rank ?? index + 1)), content)
	return row
}

function renderSkeleton(): HTMLOListElement {
	const list = el('ol', 'list skeleton')
	list.setAttribute('aria-hidden', 'true')
	for (let index = 0; index < SKELETON_ROWS; index++) {
		const row = el('li', 'item')
		const content = el('div', 'item-body')
		content.append(el('span', 'bone bone-title'), el('span', 'bone bone-meta'))
		row.append(el('span', 'bone bone-rank'), content)
		list.append(row)
	}
	return list
}

function updatedLabel(fetchedAt: number): string {
	const age = timeAgo(fetchedAt)
	return age === m.feed.now ? m.feed.justNow : message(m.feed.updated, { age })
}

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
		private readonly onSettings: (id: string) => void,
		private readonly onUnseenChange?: () => void,
		private readonly onReadable?: (visible: boolean) => void
	) {
		this.el = el('section', 'column')
		this.el.id = `source-${source.id}`
		this.el.style.setProperty('--brand-light', source.accent[0])
		this.el.style.setProperty('--brand-dark', source.accent[1])
		this.body = el('div', 'col-body')
		this.foot = el('div', 'col-foot')
		this.el.append(this.renderHead(), this.body)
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
			if (range && status.visible && item.time) {
				const time = row.querySelector('time')
				if (time) time.textContent = timeAgo(item.time, now)
			}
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

	private renderHead(): HTMLElement {
		const head = el('header', 'col-head')
		const titles = el('div', 'col-heading')
		const badge = el('span', 'badge col-badge', this.source.mark)
		badge.setAttribute('aria-hidden', 'true')
		badge.style.setProperty('--badge-bg', this.source.badge[0])
		badge.style.setProperty('--badge-fg', this.source.badge[1])
		mountBadgeIcon(badge, this.source)
		const title = el('h2', 'col-title')
		title.id = `title-${this.source.id}`
		const link = el('a', undefined, this.source.name)
		const home = safeUrl(this.source.home)
		if (home) link.href = home
		link.rel = 'noopener'
		if (getSettings().newTab) link.target = '_blank'
		title.append(link)
		titles.append(badge, title)
		const actions = el('div', 'col-actions')
		const settings = el('button', 'icon-btn col-settings')
		settings.type = 'button'
		settings.setAttribute('aria-label', message(m.feed.settings, { name: this.source.name }))
		settings.append(icon('sliders'))
		settings.addEventListener('click', () => this.onSettings(this.source.id))
		actions.append(settings)
		head.append(titles, actions, el('p', 'col-tagline', this.source.tagline), this.foot)
		return head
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
			const site = row.dataset.site
			if (site !== undefined && isBlocked(site)) continue
			if (isKeywordBlocked(this.source.id, row.dataset.title, url)) continue
			if (isRead(url)) continue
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

	private retryButton(): HTMLButtonElement {
		const retry = el('button', 'link-btn', m.feed.retry)
		retry.type = 'button'
		retry.addEventListener('click', () => void this.load('high'))
		return retry
	}

	private renderFoot(problem?: string): void {
		if (!this.shown) {
			this.foot.replaceChildren()
			return
		}
		const updated = updatedLabel(
			this.source.hosted
				? (generatedAt(this.source.id) ?? this.shown.fetchedAt)
				: this.shown.fetchedAt
		)
		this.foot.replaceChildren(el('span', undefined, updated))
		if (!problem) return
		const warning = el('p', 'foot-problem', `${message(m.feed.refreshFailed, { problem })} `)
		warning.setAttribute('role', 'status')
		warning.append(this.retryButton())
		this.foot.prepend(warning)
	}

	private renderError(problem: string): void {
		if (this.shown) {
			this.renderFoot(problem)
			return
		}
		const notice = el('div', 'notice')
		notice.setAttribute('role', 'status')
		notice.append(el('p', undefined, problem), this.retryButton())
		this.body.replaceChildren(notice)
	}
}
