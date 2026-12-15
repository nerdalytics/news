import { m } from '../i18n'
import type { BlockedMode } from '../settings'
import { el } from './dom'

export function blockedModeSelect(mode: BlockedMode): HTMLSelectElement {
	const select = el('select', 'select')
	select.append(new Option(m.blocklist.dim, 'dim'), new Option(m.blocklist.hide, 'hide'))
	select.value = mode
	return select
}
