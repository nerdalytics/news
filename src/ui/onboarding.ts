import { isAvailable, onAvailabilityChange } from '../availability'
import { refresh } from '../cache'
import { checkHosted } from '../hosted-check'
import { getSettings, type SourceSetting, updateSettings, withHiddenSources } from '../settings'
import { sourceById } from '../sources/index'
import { LIMIT } from '../sources/types'
import { el } from './dom'
import { createSourceList } from './source-list'

const MARK =
	'<svg viewBox="0 0 64 64" width="48" height="48" aria-hidden="true"><rect width="64" height="64" rx="15" fill="#f0652f"/><path d="M18 22h28M18 32h20M18 42h12" stroke="#fff" stroke-width="6" stroke-linecap="round"/></svg>'

function warmUp(sources: readonly SourceSetting[], started: Set<string>): void {
	for (const { enabled, id } of sources) {
		const source = sourceById(id)
		if (!enabled || !source || started.has(id)) continue
		started.add(id)
		refresh(source, 'low').catch(() => {})
	}
}

export function showOnboarding(picks: readonly string[] = []): void {
	const screen = el('dialog', 'onboarding')
	screen.setAttribute('aria-labelledby', 'onboarding-title')
	screen.addEventListener('cancel', (event) => event.preventDefault())

	const body = el('div', 'onboarding-body')
	const mark = el('div', 'onboarding-mark')
	mark.innerHTML = MARK
	const backup = el('button', 'link-btn', 'Back up & restore')
	backup.type = 'button'
	backup.onclick = async () => (await import('./backup-dialog')).openBackupDialog()
	mark.append(backup)
	const title = el('h1', undefined, 'Choose your sources')
	title.id = 'onboarding-title'
	const intro = el(
		'p',
		'onboarding-intro',
		`TheNews shows the top ${LIMIT} entries of every source you switch on. Drag the handles to set the order. You can change both later.`
	)

	const start = el('button', 'primary-btn', 'Start reading')
	start.type = 'button'
	start.disabled = true
	const hint = el('p', 'onboarding-hint', 'Switch on at least one source.')

	const bulk = el('button', 'link-btn bulk-toggle', 'Enable all')
	bulk.type = 'button'
	const pending = new Set(picks.filter((id) => sourceById(id)))
	const syncBulk = (): void => {
		const offeredNow = offered(list.read())
		start.disabled = !offeredNow.some((source) => source.enabled)
		hint.hidden = !start.disabled && !pending.size
		hint.textContent = 'Switch on at least one source.'
		if (pending.size) {
			hint.textContent = start.disabled
				? 'Your picks aren’t available yet. Wait or switch on another source to start.'
				: 'Some picks are still unavailable. You can start now and keep them enabled.'
		}
		bulk.textContent =
			offeredNow.length > 0 && offeredNow.every((setting) => setting.enabled)
				? 'Disable all'
				: 'Enable all'
	}
	bulk.addEventListener('click', () => {
		const offeredNow = offered(list.read())
		list.setAll(!(offeredNow.length > 0 && offeredNow.every((setting) => setting.enabled)))
		syncBulk()
	})

	const warmed = new Set<string>()
	const list = createSourceList({
		grouped: true,
		onChange: (sources) => {
			warmUp(sources, warmed)
			syncBulk()
		},
		scroller: body,
	})
	const offered = (sources: readonly SourceSetting[]): SourceSetting[] =>
		sources.filter((setting) => {
			const source = sourceById(setting.id)
			return source !== undefined && isAvailable(source)
		})
	const render = (sources: readonly SourceSetting[]): void => {
		list.render(
			offered(sources).map((source) =>
				pending.delete(source.id) ? { ...source, enabled: true } : source
			)
		)
		syncBulk()
	}
	render(getSettings().sources)
	onAvailabilityChange(() => {
		if (screen.isConnected) {
			render(withHiddenSources(list.read()))
		}
	})
	void checkHosted()

	start.addEventListener('click', () => {
		updateSettings({
			sources: withHiddenSources(list.read()).map((source) =>
				pending.has(source.id) ? { ...source, enabled: true } : source
			),
		})
		screen.close()
		screen.remove()
	})

	const foot = el('footer', 'onboarding-foot')
	foot.append(hint, start)
	body.append(mark, title, intro, bulk, list.searchWrap, ...list.nodes)
	screen.append(body, foot)
	document.body.append(screen)
	screen.showModal()
}
