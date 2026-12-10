import type { SourceSetting } from '../settings'
import { sourceById } from '../sources/index'
import type { SourceMeta } from '../sources/types'
import { HEAT, hasHeat, recordHeat, temperature, type Window } from '../temperature'
import { openBlocklistDialog } from './blocklist-dialog'
import { el, icon, mountBadgeIcon } from './dom'
import { SLOP_PX } from './gestures'
import { enableReorder } from './reorder'
import { thermo } from './thermo'

interface SourceListOptions {
	scroller: HTMLElement
	onChange: (sources: SourceSetting[]) => void
	refresh?: () => void
	onActive?: (id: string | null) => void
}

export interface SourceList {
	nodes: [HTMLUListElement, HTMLElement]
	render(sources: readonly SourceSetting[], window?: Window): void
	read(): SourceSetting[]
}

function describe(source: SourceMeta): string {
	const marks = source.comments ? ['comments', source.fetch] : [source.fetch]
	return `${source.tagline} · ${marks.join(' · ')}`
}

function renderRow(source: SourceMeta, enabled: boolean, fraction: number): HTMLLIElement {
	const row = el('li', 'src')
	row.dataset.id = source.id

	const main = el('div', 'src-main')
	const check = el('input', 'check')
	check.type = 'checkbox'
	check.checked = enabled
	check.setAttribute('aria-label', source.name)
	const badge = el('span', 'badge', source.mark)
	badge.style.setProperty('--badge-bg', source.badge[0])
	badge.style.setProperty('--badge-fg', source.badge[1])
	mountBadgeIcon(badge, source)
	const text = el('span', 'src-text')
	text.append(el('span', 'src-name', source.name), el('span', 'src-tag', describe(source)))
	const gauge = el('span', 'src-thermo')
	gauge.classList.toggle('is-cold', !hasHeat(source.id))
	gauge.append(thermo(fraction))
	main.append(check, badge, text, gauge)

	const filter = el('button', 'handle')
	filter.type = 'button'
	filter.setAttribute('aria-label', `Blocklist for ${source.name}`)
	filter.append(icon('filter'))
	filter.addEventListener('click', () => openBlocklistDialog(source.id))

	const handle = el('button', 'handle')
	handle.type = 'button'
	handle.setAttribute('aria-label', `Reorder ${source.name}. Drag, or use the arrow keys.`)
	handle.append(icon('grip'))

	row.append(main, filter, handle)
	return row
}

export function createSourceList(options: SourceListOptions): SourceList {
	const list = el('ul', 'src-list')
	const live = el('p', 'visually-hidden')
	live.setAttribute('aria-live', 'polite')
	let pendingRefresh = false

	const rowsOf = (): HTMLElement[] =>
		(Array.from(list.children) as HTMLElement[]).filter((child) => child.tagName === 'LI')

	const read = (): SourceSetting[] =>
		rowsOf().map((row) => ({
			enabled: row.querySelector<HTMLInputElement>('.check')?.checked === true,
			id: row.dataset.id ?? '',
		}))

	const announce = (row: HTMLElement): void => {
		const rows = rowsOf()
		const position = rows.indexOf(row) + 1
		const name = row.querySelector('.src-name')?.textContent ?? ''
		live.textContent = `${name}, position ${position} of ${rows.length}`
	}

	const toggle = (check: HTMLInputElement): void => {
		check.checked = !check.checked
		check.dispatchEvent(new Event('change', { bubbles: true }))
	}

	let tap: { x: number; y: number; moved: boolean; canceled: boolean } | null = null

	list.addEventListener('pointerdown', (event) => {
		if (!event.isPrimary) return
		tap = { x: event.clientX, y: event.clientY, moved: false, canceled: false }
	})

	list.addEventListener('pointermove', (event) => {
		if (!tap || !event.isPrimary) return
		if (Math.hypot(event.clientX - tap.x, event.clientY - tap.y) > SLOP_PX) tap.moved = true
	})

	const tapToggle = (event: PointerEvent): void => {
		const state = tap
		tap = null
		if (!state || state.moved || !event.isPrimary) return
		if (list.classList.contains('is-sorting')) return
		const target = event.target as Element | null
		if (target?.closest('.handle')) return
		const check = target?.closest<HTMLElement>('.src')?.querySelector<HTMLInputElement>('.check')
		if (check) toggle(check)
	}

	list.addEventListener('pointercancel', tapToggle)

	list.addEventListener('pointerup', tapToggle)

	list.addEventListener('click', (event) => {
		const target = event.target as Element | null
		if (target?.closest('.handle')) return
		const check = target?.closest<HTMLElement>('.src')?.querySelector<HTMLInputElement>('.check')
		if (!check) return
		event.preventDefault()
		if (event.detail === 0) toggle(check)
	})

	list.addEventListener('change', (event) => {
		const row = (event.target as Element).closest<HTMLElement>('.src')
		const input = event.target
		const id = row?.dataset.id
		if (id && input instanceof HTMLInputElement) {
			recordHeat(id, input.checked ? HEAT.enable : HEAT.disable)
		}
		options.onChange(read())
	})
	enableReorder(list, {
		onChange: () => options.onChange(read()),
		onMove: (row) => {
			announce(row)
			options.onActive?.(row.dataset.id ?? null)
		},
		scroller: options.scroller,
		onActive: (id) => options.onActive?.(id),
		onSortEnd: () => {
			options.onActive?.(null)
			if (!pendingRefresh) return
			pendingRefresh = false
			options.refresh?.()
		},
	})

	return {
		nodes: [list, live],
		read,
		render(sources, window = 'day') {
			if (list.classList.contains('is-sorting')) {
				pendingRefresh = true
				return
			}
			const temps = new Map(sources.map((setting) => [setting.id, temperature(setting.id, window)]))
			const max = Math.max(0, ...temps.values())
			const existing = new Map(rowsOf().map((row) => [row.dataset.id, row]))
			const rows: HTMLElement[] = []
			for (const setting of sources) {
				const source = sourceById(setting.id)
				if (!source) continue
				const fraction = max > 0 ? (temps.get(setting.id) ?? 0) / max : 0
				let row = existing.get(setting.id)
				if (row) {
					const check = row.querySelector<HTMLInputElement>('.check')
					if (check) check.checked = setting.enabled
					const gauge = row.querySelector<HTMLElement>('.src-thermo')
					gauge?.classList.toggle('is-cold', !hasHeat(setting.id))
					gauge?.querySelector<SVGElement>('.thermo')?.style.setProperty('--heat', String(fraction))
					existing.delete(setting.id)
				} else row = renderRow(source, setting.enabled, fraction)
				rows.push(row)
			}
			for (const row of existing.values()) row.remove()
			const current = rowsOf()
			if (current.length !== rows.length || current.some((row, index) => row !== rows[index]))
				list.append(...rows)
		},
	}
}
