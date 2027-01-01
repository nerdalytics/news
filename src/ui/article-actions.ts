import { safeUrl } from '../format.ts'
import { hide } from '../hidden.ts'
import { m } from '../i18n/index.ts'
import { markRead, markUnread } from '../reading/read-links.ts'
import { reading } from '../reading/source-history.ts'
import { getSettings, isBlocked, isFavorite, setBlocked, setFavorite } from '../settings.ts'
import { recordClick } from '../stats.ts'
import { HEAT, recordHeat, recordRead } from '../temperature.ts'
import { SWIPE_LABELS, type SwipeAction } from './gestures.ts'
import { openInBrowser } from './open.ts'

export function swipeLabel(row: HTMLElement, action: SwipeAction): string {
	const site = row.dataset.site
	if (action === 'block' && site) return isBlocked(site) ? m.actions.unblock : m.actions.block
	if (action === 'favorite' && site)
		return isFavorite(site) ? m.actions.unfavorite : m.actions.favorite
	return SWIPE_LABELS[action]
}

export function rowAction(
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
				navigate(comments)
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

function navigate(value: string): void {
	const url = safeUrl(value)
	if (!url) return
	if (getSettings().newTab) window.open(url, '_blank', 'noopener')
	else location.assign(url)
}

export function itemClick(
	event: MouseEvent,
	onSite: (site: string, id?: string) => void,
	restyle: () => void
): void {
	const target = event.target as Element
	const sourceId = target.closest<HTMLElement>('[id^="source-"]')?.id.replace('source-', '')
	const site = target.closest<HTMLElement>('.site')?.dataset.site
	if (site) {
		onSite(site, sourceId)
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
		restyle()
	}
}
