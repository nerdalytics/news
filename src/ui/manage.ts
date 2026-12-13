import { isAvailable, onAvailabilityChange } from '../availability'
import { checkHosted } from '../hosted-check'
import {
	type BlockedMode,
	DESC_MAX,
	getSettings,
	type SourceSetting,
	type Theme,
	updateSettings,
} from '../settings'
import { sourceById } from '../sources/index'
import { GROUPS } from '../sources/types'
import { anyHeat, temperature, WINDOW_LABELS, WINDOWS, type Window } from '../temperature'
import { el, enableOutsideDismiss, mountBadgeIcon } from './dom'
import { openDomainListDialog } from './domain-list-dialog'
import { SWIPE_ACTIONS, SWIPE_DESCRIPTIONS, type SwipeSlot } from './gestures'
import { createSourceList, type SourceList } from './source-list'
import { openStatsDialog } from './stats-dialog'

const THEMES: ReadonlyArray<readonly [value: Theme, label: string]> = [
	['auto', 'Auto'],
	['light', 'Light'],
	['dark', 'Dark'],
]

let dialog: HTMLDialogElement | undefined
let sources: SourceList | undefined
let refreshAvailableSources: (() => void) | undefined
let activeWindow: Window = 'day'

function renderThemePicker(): HTMLElement {
	const group = el('fieldset', 'pref pref-appearance')
	group.append(
		el('legend', undefined, 'Appearance'),
		el('p', 'pref-description', 'Follow your device, or choose your own light.')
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
	['left', 'Short swipe left'],
	['right', 'Short swipe right'],
	['leftLong', 'Long swipe left'],
	['rightLong', 'Long swipe right'],
]

const NO_ACTION = ''

function renderSwipeSelect(slot: SwipeSlot, label: string): HTMLElement {
	const row = el('label', 'select-row')
	const select = el('select', 'select')
	select.append(new Option('Nothing', NO_ACTION))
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
		el('h3', undefined, 'Swipe gestures'),
		el('p', 'pref-description', 'Give a short or long swipe its own action. Mouse drags work too.'),
		grid
	)
	return section
}

function renderStatsSection(): HTMLElement {
	const section = el('section', 'pref pref-stats pref-data')
	section.setAttribute('aria-label', 'Your data')
	const stats = el('button', 'settings-link', 'Reading statistics')
	stats.type = 'button'
	const refreshDomains = (): void => {
		for (const button of section.querySelectorAll<HTMLButtonElement>('.settings-domains')) {
			const kind = button.dataset.kind === 'blocked' ? 'blocked' : 'favorites'
			const label = kind === 'favorites' ? 'Favorite domains' : 'Blocked domains'
			button.textContent = `${label} (${getSettings()[kind].length})`
		}
	}
	stats.addEventListener('click', () => {
		openStatsDialog().addEventListener('close', refreshDomains, { once: true })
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
	section.append(
		el('h3', undefined, 'Your data'),
		el(
			'p',
			'pref-description',
			'View activity, restore hidden entries, and manage favorite or blocked domains.'
		),
		stats,
		domains('favorites'),
		domains('blocked')
	)
	refreshDomains()
	return section
}

function descLabel(lines: number): string {
	if (lines <= 0) return 'Off'
	if (lines >= DESC_MAX) return 'Max'
	return lines === 1 ? '1 line' : `${lines} lines`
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
		const lines = Number(input.value)
		value.textContent = descLabel(lines)
		input.setAttribute('aria-valuetext', descLabel(lines))
		updateSettings({ descLines: lines })
	})
	row.append(el('span', undefined, 'Description length'), input, value)
	return row
}

const BLOCKED_MODES: ReadonlyArray<readonly [value: BlockedMode, label: string]> = [
	['dim', 'Dim and cross out'],
	['hide', 'Hide entries'],
]

function renderBlockedModeSelect(): HTMLElement {
	const row = el('label', 'select-row')
	const select = el('select', 'select')
	for (const [value, label] of BLOCKED_MODES) select.append(new Option(label, value))
	select.value = getSettings().blockedMode
	select.addEventListener('change', () => {
		const mode = BLOCKED_MODES.find(([value]) => value === select.value)?.[0]
		if (mode) updateSettings({ blockedMode: mode })
	})
	row.append(el('span', undefined, 'Blocked domains'), select)
	return row
}

function renderLayoutSelect(): HTMLElement {
	const row = el('label', 'select-row')
	const select = el('select', 'select layout-select')
	select.append(
		new Option('Focused source', 'focus'),
		new Option('Side-by-side sources', 'columns')
	)
	select.value = getSettings().layout
	select.addEventListener('change', () => {
		if (select.value === 'focus' || select.value === 'columns')
			updateSettings({ layout: select.value })
	})
	row.append(el('span', undefined, 'Reading layout'), select)
	return row
}

