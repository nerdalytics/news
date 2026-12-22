import { isAvailable, onAvailabilityChange } from '../availability.ts'
import { checkHosted } from '../hosted-check.ts'
import { m, message } from '../i18n/index.ts'
import {
	DESC_MAX,
	getSettings,
	parseBlockedMode,
	parseDescLines,
	type SourceSetting,
	type Theme,
	updateSettings,
} from '../settings.ts'
import { sourceById } from '../sources/index.ts'
import { GROUPS } from '../sources/types.ts'
import { anyHeat, temperatures, WINDOW_LABELS, WINDOWS, type Window } from '../temperature.ts'
import { blockedModeSelect } from './blocked-mode-select.ts'
import { dialogCloseButton, el, enableOutsideDismiss, icon, mountBadgeIcon } from './dom.ts'
import { openDomainListDialog } from './domain-list-dialog.ts'
import { SWIPE_ACTIONS, SWIPE_DESCRIPTIONS, type SwipeSlot } from './gestures.ts'
import { interfaceLanguage } from './interface-language.ts'
import { createSourceList, type SourceList } from './source-list.ts'
import { openStatsDialog } from './stats-dialog.ts'

const THEMES: ReadonlyArray<readonly [value: Theme, label: string]> = [
	['auto', m.settings.auto],
	['light', m.settings.light],
	['dark', m.settings.dark],
]

let dialog: HTMLDialogElement | undefined
let sources: SourceList | undefined
let refreshAvailableSources: (() => void) | undefined
let activeWindow: Window = 'day'

function renderThemePicker(): HTMLElement {
	const group = el('fieldset', 'pref pref-appearance')
	group.append(
		el('legend', undefined, m.settings.appearance),
		el('p', 'pref-description', m.settings.themeHelp)
	)
	const options = el('div', 'segmented')
	for (const [value, label] of THEMES) {
		const option = el('label')
		const radio = el('input')
		radio.type = 'radio'
		radio.name = 'theme'
		radio.value = value
		radio.checked = getSettings().theme === value
		radio.addEventListener('change', () => updateSettings({ theme: value }))
		option.append(radio, el('span', undefined, label))
		options.append(option)
	}
	group.append(options)
	return group
}

function renderSwitch(
	label: string,
	checked: boolean,
	onChange: (checked: boolean) => void
): HTMLElement {
	const row = el('label', 'switch-row')
	const toggle = el('input', 'switch')
	toggle.type = 'checkbox'
	toggle.setAttribute('role', 'switch')
	toggle.checked = checked
	toggle.addEventListener('change', () => onChange(toggle.checked))
	row.append(el('span', undefined, label), toggle)
	return row
}

const SLOT_LABELS: ReadonlyArray<readonly [slot: SwipeSlot, label: string]> = [
	['left', m.settings.left],
	['right', m.settings.right],
	['leftLong', m.settings.leftLong],
	['rightLong', m.settings.rightLong],
]

const NO_ACTION = ''

function renderSwipeSelect(slot: SwipeSlot, label: string): HTMLElement {
	const row = el('label', 'select-row')
	const select = el('select', 'select')
	select.append(new Option(m.settings.none, NO_ACTION))
	for (const action of SWIPE_ACTIONS) select.append(new Option(SWIPE_DESCRIPTIONS[action], action))
	select.value = getSettings().swipe[slot] ?? NO_ACTION
	select.addEventListener('change', () => {
		const swipe = { ...getSettings().swipe }
		const action = SWIPE_ACTIONS.find((known) => known === select.value)
		if (action) swipe[slot] = action
		else delete swipe[slot]
		updateSettings({ swipe })
	})
	row.append(el('span', undefined, label), select)
	return row
}

function renderSwipeSettings(): HTMLElement {
	const section = el('section', 'pref pref-swipe')
	const grid = el('div', 'swipe-grid')
	grid.append(...SLOT_LABELS.map(([slot, label]) => renderSwipeSelect(slot, label)))
	section.append(
		el('h3', undefined, m.settings.gestures),
		el('p', 'pref-description', m.settings.gestureHelp),
		grid
	)
	return section
}

