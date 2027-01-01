import { isAvailable, onAvailabilityChange } from '../availability.ts'
import { refresh } from '../cache.ts'
import { m, message } from '../i18n/index.ts'
import { checkHosted } from '../refresh-hosted-feeds.ts'
import { getSettings, updateSettings, withHiddenSources } from '../settings.ts'
import { sourceById } from '../sources/index.ts'
import { LIMIT } from '../sources/types.ts'
import { parseSources, type SourceSetting, serializeSources } from '../storage/settings-codecs.ts'
import { el, staticIcon } from './dom.ts'
import { interfaceLanguage, takeLanguageDraft } from './interface-language.ts'
import { createSourceList } from './source-list.ts'

function warmUp(sources: readonly SourceSetting[], started: Set<string>): void {
	const requests: Promise<unknown>[] = []
	for (const { enabled, id } of sources) {
		const source = sourceById(id)
		if (!enabled || !source || started.has(id)) continue
		started.add(id)
		requests.push(refresh(source, 'low'))
	}
	void Promise.allSettled(requests)
}

function initialChoices(picks: readonly string[]): SourceSetting[] {
	const draft = takeLanguageDraft()
	const initial = draft === undefined ? getSettings().sources : parseSources(draft)
	const picked = new Set(picks)
	return initial.map((source) => (picked.has(source.id) ? { ...source, enabled: true } : source))
}

function offered(setting: SourceSetting): boolean {
	const source = sourceById(setting.id)
	return source !== undefined && isAvailable(source)
}

function syncStart(start: HTMLButtonElement, hint: HTMLElement, choices: SourceSetting[]): void {
	const enabled = choices.filter((setting) => setting.enabled)
	const pending = enabled.some((source) => !offered(source))
	start.disabled = !enabled.some(offered)
	hint.hidden = !start.disabled && !pending
	hint.textContent = m.onboarding.hint
	if (pending) hint.textContent = start.disabled ? m.onboarding.wait : m.onboarding.pending
}

function sourcePicker(body: HTMLElement, picks: readonly string[]) {
	const start = el('button', 'primary-btn', m.onboarding.start)
	start.type = 'button'
	const hint = el('p', 'onboarding-hint', m.onboarding.hint)
	const warmed = new Set<string>()
	let choices = initialChoices(picks)
	const refreshList = (): void => {
		list.render(choices.filter(offered))
		syncStart(start, hint, choices)
	}
	const list = createSourceList({
		grouped: true,
		onChange: (sources) => {
			choices = withHiddenSources(sources, choices)
			warmUp(sources, warmed)
			syncStart(start, hint, choices)
		},
		scroller: body,
		refresh: refreshList,
	})
	refreshList()
	const dispose = onAvailabilityChange(refreshList)
	const selection = () => withHiddenSources(list.read(), choices)
	return { list, start, hint, selection, dispose }
}

export function showOnboarding(picks: readonly string[] = []): void {
	const screen = el('dialog', 'onboarding')
	screen.setAttribute('aria-labelledby', 'onboarding-title')
	screen.addEventListener('cancel', (event) => event.preventDefault())

	const body = el('div', 'onboarding-body')
	const mark = el('div', 'onboarding-mark')
	mark.append(staticIcon('mark'))
	const backup = el('button', 'link-btn', m.backup.title)
	backup.type = 'button'
	backup.onclick = async () => (await import('./backup-dialog.ts')).openBackupDialog()
	mark.append(backup)
	const title = el('h1', undefined, m.onboarding.title)
	title.id = 'onboarding-title'
	const intro = el('p', 'onboarding-intro', message(m.onboarding.intro, { limit: LIMIT }))

	const { list, start, hint, selection, dispose } = sourcePicker(body, picks)
	const language = interfaceLanguage(() => serializeSources(selection()))
	screen.addEventListener('close', dispose, { once: true })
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
