import { isKeywordBlocked } from '../blocklist.ts'
import { count, hostOf, safeUrl, timeAgo } from '../format.ts'
import { isHidden } from '../hidden.ts'
import { m, message } from '../i18n/index.ts'
import { isRead } from '../reading/read-links.ts'
import { isSeen } from '../reading/seen-by-source.ts'
import { getSettings, isBlocked, isFavorite } from '../settings.ts'
import type { FeedItem, SourceMeta } from '../sources/types.ts'
import { el } from './dom.ts'

const SKELETON_ROWS = 8
const LEGACY_BREACH_SUFFIX = / breach$/

export function externalLink(
	className: string | undefined,
	href: string,
	text: string
): HTMLAnchorElement {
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

export function isUnseenItem(item: FeedItem, source: SourceMeta): boolean {
	const site = siteOf(item, source)
	return (
		!isSeen(source.id, item.url) &&
		!isHidden(item.url) &&
		!(site !== undefined && isBlocked(site)) &&
		!isKeywordBlocked(source.id, item.title, item.url)
	)
}

export function rowBlocked(row: HTMLElement, sourceId?: string): boolean {
	const { site, url, title } = row.dataset
	return (
		(site !== undefined && isBlocked(site)) ||
		isKeywordBlocked(sourceId ?? row.dataset.source, title, url)
	)
}

export function applyState(row: HTMLElement, inRange: boolean): void {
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

export function renderItem(item: FeedItem, index: number, source: SourceMeta): HTMLLIElement {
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

export function renderSkeleton(): HTMLOListElement {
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

export function updateRowTime(row: HTMLElement, time: number, now: number): void {
	const label = row.querySelector('time')
	if (label) label.textContent = timeAgo(time, now)
}