function renderStatsSection(): HTMLElement {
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
				if (before !== getSettings().sources) refreshAvailableSources?.()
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
	backup.onclick = async () => (await import('./backup-dialog.ts')).openBackupDialog()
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

function descLabel(lines: number): string {
	if (lines <= 0) return m.settings.off
	if (lines >= DESC_MAX) return m.settings.max
	return lines === 1 ? m.settings.line : message(m.settings.lines, { n: lines })
}

function renderDescSlider(): HTMLElement {
	const row = el('label', 'select-row slider-row')
	const input = el('input', 'range')
	input.type = 'range'
	input.min = '0'
	input.max = String(DESC_MAX)
	input.step = '1'
	input.value = String(getSettings().descLines)
	input.setAttribute('aria-valuetext', descLabel(getSettings().descLines))
	const value = el('span', 'slider-value', descLabel(getSettings().descLines))
	input.addEventListener('input', () => {
		const lines = parseDescLines(input.value)
		value.textContent = descLabel(lines)
		input.setAttribute('aria-valuetext', descLabel(lines))
		updateSettings({ descLines: lines })
	})
	row.append(el('span', undefined, m.settings.length), input, value)
	return row
}

function renderBlockedModeSelect(): HTMLElement {
	const row = el('label', 'select-row')
	const select = blockedModeSelect(getSettings().blockedMode)
	select.addEventListener('change', () => {
		updateSettings({ blockedMode: parseBlockedMode(select.value) })
	})
	row.append(el('span', undefined, m.common.blocked), select)
	return row
}

function renderLayoutSelect(): HTMLElement {
	const row = el('label', 'select-row')
	const select = el('select', 'select layout-select')
	select.append(new Option(m.settings.focused, 'focus'), new Option(m.settings.columns, 'columns'))
	select.value = getSettings().layout
	select.addEventListener('change', () => {
		if (select.value === 'focus' || select.value === 'columns')
			updateSettings({ layout: select.value })
	})
	row.append(el('span', undefined, m.settings.layout), select)
	return row
}

function renderReading(): HTMLElement {
	const section = el('section', 'pref pref-reading')
	section.append(
		el('h3', undefined, m.settings.reading),
		el('p', 'pref-description', m.settings.readingHelp),
		renderLayoutSelect(),
		renderSwitch(m.settings.newTab, getSettings().newTab, (newTab) => updateSettings({ newTab })),
		renderDescSlider(),
		renderSwitch(m.settings.status, getSettings().showStatus, (showStatus) =>
			updateSettings({ showStatus })
		),
		renderBlockedModeSelect()
	)
	return section
}

function listedSources(): SourceSetting[] {
	return getSettings().sources.filter((setting) => {
		const source = sourceById(setting.id)
		return source !== undefined && isAvailable(source)
	})
}

const CONFIRM_WINDOW_MS = 5000
const RESET_LABEL = m.settings.reset
const CONFIRM_LABEL = m.settings.confirm

function renderReset(): HTMLElement {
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
			const { startFresh } = await import('../reset.ts')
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

let preview: HTMLElement | null = null
let activeId: string | null = null

function renderPreview(): void {
	if (!preview || !sources) return
	const { artwork } = sources
	const existing = new Map(
		Array.from(
			preview.querySelectorAll<HTMLElement>('.preview-badge'),
			(badge) => [badge.dataset.id, badge] as const
		)
	)
	const badges: HTMLElement[] = []
	for (const { id, enabled } of sources.read()) {
		if (!enabled) continue
		let badge = existing.get(id)
		if (badge) existing.delete(id)
		else {
			const source = sourceById(id)
			if (!source) continue
			badge = el('span', 'badge preview-badge', source.mark)
			badge.style.setProperty('--badge-bg', source.badge[0])
			badge.style.setProperty('--badge-fg', source.badge[1])
			badge.dataset.id = id
			const target = badge
			artwork.load(target, () => mountBadgeIcon(target, source))
		}
		badge.classList.toggle('is-active', id === activeId)
		badges.push(badge)
	}
	for (const badge of existing.values()) artwork.forget(badge)
	preview.replaceChildren(...badges)
	const active = preview.querySelector<HTMLElement>('.is-active')
	if (active)
		preview.scrollLeft = active.offsetLeft - (preview.clientWidth - active.offsetWidth) / 2
}

type SaveSources = (next: SourceSetting[], changed?: string, unchanged?: string) => void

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

function createOrderFeedback(): { element: HTMLElement; save: SaveSources } {
	let previousOrder: string[] | undefined
	const element = el('div', 'order-feedback')
	const status = el('p', 'order-status', m.order.saved)
	status.setAttribute('role', 'status')
	status.setAttribute('aria-atomic', 'true')
	status.tabIndex = -1
	const undo = el('button', 'link-btn order-undo', m.order.undo)
	undo.type = 'button'
	undo.hidden = true
	undo.setAttribute('aria-label', m.order.undoOrder)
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
		sources?.render(listedSources(), activeWindow)
		renderPreview()
		updateSourceCount()
		status.focus({ preventScroll: true })
	})
	element.append(status, undo)
	return {
		element,
		save(next, changed = m.order.updated, unchanged) {
			const current = getSettings().sources
			const nextIds = new Set(next.map((source) => source.id))
			const currentIds = new Set(current.map((source) => source.id))
			const before = current.filter((source) => nextIds.has(source.id))
			const after = next.filter((source) => currentIds.has(source.id))
			if (before.some((source, index) => source.id !== after[index]?.id)) {
				previousOrder = current.map((source) => source.id)
				undo.hidden = false
				status.textContent = changed
			} else if (unchanged) status.textContent = unchanged
			const merged = replaceSourceOrder(current, next)
			if (
				current.length !== merged.length ||
				current.some(
					(source, index) =>
						source.id !== merged[index]?.id || source.enabled !== merged[index]?.enabled
				)
			)
				updateSettings({ sources: merged })
		},
	}
}

