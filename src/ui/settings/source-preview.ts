import { sourceById } from '../../sources/index.ts'
import { el, mountBadgeIcon } from '../dom.ts'
import type { SourceList } from '../source-list.ts'

export function renderPreview(
	preview: HTMLElement,
	sources: SourceList,
	activeId: string | null
): void {
	const { artwork } = sources
	const existing = new Map(
		Array.from(
			preview.querySelectorAll<HTMLElement>('.preview-badge'),
			(badge) => [badge.dataset.id, badge] as const
		)
	)
	const badges: HTMLElement[] = []
	for (const { id, enabled } of sources.preview()) {
		if (!enabled) continue
		let badge = existing.get(id)
		if (badge) existing.delete(id)
		else {
			const source = sourceById(id)
			if (!source) continue
			badge = el('span', 'badge preview-badge', source.mark)
			badge.style.setProperty('--badge-bg', source.badge[0])
			badge.style.setProperty('--badge-fg', source.badge[1])
			badge.dataset.id = id
			const target = badge
			artwork.load(target, () => mountBadgeIcon(target, source))
		}
		badge.classList.toggle('is-active', id === activeId)
		badges.push(badge)
	}
	for (const badge of existing.values()) artwork.forget(badge)
	preview.replaceChildren(...badges)
	const active = preview.querySelector<HTMLElement>('.is-active')
	if (active)
		preview.scrollLeft = active.offsetLeft - (preview.clientWidth - active.offsetWidth) / 2
}
