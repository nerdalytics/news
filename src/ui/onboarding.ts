import { isAvailable, onAvailabilityChange } from '../availability'
import { refresh } from '../cache'
import { checkHosted } from '../hosted-check'
import { m, message } from '../i18n'
import {
	getSettings,
	parseSources,
	type SourceSetting,
	serializeSources,
	updateSettings,
	withHiddenSources,
} from '../settings'
import { sourceById } from '../sources/index'
import { LIMIT } from '../sources/types'
import { el } from './dom'
import { interfaceLanguage, takeLanguageDraft } from './interface-language'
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
	const backup = el('button', 'link-btn', m.backup.title)
	backup.type = 'button'
	backup.onclick = async () => (await import('./backup-dialog')).openBackupDialog()
	mark.append(backup)
	const title = el('h1', undefined, m.onboarding.title)
	title.id = 'onboarding-title'
	const intro = el('p', 'onboarding-intro', message(m.onboarding.intro, { limit: LIMIT }))

	const start = el('button', 'primary-btn', m.onboarding.start)
	start.type = 'button'
	start.disabled = true
	const hint = el('p', 'onboarding-hint', m.onboarding.hint)

	const pending = new Set(picks.filter((id) => sourceById(id)))
	const syncStart = (): void => {
		const offeredNow = offered(list.read())
		start.disabled = !offeredNow.some((source) => source.enabled)
		hint.hidden = !start.disabled && !pending.size
		hint.textContent = m.onboarding.hint
		if (pending.size) {
			hint.textContent = start.disabled ? m.onboarding.wait : m.onboarding.pending
		}
	}

	const warmed = new Set<string>()
	const list = createSourceList({
		grouped: true,
		onChange: (sources) => {
			warmUp(sources, warmed)
			syncStart()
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
		syncStart()
	}
	const draft = takeLanguageDraft()
	const initial = draft === undefined ? getSettings().sources : parseSources(draft)
	for (const setting of initial) if (setting.enabled) pending.add(setting.id)
	render(initial)
	const selection = () =>
		withHiddenSources(list.read()).map((source) =>
			pending.has(source.id) ? { ...source, enabled: true } : source
		)
	const language = interfaceLanguage(() => serializeSources(selection()))
	onAvailabilityChange(() => {
		if (screen.isConnected) {
			render(withHiddenSources(list.read()))
		}
	})
	void checkHosted()

	start.addEventListener('click', () => {
		updateSettings({ sources: selection() })
		screen.close()
		screen.remove()
	})

	const foot = el('footer', 'onboarding-foot')
	foot.append(hint, start)
	body.append(mark, language, title, intro, list.searchWrap, list.bulk, ...list.nodes)
	screen.append(body, foot)
	document.body.append(screen)
	screen.showModal()
}
