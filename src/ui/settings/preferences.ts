import { m, message } from '../../i18n/index.ts'
import { getSettings, updateSettings } from '../../settings.ts'
import {
	DESC_MAX,
	parseBlockedMode,
	parseDescLines,
	type Theme,
} from '../../storage/settings-codecs.ts'
import { blockedModeSelect } from '../blocked-mode-select.ts'
import { el } from '../dom.ts'
import { SWIPE_ACTIONS, SWIPE_DESCRIPTIONS, type SwipeSlot } from '../gestures.ts'
import { interfaceLanguage } from '../interface-language.ts'
import { renderReset, renderStatsSection } from './data.ts'

const THEMES: ReadonlyArray<readonly [value: Theme, label: string]> = [
	['auto', m.settings.auto],
	['light', m.settings.light],
	['dark', m.settings.dark],
]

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

export function readerPreferences(refresh: () => void): HTMLElement {
	const prefs = el('div', 'prefs')
	prefs.append(
		interfaceLanguage(),
		renderThemePicker(),
		renderReading(),
		renderSwipeSettings(),
		renderStatsSection(refresh),
		renderReset()
	)
	return prefs
}