function temperatureHint(): string {
	const activity = anyHeat() ? m.order.active : m.order.inactive
	const cooling = activeWindow === 'all' ? m.order.keep : m.order.half
	return `${activity} ${cooling}`
}

function renderTemperatureBar(save: SaveSources): HTMLElement {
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
		hint.textContent = temperatureHint()
		sources?.render(listedSources(), activeWindow)
	})
	const sort = el('button', 'link-btn temp-sort', m.common.sort)
	sort.type = 'button'
	sort.addEventListener('click', () => {
		const heat = temperatures(activeWindow)
		const sorted = (sources?.visible() ?? []).sort(
			(a, b) => (heat.get(b.id) ?? 0) - (heat.get(a.id) ?? 0)
		)
		save(sorted, m.order.sorted, m.order.alreadySorted)
		sources?.render(listedSources(), activeWindow)
		renderPreview()
	})
	bar.append(label, select, sort, hint)
	return bar
}

function updateSourceCount(): void {
	const count = dialog?.querySelector<HTMLElement>('.source-count')
	const listed = listedSources()
	if (count)
		count.textContent = message(m.order.available, {
			enabled: listed.filter((source) => source.enabled).length,
			total: listed.length,
		})
	const hint = dialog?.querySelector<HTMLElement>('.temp-hint')
	if (hint) hint.textContent = temperatureHint()
}

function renderGroupLegend(): HTMLElement {
	const legend = el('ul', 'src-legend')
	legend.setAttribute('aria-label', m.order.groups)
	for (const group of GROUPS) {
		const item = el('li', 'src-legend-item')
		item.style.setProperty('--group-color', group.color)
		item.append(el('span', 'src-dot'), el('span', undefined, group.label))
		legend.append(item)
	}
	return legend
}

function renderBulkBar(save: SaveSources, toggle: HTMLButtonElement): HTMLElement {
	const bar = el('div', 'bulk-bar')
	const shuffle = el('button', 'link-btn bulk-shuffle', m.order.shuffle)
	shuffle.type = 'button'
	shuffle.addEventListener('click', () => {
		const listed = sources?.visible() ?? []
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
		sources?.render(listedSources(), activeWindow)
		renderPreview()
	})
	bar.append(toggle, shuffle)
	return bar
}

function sourceTools(save: SaveSources, bulk: HTMLButtonElement, toolsBody: HTMLElement) {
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
	toolsBody.append(renderTemperatureBar(save), renderBulkBar(save, bulk))
	tools.append(toolsHead, el('p', 'source-count'), toolsBody, el('p', 'source-hint', m.order.drag))
	for (const action of tools.querySelectorAll('button')) {
		action.popoverTargetElement = tools
		action.popoverTargetAction = 'hide'
	}
	return { tools, trigger }
}

