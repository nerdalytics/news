import { m } from '../../i18n/index.ts'
import type { SourceSetting } from '../../storage/settings-codecs.ts'
import { HEAT, recordHeat, recordHeatFor } from '../../temperature.ts'
import { el } from '../dom.ts'
import { SLOP_PX } from '../gestures.ts'
import { readRows, rowsOf } from './rows.ts'

export interface SelectionOptions {
	onChange: (sources: SourceSetting[]) => void
	onEnable?: (id: string) => void
}

function toggle(check: HTMLInputElement): void {
	check.checked = !check.checked
	check.dispatchEvent(new Event('change', { bubbles: true }))
}

function checkbox(target: EventTarget | null) {
	const element = target as Element | null
	if (element?.closest('button')) return undefined
	return element?.closest('.src')?.querySelector<HTMLInputElement>('.check')
}

function enableTaps(list: HTMLElement): void {
	let tap: { x: number; y: number; pointerId: number; check: HTMLInputElement } | undefined

	list.addEventListener('pointerdown', (event) => {
		if (!event.isPrimary) return
		const check = checkbox(event.target)
		tap = check
			? { x: event.clientX, y: event.clientY, pointerId: event.pointerId, check }
			: undefined
	})

	list.addEventListener('pointermove', (event) => {
		if (!event.isPrimary || tap?.pointerId !== event.pointerId) return
		if (Math.hypot(event.clientX - tap.x, event.clientY - tap.y) > SLOP_PX) tap = undefined
	})

	const tapToggle = (event: PointerEvent): void => {
		if (!event.isPrimary || tap?.pointerId !== event.pointerId) return
		const { check } = tap
		tap = undefined
		if (list.classList.contains('is-sorting')) return
		if (checkbox(event.target) === check) toggle(check)
	}
	list.addEventListener('pointercancel', tapToggle)
	list.addEventListener('pointerup', tapToggle)
	list.addEventListener('click', (event) => {
		const check = checkbox(event.target)
		if (!check || (event.detail === 0 && event.target === check)) return
		event.preventDefault()
		if (event.detail === 0) toggle(check)
	})
}

function setVisible(list: HTMLElement, enabled: boolean): void {
	const changed: string[] = []
	for (const row of rowsOf(list)) {
		if (row.hidden) continue
		const check = row.querySelector<HTMLInputElement>('.check')
		const id = row.dataset.id
		if (!check || !id || check.checked === enabled) continue
		check.checked = enabled
		changed.push(id)
	}
	recordHeatFor(changed, enabled ? HEAT.enable : HEAT.disable)
}

export function sourceSelection(list: HTMLElement, options: SelectionOptions) {
	const bulk = el('button', 'link-btn bulk-toggle', m.filters.enableAll)
	bulk.type = 'button'
	const read = () => readRows(rowsOf(list))
	const visible = () => readRows(rowsOf(list).filter((row) => !row.hidden))
	const syncBulk = () => {
		const shown = visible()
		bulk.disabled = shown.length === 0
		const disable = shown.length && shown.every((s) => s.enabled)
		bulk.textContent = list.classList.contains('is-filtered')
			? disable
				? m.filters.disableShown
				: m.filters.enableShown
			: disable
				? m.filters.disableAll
				: m.filters.enableAll
	}

	const setAll = (enabled: boolean): void => {
		setVisible(list, enabled)
		syncBulk()
		options.onChange(read())
	}
	bulk.onclick = () => setAll(!visible().every((setting) => setting.enabled))
	enableTaps(list)
	list.addEventListener('change', (event) => {
		const row = (event.target as Element).closest<HTMLElement>('.src')
		const input = event.target
		const id = row?.dataset.id
		if (id && input instanceof HTMLInputElement) {
			recordHeat(id, input.checked ? HEAT.enable : HEAT.disable)
		}
		syncBulk()
		options.onChange(read())
		if (id && input instanceof HTMLInputElement && input.matches('.check') && input.checked) {
			options.onEnable?.(id)
		}
	})
	return { bulk, read, visible, setAll, syncBulk }
}
