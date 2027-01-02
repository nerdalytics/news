import { m } from '../i18n/index.ts'
import type { BlockedMode } from '../storage/settings-codecs.ts'
import { el } from './dom.ts'

export function blockedModeSelect(mode: BlockedMode): HTMLSelectElement {
	const select = el('select', 'select')
	select.append(new Option(m.blocklist.dim, 'dim'), new Option(m.blocklist.hide, 'hide'))
	select.value = mode
	return select
}