function build(onEnable?: (id: string) => void): HTMLDialogElement {
	const sheet = el('dialog', 'sheet')
	sheet.id = 'manage-sheet'
	sheet.setAttribute('aria-labelledby', 'manage-title')
	sheet.setAttribute('closedby', 'any')
	enableOutsideDismiss(sheet)
	const clearHighlight = (): void => {
		sheet.querySelector('.src.is-highlighted')?.classList.remove('is-highlighted')
	}
	sheet.addEventListener('pointerdown', clearHighlight, { once: true })
	sheet.addEventListener('keydown', clearHighlight, { once: true })

	const head = el('header', 'sheet-head')
	const heading = el('div', 'sheet-heading')
	const title = el('h2', undefined, m.common.manageSources)
	title.id = 'manage-title'
	heading.append(title, el('p', 'sheet-subtitle', m.order.help))
	const done = dialogCloseButton(sheet, 'link-btn done', m.common.done)
	head.append(heading, done)

	const previewWrap = el('div', 'strip-preview')
	previewWrap.append(el('p', 'preview-label', m.order.readingOrder))
	preview = el('div', 'strip-row')
	preview.setAttribute('aria-hidden', 'true')
	const order = createOrderFeedback()
	previewWrap.append(preview, order.element)

	const body = el('div', 'sheet-body')
	const toolsBody = el('div', 'source-tools-body')
	const sourcesSection = el('details', 'sheet-section')
	sourcesSection.open = true
	sources = createSourceList({
		grouped: false,
		onChange: (next) => {
			order.save(next)
			renderPreview()
			updateSourceCount()
		},
		onFilter: (filtered, count) => {
			const sort = toolsBody.querySelector<HTMLButtonElement>('.temp-sort')
			const shuffle = toolsBody.querySelector<HTMLButtonElement>('.bulk-shuffle')
			if (sort) {
				sort.disabled = count < 2
				sort.textContent = filtered ? m.order.sortShown : m.common.sort
			}
			if (shuffle) {
				shuffle.disabled = count < 2
				shuffle.textContent = filtered ? m.order.shuffleShown : m.order.shuffle
			}
		},
		onEnable: (id) => onEnable?.(id),
		scroller: body,
		refresh: () => sources?.render(listedSources(), activeWindow),
		onActive: (id) => {
			activeId = id
			renderPreview()
		},
	})
	sheet.addEventListener('close', sources.artwork.disconnect, { once: true })
	const prefs = el('div', 'prefs')
	prefs.append(
		interfaceLanguage(),
		renderThemePicker(),
		renderReading(),
		renderSwipeSettings(),
		renderStatsSection(),
		renderReset()
	)
	const sourcesWrap = el('div', 'sources-wrap')
	const { search, searchWrap, languageFilter } = sources
	const { tools, trigger } = sourceTools(order.save, sources.bulk, toolsBody)
	search.after(trigger)
	previewWrap.prepend(searchWrap)
	search.addEventListener('input', () => {
		body.scrollTop = 0
	})
	const settingsSection = el('details', 'sheet-section')
	const sourcesHead = el('summary', 'section-head sources-head', m.common.sources)
	const settingsHead = el('summary', 'section-head', m.common.settings)
	let sourceScrollTop = 0
	let sourcesOpen = sourcesSection.open
	const find = el('button', 'icon-btn find-source')
	find.type = 'button'
	find.title = m.common.search
	find.setAttribute('aria-label', m.common.search)
	find.setAttribute('aria-controls', search.id)
	find.append(icon('search'))
	find.addEventListener('click', () => {
		sourcesSection.open = true
		sourcesOpen = true
		search.focus({ preventScroll: true })
		body.scrollTop = 0
	})
	done.before(find)
	sourcesSection.addEventListener('toggle', () => {
		if (sourcesSection.open === sourcesOpen) return
		sourcesOpen = sourcesSection.open
		if (!sheet.isConnected || !sheet.open) return
		sourceScrollTop = 0
		body.scrollTo({ top: 0, behavior: 'instant' })
	})
	settingsSection.addEventListener('toggle', () => {
		if (!sheet.isConnected || !sheet.open) return
		if (settingsSection.open) {
			sourceScrollTop = body.scrollTop
			const headers =
				sourcesHead.getBoundingClientRect().height + settingsHead.getBoundingClientRect().height
			const top =
				sourceScrollTop +
				prefs.getBoundingClientRect().top -
				body.getBoundingClientRect().top -
				headers
			body.scrollTo({ top: Math.ceil(top), behavior: 'instant' })
		} else {
			body.scrollTo({ top: sourceScrollTop, behavior: 'instant' })
		}
	})
	refreshAvailableSources = () => {
		const readingSettings =
			settingsSection.open &&
			Math.floor(settingsHead.getBoundingClientRect().top) <=
				Math.ceil(sourcesHead.getBoundingClientRect().bottom)
		const top = readingSettings ? Math.floor(prefs.getBoundingClientRect().top) : undefined
		sources?.render(listedSources(), activeWindow)
		renderPreview()
		updateSourceCount()
		if (top !== undefined) body.scrollTop += Math.floor(prefs.getBoundingClientRect().top) - top
	}
	settingsSection.append(settingsHead, prefs)
	sourcesWrap.append(previewWrap, languageFilter, renderGroupLegend(), ...sources.nodes, tools)
	sourcesSection.append(sourcesHead, sourcesWrap)
	const sections = el('div', 'sheet-sections')
	sections.append(sourcesSection, settingsSection)
	body.append(sections)

	sheet.append(head, body)
	document.body.append(sheet)
	return sheet
}

export function openManageDialog(focusSource?: string, onEnable?: (id: string) => void): void {
	sources?.artwork.disconnect()
	dialog?.remove()
	dialog = build(onEnable)
	sources?.render(listedSources(), activeWindow)
	renderPreview()
	updateSourceCount()
	dialog.showModal()
	if (focusSource) {
		const row = Array.from(dialog.querySelectorAll<HTMLElement>('.src')).find(
			(item) => item.dataset.id === focusSource
		)
		row?.classList.add('is-highlighted')
		row?.scrollIntoView({ block: 'nearest' })
	}
	void checkHosted()
}

onAvailabilityChange(() => {
	if (dialog?.open) refreshAvailableSources?.()
})
