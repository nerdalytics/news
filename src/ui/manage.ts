import { isAvailable, onAvailabilityChange } from '../availability'
import { checkHosted } from '../hosted-check'
import {
	type BlockedMode,
	DESC_MAX,
	enabledIds,
	getSettings,
	type SourceSetting,
	type Theme,
	updateSettings,
	withHiddenSources,
} from '../settings'
import { sourceById } from '../sources/index'
import { GROUPS } from '../sources/types'
import { anyHeat, temperature, WINDOW_LABELS, WINDOWS, type Window } from '../temperature'
import { el, enableOutsideDismiss, mountBadgeIcon } from './dom'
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
let sessionEnabled: string[] = []
let bulkApplying = false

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
	section.setAttribute('aria-label', 'Statistics')
	const stats = el('button', 'settings-link', 'Reading statistics')
	stats.type = 'button'
	stats.addEventListener('click', () => openStatsDialog())
	section.append(
		el('h3', undefined, 'Your data'),
		el(
			'p',
			'pref-description',
			'See what you read, explore source activity, and restore hidden entries.'
		),
		stats
	)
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

function renderTemperatureBar(): HTMLElement {
	const bar = el('div', 'temp-bar')
	bar.classList.toggle('is-cold', !anyHeat())
	const label = el('label', 'temp-label', 'Temperature')
	label.htmlFor = 'temperature-window'
	const select = el('select', 'select temp-window')
	select.id = 'temperature-window'
	for (const window of WINDOWS) select.append(new Option(WINDOW_LABELS[window], window))
	select.value = activeWindow
	select.addEventListener('change', () => {
		activeWindow = select.value as Window
		sources?.render(listedSources(), activeWindow)
	})
	const sort = el('button', 'link-btn temp-sort', 'Sort by temperature')
	sort.type = 'button'
	sort.addEventListener('click', () => {
		const sorted = [...listedSources()].sort(
			(a, b) => temperature(b.id, activeWindow) - temperature(a.id, activeWindow)
		)
		updateSettings({ sources: withHiddenSources(sorted) })
		sources?.render(listedSources(), activeWindow)
		renderPreview()
	})
	bar.append(label, select, sort)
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

function renderBulkBar(): HTMLElement {
	const bar = el('div', 'bulk-bar')
	const toggle = el('button', 'link-btn bulk-toggle', allEnabled() ? 'Disable all' : 'Enable all')
	toggle.type = 'button'
	toggle.addEventListener('click', () => {
		bulkApplying = true
		sources?.setAll(!allEnabled())
		bulkApplying = false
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
		updateSettings({ sources: withHiddenSources([...enabled, ...disabled]) })
		sources?.render(listedSources(), activeWindow)
		renderPreview()
	})
	bar.append(toggle, shuffle)
	return bar
}

function build(): HTMLDialogElement {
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
	sheet.addEventListener('close', () => {
		const enabled = new Set(enabledIds())
		const target = sessionEnabled.findLast((id) => {
			const source = sourceById(id)
			return source !== undefined && enabled.has(id) && isAvailable(source)
		})
		sessionEnabled = []
		if (target && location.hash.slice(1) !== target) location.hash = `#${target}`
	})
	head.append(heading, done)

	previewWrap = el('div', 'strip-preview')
	previewWrap.setAttribute('aria-hidden', 'true')
	previewWrap.append(el('p', 'preview-label', 'Reading order'))
	preview = el('div', 'strip-row')
	previewWrap.append(preview)

	const body = el('div', 'sheet-body')
	const sourcesSection = el('details', 'sheet-section')
	sourcesSection.open = true
	sources = createSourceList({
		grouped: false,
		onChange: (next) => {
			if (!bulkApplying) {
				const before = new Set(enabledIds())
				for (const setting of next)
					if (setting.enabled && !before.has(setting.id)) sessionEnabled.push(setting.id)
			}
			updateSettings({ sources: withHiddenSources(next) })
			renderPreview()
			updateBulkToggle()
		},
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
		el('p', 'source-hint', 'Drag a handle to move a source. Changes save as you go.')
	)
	const tools = el('details', 'source-tools')
	const toolsBody = el('div', 'source-tools-body')
	toolsBody.append(renderTemperatureBar(), renderBulkBar())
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

export function openManageDialog(focusSource?: string): void {
	dialog?.remove()
	dialog = build()
	sessionEnabled = []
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
