import { generatedAt } from '../availability.ts'
import type { Feed } from '../cache.ts'
import { timeAgo } from '../format.ts'
import { m, message } from '../i18n/index.ts'
import type { SourceMeta } from '../sources/types.ts'
import { el, icon, mountBadgeIcon } from './dom.ts'
import { externalLink } from './feed-row.ts'

function updatedLabel(fetchedAt: number): string {
	const age = timeAgo(fetchedAt)
	return age === m.feed.now ? m.feed.justNow : message(m.feed.updated, { age })
}

export function columnHeader(
	source: SourceMeta,
	status: HTMLElement,
	onSettings: (id: string) => void
): HTMLElement {
	const head = el('header', 'col-head')
	const titles = el('div', 'col-heading')
	const badge = el('span', 'badge col-badge', source.mark)
	badge.setAttribute('aria-hidden', 'true')
	badge.style.setProperty('--badge-bg', source.badge[0])
	badge.style.setProperty('--badge-fg', source.badge[1])
	mountBadgeIcon(badge, source)
	const title = el('h2', 'col-title')
	title.id = `title-${source.id}`
	title.append(externalLink(undefined, source.home, source.name))
	titles.append(badge, title)
	const actions = el('div', 'col-actions')
	const settings = el('button', 'icon-btn col-settings')
	settings.type = 'button'
	settings.setAttribute('aria-label', message(m.feed.settings, { name: source.name }))
	settings.append(icon('sliders'))
	settings.addEventListener('click', () => onSettings(source.id))
	actions.append(settings)
	head.append(titles, actions, el('p', 'col-tagline', source.tagline), status)
	return head
}

export function retryButton(retry: () => void): HTMLButtonElement {
	const button = el('button', 'link-btn', m.feed.retry)
	button.type = 'button'
	button.addEventListener('click', retry)
	return button
}

export function renderStatus(
	foot: HTMLElement,
	source: SourceMeta,
	shown: Feed | undefined,
	retry: () => void,
	problem?: string
): void {
	if (!shown) {
		foot.replaceChildren()
		return
	}
	const updated = updatedLabel(
		source.hosted ? (generatedAt(source.id) ?? shown.fetchedAt) : shown.fetchedAt
	)
	foot.replaceChildren(el('span', undefined, updated))
	if (!problem) return
	const warning = el('p', 'foot-problem', `${message(m.feed.refreshFailed, { problem })} `)
	warning.setAttribute('role', 'status')
	warning.append(retryButton(retry))
	foot.prepend(warning)
}
