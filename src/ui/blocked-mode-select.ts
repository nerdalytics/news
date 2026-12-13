import type { BlockedMode } from '../settings'
import { el } from './dom'

export function blockedModeSelect(mode: BlockedMode): HTMLSelectElement {
	const select = el('select', 'select')
	select.append(new Option('Dim and cross out', 'dim'), new Option('Hide entries', 'hide'))
	select.value = mode
	return select
}
