import { m } from '../../i18n/index.ts'
import { getSettings, updateSettings } from '../../settings.ts'
import type { SourceSetting } from '../../storage/settings-codecs.ts'
import { el, icon } from '../dom.ts'

export type SaveSources = (next: SourceSetting[], changed?: string, unchanged?: string) => void

function replaceSourceOrder(
	current: readonly SourceSetting[],
	next: readonly SourceSetting[]
): SourceSetting[] {
	const replaced = new Set(next.map((source) => source.id))
	let index = 0
	const merged = current.map((source) =>
		replaced.has(source.id) ? (next[index++] ?? source) : source
	)
	return [...merged, ...next.slice(index)]
}

function reordered(current: readonly SourceSetting[], next: readonly SourceSetting[]): boolean {
	const nextIds = new Set(next.map((source) => source.id))
	const currentIds = new Set(current.map((source) => source.id))
	const before = current.filter((source) => nextIds.has(source.id))
	const after = next.filter((source) => currentIds.has(source.id))
	return before.some((source, index) => source.id !== after[index]?.id)
}

function saveChanges(current: readonly SourceSetting[], next: readonly SourceSetting[]): void {
	const merged = replaceSourceOrder(current, next)
	if (
		current.length !== merged.length ||
		current.some(
			(source, index) =>
				source.id !== merged[index]?.id || source.enabled !== merged[index]?.enabled
		)
	)
		updateSettings({ sources: merged })
}

export function createOrderFeedback(onRestore: (status: HTMLElement) => void): {
	status: HTMLElement
	undo: HTMLButtonElement
	save: SaveSources
} {
	let previousOrder: string[] | undefined
	const status = el('p', 'order-status', m.order.saved)
	status.setAttribute('role', 'status')
	status.setAttribute('aria-atomic', 'true')
	status.tabIndex = -1
	const undo = el('button', 'order-undo')
	undo.type = 'button'
	undo.hidden = true
	undo.title = m.order.undo
	undo.setAttribute('aria-label', m.order.undoOrder)
	undo.append(icon('undo'))
	undo.addEventListener('click', () => {
		if (!previousOrder) return
		const current = getSettings().sources
		const byId = new Map(current.map((source) => [source.id, source]))
		const restored = previousOrder.flatMap((id) => {
			const source = byId.get(id)
			return source ? [source] : []
		})
		updateSettings({ sources: replaceSourceOrder(current, restored) })
		previousOrder = undefined
		undo.hidden = true
		status.textContent = m.order.restored
		onRestore(status)
	})
	return {
		status,
		undo,
		save(next, changed = m.order.updated, unchanged) {
			const current = getSettings().sources
			if (reordered(current, next)) {
				previousOrder = current.map((source) => source.id)
				undo.hidden = false
				status.textContent = changed
			} else if (unchanged) status.textContent = unchanged
			saveChanges(current, next)
		},
	}
}
