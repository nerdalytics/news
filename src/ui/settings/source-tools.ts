import { m, message } from '../../i18n/index.ts'
import type { SourceSetting } from '../../storage/settings-codecs.ts'
import { anyHeat, temperatures, WINDOW_LABELS, WINDOWS, type Window } from '../../temperature.ts'
import { el } from '../dom.ts'
import type { SourceList } from '../source-list.ts'
import type { SaveSources } from './source-order.ts'

let activeWindow: Window = 'day'

interface ToolActions {
	sources: SourceList
	save: SaveSources
	refresh: () => void
}

function temperatureHint(): string {
	const activity = anyHeat() ? m.order.active : m.order.inactive
	const cooling = activeWindow === 'all' ? m.order.keep : m.order.half
	return `${activity} ${cooling}`
}

function renderTemperatureBar({ sources, save, refresh }: ToolActions) {
	const bar = el('div', 'temp-bar')
	const label = el('label', 'temp-label', m.order.cooling)
	label.htmlFor = 'temperature-window'
	const select = el('select', 'select temp-window')
	select.id = 'temperature-window'
	select.setAttribute('aria-describedby', 'temperature-hint')
	for (const window of WINDOWS) select.append(new Option(WINDOW_LABELS[window], window))
	select.value = activeWindow
	const hint = el('p', 'temp-hint')
	hint.id = 'temperature-hint'
	select.addEventListener('change', () => {
		const next = WINDOWS.find((value) => value === select.value)
		if (!next) return
		activeWindow = next
		refresh()
	})
	const sort = el('button', 'link-btn temp-sort', m.common.sort)
	sort.type = 'button'
	sort.addEventListener('click', () => {
		const heat = temperatures(activeWindow)
		const sorted = sources.visible().sort((a, b) => (heat.get(b.id) ?? 0) - (heat.get(a.id) ?? 0))
		save(sorted, m.order.sorted, m.order.alreadySorted)
		refresh()
	})
	bar.append(label, select, sort, hint)
	return { bar, hint, sort }
}

function renderBulkBar({ sources, save, refresh }: ToolActions) {
	const bar = el('div', 'bulk-bar')
	const shuffle = el('button', 'link-btn bulk-shuffle', m.order.shuffle)
	shuffle.type = 'button'
	shuffle.addEventListener('click', () => {
		const listed = sources.visible()
		const enabled = listed.filter((setting) => setting.enabled)
		const disabled = listed.filter((setting) => !setting.enabled)
		for (let i = enabled.length - 1; i > 0; i--) {
			const j = Math.floor(Math.random() * (i + 1))
			const a = enabled[i]
			const b = enabled[j]
			if (a && b) {
				enabled[i] = b
				enabled[j] = a
			}
		}
		save([...enabled, ...disabled], m.order.shuffled, m.order.unchanged)
		refresh()
	})
	bar.append(sources.bulk, shuffle)
	return { bar, shuffle }
}

export function sourceTools(actions: ToolActions) {
	const tools = el('div', 'source-tools')
	tools.popover = 'auto'
	tools.setAttribute('role', 'group')
	tools.setAttribute('aria-label', m.order.tools)
	const trigger = el('button', 'link-btn source-sort', m.order.sort)
	trigger.type = 'button'
	trigger.title = m.order.tools
	trigger.setAttribute('aria-label', m.order.tools)
	trigger.popoverTargetElement = tools
	const toolsHead = el('div', 'source-tools-head')
	const close = el('button', 'link-btn', m.common.close)
	close.type = 'button'
	toolsHead.append(el('h3', undefined, m.order.tools), close)
	const toolsBody = el('div', 'source-tools-body')
	const { bar, hint, sort } = renderTemperatureBar(actions)
	const { bar: bulk, shuffle } = renderBulkBar(actions)
	const count = el('p', 'source-count')
	toolsBody.append(bar, bulk)
	tools.append(toolsHead, count, toolsBody, el('p', 'source-hint', m.order.drag))
	for (const action of tools.querySelectorAll('button')) {
		action.popoverTargetElement = tools
		action.popoverTargetAction = 'hide'
	}
	return {
		tools,
		trigger,
		get window() {
			return activeWindow
		},
		updateFilter(filtered: boolean, matches: number) {
			sort.disabled = matches < 2
			sort.textContent = filtered ? m.order.sortShown : m.common.sort
			shuffle.disabled = matches < 2
			shuffle.textContent = filtered ? m.order.shuffleShown : m.order.shuffle
		},
		updateCount(listed: readonly SourceSetting[]) {
			count.textContent = message(m.order.available, {
				enabled: listed.filter((source) => source.enabled).length,
				total: listed.length,
			})
			hint.textContent = temperatureHint()
		},
	}
}
