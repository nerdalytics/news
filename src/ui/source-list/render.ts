import { compileBlocklist } from '../../blocklist.ts'
import { decimal, m, message } from '../../i18n/index.ts'
import { getBlocklist } from '../../settings.ts'
import { sourceById } from '../../sources/index.ts'
import {
	GROUPS,
	type GroupId,
	groupColor,
	LANGUAGES,
	type SourceMeta,
} from '../../sources/types.ts'
import type { SourceSetting } from '../../storage/settings-codecs.ts'
import { temperatures, WINDOW_LABELS, type Window } from '../../temperature.ts'
import { openBlocklistDialog } from '../blocklist-dialog.ts'
import { el, icon, mountBadgeIcon } from '../dom.ts'
import type { sourceArtwork } from '../source-artwork.ts'
import { thermo } from '../thermo.ts'
import { placeRows, rowsOf } from './rows.ts'

interface RenderOptions {
	prefix: string
	grouped: boolean
	headers: Map<GroupId, HTMLElement>
	artwork: ReturnType<typeof sourceArtwork>
}

function updateFilter(button: HTMLButtonElement, source: SourceMeta): void {
	const blocklist = getBlocklist(source.id)
	const active =
		blocklist.age !== undefined || compileBlocklist(blocklist.keywords, blocklist.advanced) !== null
	button.classList.toggle('has-filter', active)
	button.setAttribute(
		'aria-label',
		message(active ? m.blocklist.active : m.blocklist.forSource, { name: source.name })
	)
	button.title = active ? m.blocklist.edit : m.blocklist.set
}

function describe(source: SourceMeta): string {
	const method = source.fetch === 'browser' ? m.filters.browser : source.fetch.toUpperCase()
	const marks = source.comments ? [m.filters.comments, method] : [method]
	return `${LANGUAGES[source.language]} · ${source.tagline} · ${marks.join(' · ')}`
}

function filterButton(row: HTMLElement, source: SourceMeta) {
	const filter = el('button', 'src-filter')
	filter.type = 'button'
	filter.setAttribute('aria-haspopup', 'dialog')
	filter.addEventListener('click', () => {
		const dialog = openBlocklistDialog(source.id)
		row.classList.add('is-highlighted')
		dialog.addEventListener(
			'close',
			() => {
				row.classList.remove('is-highlighted')
				updateFilter(filter, source)
			},
			{ once: true }
		)
	})

	return filter
}

function renderRow(
	source: SourceMeta,
	enabled: boolean,
	grouped: boolean,
	prefix: string
): HTMLLIElement {
	const row = el('li', 'src')
	row.dataset.id = source.id
	row.dataset.group = source.group
	row.style.setProperty('--group-color', groupColor(source.group))

	const main = el('div', 'src-main')
	const check = el('input', 'check')
	check.type = 'checkbox'
	check.checked = enabled
	check.setAttribute('aria-label', source.name)
	const badge = el('span', 'badge', source.mark)
	badge.style.setProperty('--badge-bg', source.badge[0])
	badge.style.setProperty('--badge-fg', source.badge[1])
	const name = el('span', 'src-name')
	if (!grouped) name.append(el('span', 'src-dot'))
	name.append(source.name)
	const text = el('span', 'src-text')
	const description = el('span', 'src-tag', describe(source))
	description.id = `${prefix}-${source.id}-description`
	text.append(name, description)
	const gauge = el('span', 'src-thermo')
	gauge.id = `${prefix}-${source.id}-temperature`
	gauge.setAttribute('role', 'img')
	check.setAttribute('aria-describedby', `${description.id} ${gauge.id}`)
	main.append(check, badge, text, gauge)

	const handle = el('button', 'handle')
	handle.type = 'button'
	handle.title = m.filters.drag
	handle.setAttribute('aria-label', message(m.filters.move, { name: source.name }))

	row.append(main, filterButton(row, source), handle)
	return row
}

function temperatureScale(sources: readonly SourceSetting[], window: Window) {
	const temps = temperatures(window)
	const max = Math.max(0, ...sources.map(({ id }) => temps.get(id) ?? 0))
	const cooling =
		window === 'all'
			? m.time.forever
			: message(m.time.halfLife, { duration: WINDOW_LABELS[window] })
	return { temps, max, cooling }
}

function updateRow(
	row: HTMLElement,
	source: SourceMeta,
	scale: ReturnType<typeof temperatureScale>,
	artwork: RenderOptions['artwork']
): void {
	const { temps, max, cooling } = scale
	const heat = temps.get(source.id) ?? 0
	const fraction = max > 0 ? heat / max : 0
	const gauge = row.querySelector<HTMLElement>('.src-thermo')
	gauge?.classList.toggle('is-cold', !temps.has(source.id))
	gauge?.setAttribute(
		'aria-label',
		message(m.time.temperature, { value: decimal.format(heat), cooling })
	)
	const filter = row.querySelector<HTMLButtonElement>('.src-filter')
	if (filter) updateFilter(filter, source)
	const svg = gauge?.querySelector<SVGElement>('.thermo')
	if (svg) svg.style.setProperty('--heat', String(fraction))
	else {
		artwork.load(row, () => {
			const badge = row.querySelector<HTMLElement>('.badge')
			if (badge) mountBadgeIcon(badge, source)
			gauge?.append(thermo(fraction))
			filter?.append(icon('filter'))
			row.querySelector('.handle')?.append(icon('grip'))
		})
	}
}

function groupHeader(group: (typeof GROUPS)[number], headers: RenderOptions['headers']) {
	let header = headers.get(group.id)
	if (!header) {
		header = el('li', 'src-group')
		header.dataset.group = group.id
		header.style.setProperty('--group-color', group.color)
		header.append(el('span', 'src-dot'), el('h3', undefined, group.label))
		headers.set(group.id, header)
	}
	return header
}

function appendGroups(
	sources: readonly SourceSetting[],
	headers: RenderOptions['headers'],
	sequence: HTMLElement[],
	pushRow: (setting: SourceSetting) => void
) {
	for (const group of GROUPS) {
		const members = sources.filter((setting) => sourceById(setting.id)?.group === group.id)
		if (members.length === 0) continue
		sequence.push(groupHeader(group, headers))
		for (const setting of members) pushRow(setting)
	}
}

export function renderSources(
	list: HTMLElement,
	sources: readonly SourceSetting[],
	window: Window,
	options: RenderOptions
) {
	const scale = temperatureScale(sources, window)
	const existing = new Map(rowsOf(list).map((row) => [row.dataset.id, row]))
	const sequence: HTMLElement[] = []
	const pushRow = (setting: SourceSetting): void => {
		const source = sourceById(setting.id)
		if (!source) return
		const previous = existing.get(setting.id)
		const row = previous ?? renderRow(source, setting.enabled, options.grouped, options.prefix)
		if (previous) {
			const check = row.querySelector<HTMLInputElement>('.check')
			if (check) check.checked = setting.enabled
			existing.delete(setting.id)
		}
		updateRow(row, source, scale, options.artwork)
		sequence.push(row)
	}
	if (options.grouped) appendGroups(sources, options.headers, sequence, pushRow)
	else for (const setting of sources) pushRow(setting)
	for (const row of existing.values()) {
		options.artwork.forget(row)
		row.remove()
	}
	placeRows(list, sequence)
}