function renderReading(): HTMLElement {
	const section = el('section', 'pref pref-reading')
	section.append(
		el('h3', undefined, 'Reading'),
		el('p', 'pref-description', 'Set the layout and the detail you want to see.'),
		renderLayoutSelect(),
		renderSwitch('Open links in a new tab', getSettings().newTab, (newTab) =>
			updateSettings({ newTab })
		),
		renderDescSlider(),
		renderSwitch('Show status row', getSettings().showStatus, (showStatus) =>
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
const RESET_LABEL = 'Start fresh'
const CONFIRM_LABEL = 'Tap again to delete everything'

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
			const { startFresh } = await import('../reset')
			await startFresh()
			return
		}
		armed = true
		button.textContent = CONFIRM_LABEL
		timer = window.setTimeout(disarm, CONFIRM_WINDOW_MS)
	})
	section.append(
		el('h3', undefined, 'Start fresh'),
		el(
			'p',
			undefined,
			'Your choices stay in this browser. Start fresh removes your sources, preferences, reading activity, favorite and blocked sites, opened and hidden entries, and cached feeds. You will choose your sources again.'
		),
		button
	)
	return section
}

let preview: HTMLElement | null = null
let previewWrap: HTMLElement | null = null
let activeId: string | null = null

function renderPreview(): void {
	if (!preview) return
	const badges = (sources?.read() ?? [])
		.filter((setting) => setting.enabled)
		.map((setting) => {
			const source = sourceById(setting.id)
			if (!source) return null
			const badge = el('span', 'badge preview-badge', source.mark)
			badge.style.setProperty('--badge-bg', source.badge[0])
			badge.style.setProperty('--badge-fg', source.badge[1])
			mountBadgeIcon(badge, source)
			badge.dataset.id = source.id
			if (source.id === activeId) badge.classList.add('is-active')
			return badge
		})
		.filter((badge): badge is HTMLElement => badge !== null)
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
	const status = el('p', 'order-status', 'Changes save as you go.')
	status.setAttribute('role', 'status')
	status.setAttribute('aria-atomic', 'true')
	status.tabIndex = -1
	const undo = el('button', 'link-btn order-undo', 'Undo')
	undo.type = 'button'
	undo.hidden = true
	undo.setAttribute('aria-label', 'Undo source order change')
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
		status.textContent = 'Previous reading order restored.'
		sources?.render(listedSources(), activeWindow)
		renderPreview()
		updateBulkToggle()
		status.focus({ preventScroll: true })
	})
	element.append(status, undo)
	return {
		element,
		save(next, changed = 'Reading order updated.', unchanged) {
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
	const activity = anyHeat()
		? 'Temperature reflects your activity.'
		: 'No activity yet. Reading and using sources builds temperature.'
	const cooling =
		activeWindow === 'all'
			? 'No cooling keeps all recorded activity.'
			: 'Its weight halves after this time.'
	return `${activity} ${cooling}`
}

function renderTemperatureBar(save: SaveSources): HTMLElement {
	const bar = el('div', 'temp-bar')
	const label = el('label', 'temp-label', 'Cooling time')
	label.htmlFor = 'temperature-window'
	const select = el('select', 'select temp-window')
	select.id = 'temperature-window'
	select.setAttribute('aria-describedby', 'temperature-hint')
	for (const window of WINDOWS) select.append(new Option(WINDOW_LABELS[window], window))
	select.value = activeWindow
	const hint = el('p', 'temp-hint', temperatureHint())
	hint.id = 'temperature-hint'
	select.addEventListener('change', () => {
		activeWindow = select.value as Window
		hint.textContent = temperatureHint()
		sources?.render(listedSources(), activeWindow)
	})
	const sort = el('button', 'link-btn temp-sort', 'Sort by temperature')
	sort.type = 'button'
	sort.addEventListener('click', () => {
		const sorted = [...listedSources()].sort(
			(a, b) => temperature(b.id, activeWindow) - temperature(a.id, activeWindow)
		)
		save(sorted, 'Sorted by temperature.', 'Already sorted by temperature.')
		sources?.render(listedSources(), activeWindow)
		renderPreview()
	})
	bar.append(label, select, sort, hint)
	return bar
}

function allEnabled(): boolean {
	const listed = listedSources()
	return listed.length > 0 && listed.every((setting) => setting.enabled)
}

function updateBulkToggle(): void {
	const button = dialog?.querySelector<HTMLButtonElement>('.bulk-toggle')
	if (button) button.textContent = allEnabled() ? 'Disable all' : 'Enable all'
	const count = dialog?.querySelector<HTMLElement>('.source-count')
	const listed = listedSources()
	if (count)
		count.textContent = `${listed.filter((source) => source.enabled).length} enabled · ${listed.length} available`
	const hint = dialog?.querySelector<HTMLElement>('.temp-hint')
	if (hint) hint.textContent = temperatureHint()
}

function renderGroupLegend(): HTMLElement {
	const legend = el('ul', 'src-legend')
	legend.setAttribute('aria-label', 'Source groups')
	for (const group of GROUPS) {
		const item = el('li', 'src-legend-item')
		item.style.setProperty('--group-color', group.color)
		item.append(el('span', 'src-dot'), el('span', undefined, group.label))
		legend.append(item)
	}
	return legend
}

function renderBulkBar(save: SaveSources): HTMLElement {
	const bar = el('div', 'bulk-bar')
	const toggle = el('button', 'link-btn bulk-toggle', allEnabled() ? 'Disable all' : 'Enable all')
	toggle.type = 'button'
	toggle.addEventListener('click', () => {
		sources?.setAll(!allEnabled())
		updateBulkToggle()
	})
	const shuffle = el('button', 'link-btn bulk-shuffle', 'Shuffle enabled')
	shuffle.type = 'button'
	shuffle.addEventListener('click', () => {
		const listed = listedSources()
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
		save([...enabled, ...disabled], 'Enabled sources shuffled.', 'Reading order stayed the same.')
		sources?.render(listedSources(), activeWindow)
		renderPreview()
	})
	bar.append(toggle, shuffle)
	return bar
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
	const title = el('h2', undefined, 'Manage sources')
	title.id = 'manage-title'
	heading.append(title, el('p', 'sheet-subtitle', 'Choose what you read. Make the order yours.'))
	const done = el('button', 'link-btn done', 'Done')
	done.type = 'button'
	if ('commandForElement' in HTMLButtonElement.prototype) {
		done.setAttribute('commandfor', sheet.id)
		done.setAttribute('command', 'close')
	} else done.addEventListener('click', () => sheet.close())
	head.append(heading, done)

	previewWrap = el('div', 'strip-preview')
	previewWrap.append(el('p', 'preview-label', 'Reading order'))
	preview = el('div', 'strip-row')
	preview.setAttribute('aria-hidden', 'true')
	const order = createOrderFeedback()
	previewWrap.append(preview, order.element)

	const body = el('div', 'sheet-body')
	const sourcesSection = el('details', 'sheet-section')
	sourcesSection.open = true
	sources = createSourceList({
		grouped: false,
		onChange: (next) => {
			order.save(next)
			renderPreview()
			updateBulkToggle()
		},
		onEnable: (id) => onEnable?.(id),
		scroller: body,
		refresh: () => sources?.render(listedSources(), activeWindow),
		onActive: (id) => {
			activeId = id
			renderPreview()
		},
	})
	const prefs = el('div', 'prefs')
	prefs.append(
		renderThemePicker(),
		renderReading(),
		renderSwipeSettings(),
		renderStatsSection(),
		renderReset()
	)
	const sourcesWrap = el('div', 'sources-wrap')
	const sourceIntro = el('div', 'source-intro')
	sourceIntro.append(
		el('p', 'source-count'),
		el('p', 'source-hint', 'Drag a handle to move a source.')
	)
	const tools = el('details', 'source-tools')
	const toolsBody = el('div', 'source-tools-body')
	toolsBody.append(renderTemperatureBar(order.save), renderBulkBar(order.save))
	tools.append(el('summary', 'source-tools-head', 'Sort & select'), toolsBody)
	const settingsSection = el('details', 'sheet-section')
	const sourcesHead = el('summary', 'section-head', 'Sources')
	const settingsHead = el('summary', 'section-head', 'Settings')
	let sourceScrollTop = 0
	let sourcesOpen = sourcesSection.open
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
				body.scrollTop +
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
		updateBulkToggle()
		if (top !== undefined) body.scrollTop += Math.floor(prefs.getBoundingClientRect().top) - top
	}
	settingsSection.append(settingsHead, prefs)
	sourcesWrap.append(
		sourceIntro,
		tools,
		previewWrap,
		sources.searchWrap,
		renderGroupLegend(),
		...sources.nodes
	)
	sourcesSection.append(sourcesHead, sourcesWrap)
	const sections = el('div', 'sheet-sections')
	sections.append(sourcesSection, settingsSection)
	body.append(sections)

	sheet.append(head, body)
	document.body.append(sheet)
	return sheet
}

export function openManageDialog(focusSource?: string, onEnable?: (id: string) => void): void {
	dialog?.remove()
	dialog = build(onEnable)
	sources?.render(listedSources(), activeWindow)
	dialog.showModal()
	renderPreview()
	updateBulkToggle()
	if (focusSource) {
		const row = dialog.querySelector<HTMLElement>(`.src[data-id="${focusSource}"]`)
		row?.scrollIntoView({ block: 'center' })
		row?.classList.add('is-highlighted')
	}
	void checkHosted()
}

onAvailabilityChange(() => {
	if (dialog?.open) refreshAvailableSources?.()
})
