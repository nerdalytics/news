import { m } from '../../i18n/index.ts'
import { getSettings } from '../../settings.ts'
import { el } from '../dom.ts'
import { openDomainListDialog } from '../domain-list-dialog.ts'
import { openStatsDialog } from '../stats-dialog.ts'

export function renderStatsSection(refresh: () => void): HTMLElement {
	const section = el('section', 'pref pref-stats pref-data')
	section.setAttribute('aria-label', m.common.data)
	const stats = el('button', 'settings-link', m.common.stats)
	stats.type = 'button'
	const refreshDomains = (): void => {
		for (const button of section.querySelectorAll<HTMLButtonElement>('.settings-domains')) {
			const kind = button.dataset.kind === 'blocked' ? 'blocked' : 'favorites'
			const label = kind === 'favorites' ? m.common.favorites : m.common.blocked
			button.textContent = `${label} (${getSettings()[kind].length})`
		}
	}
	stats.addEventListener('click', () => {
		const before = getSettings().sources
		openStatsDialog().addEventListener(
			'close',
			() => {
				refreshDomains()
				if (before !== getSettings().sources) refresh()
			},
			{ once: true }
		)
	})
	const domains = (kind: 'favorites' | 'blocked'): HTMLButtonElement => {
		const button = el('button', 'settings-link settings-domains')
		button.type = 'button'
		button.dataset.kind = kind
		button.addEventListener('click', () => {
			openDomainListDialog(kind).addEventListener('close', refreshDomains, { once: true })
		})
		return button
	}
	const backup = el('button', 'settings-link', m.backup.title)
	backup.type = 'button'
	backup.onclick = async () => (await import('../backup-dialog.ts')).openBackupDialog()
	section.append(
		el('h3', undefined, m.common.data),
		el('p', 'pref-description', m.settings.dataHelp),
		stats,
		domains('favorites'),
		domains('blocked'),
		backup
	)
	refreshDomains()
	return section
}

const CONFIRM_WINDOW_MS = 5000
const RESET_LABEL = m.settings.reset
const CONFIRM_LABEL = m.settings.confirm

export function renderReset(): HTMLElement {
	const section = el('section', 'pref pref-reset')
	const button = el('button', 'warning-btn', RESET_LABEL)
	button.type = 'button'
	let armed = false
	let timer = 0
	const disarm = (): void => {
		armed = false
		button.textContent = RESET_LABEL
	}
	button.addEventListener('click', async () => {
		if (armed) {
			clearTimeout(timer)
			const { startFresh } = await import('../../reset.ts')
			await startFresh()
			return
		}
		armed = true
		button.textContent = CONFIRM_LABEL
		timer = window.setTimeout(disarm, CONFIRM_WINDOW_MS)
	})
	section.append(
		el('h3', undefined, m.settings.reset),
		el('p', undefined, m.settings.resetHelp),
		button
	)
	return section
}
