import './stats.css'
import { hiddenCount, showAllHidden } from '../hidden'
import { readCount } from '../read'
import { getSettings, updateSettings } from '../settings'
import { SOURCES } from '../sources/index'
import { GROUPS, type SourceMeta } from '../sources/types'
import {
	type Bucket,
	bucketFor,
	elapsedDays,
	PERIOD_LABELS,
	PERIODS,
	type Period,
	readStats,
	type StatsStore,
	totalsFor,
} from '../stats'
import { cadenceFactor, temperature } from '../temperature'
import { el, enableOutsideDismiss, mountBadgeIcon } from './dom'
import { type DomainListKind, openDomainListDialog } from './domain-list-dialog'

const number = new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 })
const PERIOD_SHORT_LABELS: Record<Period, string> = {
	day: 'Today',
	week: 'Week',
	month: 'Month',
	year: 'Year',
	all: 'Total',
}

interface SourceActivity {
	source: SourceMeta
	bucket: Bucket
	heat: number
}

function metric(label: string, value: string, note?: string): HTMLDivElement {
	const card = el('div', 'stats-metric')
	card.append(el('dt', 'stats-label', label), el('dd', 'stats-value', value))
	if (note) card.append(el('dd', 'stats-note', note))
	return card
}

function counters(bucket: Bucket, averages = false, now = Date.now()): HTMLDListElement {
	const list = el('dl', 'stats-metrics')
	const days = elapsedDays(bucket, now)
	for (const [kind, label] of [
		['opens', 'Source opens'],
		['clicks', 'Link clicks'],
		['refreshes', 'Refreshes'],
	] as const) {
		list.append(
			metric(
				label,
				number.format(bucket[kind]),
				averages ? `${(bucket[kind] / days).toFixed(1)} / day` : undefined
			)
		)
	}
	list.append(metric('Scroll distance', number.format(Math.round(bucket.scroll)), 'pixels'))
	return list
}

function section(title: string, className: string, id: string): HTMLElement {
	const node = el('section', className)
	const heading = el('h3', 'stats-heading', title)
	heading.id = id
	node.setAttribute('aria-labelledby', id)
	node.append(heading)
	return node
}

function disclosure(title: string, className: string): HTMLDetailsElement {
	const node = el('details', `stats-section ${className}`)
	const summary = el('summary', 'stats-section-head')
	summary.append(el('h3', 'stats-heading', title))
	node.append(summary)
	return node
}

function activity(store: StatsStore, now: number): HTMLElement {
	const node = section('Your activity', 'stats-activity', 'stats-activity-title')
	const periods = el('div', 'stats-periods')
	periods.setAttribute('role', 'group')
	periods.setAttribute('aria-label', 'Activity period')
	const content = el('div', 'stats-period-content')
	content.id = 'stats-period-content'
	content.setAttribute('aria-live', 'polite')
	content.setAttribute('aria-atomic', 'true')
	const buttons = new Map<Period, HTMLButtonElement>()
	const selectPeriod = (period: Period): void => {
		for (const [id, button] of buttons) button.setAttribute('aria-pressed', String(id === period))
		content.setAttribute('aria-label', `${PERIOD_LABELS[period]} activity`)
		const totals = totalsFor(store, period, now)
		content.replaceChildren(counters(totals, true, now))
		if (totals.opens + totals.clicks + totals.refreshes + totals.scroll === 0)
			content.append(
				el(
					'p',
					'stats-empty',
					'No activity recorded for this period yet. Counts appear as you read.'
				)
			)
	}
	for (const period of PERIODS) {
		const label = PERIOD_LABELS[period]
		const button = el('button', 'stats-period', PERIOD_SHORT_LABELS[period])
		button.type = 'button'
		button.setAttribute('aria-label', label)
		button.setAttribute('aria-controls', content.id)
		button.addEventListener('click', () => selectPeriod(period))
		buttons.set(period, button)
		periods.append(button)
	}
	selectPeriod('week')
	node.append(periods, content)
	return node
}

function libraries(): HTMLElement {
	const node = disclosure('Saved in this browser', 'stats-library')
	const list = el('dl', 'stats-library-grid')
	const hidden = el('div', 'stats-metric stats-hidden')
	const renderHidden = (): void => {
		const count = hiddenCount()
		hidden.replaceChildren(
			el('dt', 'stats-label', 'Hidden entries'),
			el('dd', 'stats-value', number.format(count))
		)
		if (count === 0) return
		const action = el('dd', 'stats-note')
		const restore = el('button', 'link-btn stats-restore', 'Show them again')
		restore.type = 'button'
		restore.addEventListener('click', () => {
			showAllHidden()
			updateSettings({})
			renderHidden()
			hidden.focus()
		})
		action.append(restore)
		hidden.append(action)
	}
	hidden.tabIndex = -1
	hidden.setAttribute('aria-live', 'polite')
	renderHidden()
	const domainMetric = (kind: DomainListKind, label: string): HTMLElement => {
		const card = metric(label, number.format(getSettings()[kind].length))
		const action = el('dd', 'stats-note')
		const button = el('button', 'link-btn stats-manage-domains', 'Manage')
		button.type = 'button'
		button.dataset.kind = kind
		button.setAttribute('aria-label', `Manage ${label.toLowerCase()}`)
		button.addEventListener('click', () => {
			openDomainListDialog(kind).addEventListener(
				'close',
				() => {
					const value = card.querySelector('.stats-value')
					if (value) value.textContent = number.format(getSettings()[kind].length)
				},
				{ once: true }
			)
		})
		action.append(button)
		card.append(action)
		return card
	}
	list.append(
		hidden,
		domainMetric('favorites', 'Favorite domains'),
		domainMetric('blocked', 'Blocked domains'),
		metric('Distinct links opened', number.format(readCount()), 'Up to 500 remembered links')
	)
	node.append(list)
	return node
}

function heatMeter(heat: number, peak: number): HTMLElement {
	const meter = el('span', 'stats-heat-track')
	meter.setAttribute('aria-hidden', 'true')
	meter.style.setProperty('--heat-fraction', String(peak > 0 ? heat / peak : 0))
	meter.append(el('span', 'stats-heat-fill'))
	return meter
}

function heatValue(heat: number): HTMLElement {
	const value = el('span', 'stats-heat-value')
	value.append(el('strong', undefined, heat.toFixed(1)), el('span', undefined, 'heat'))
	return value
}

function groups(entries: readonly SourceActivity[]): HTMLElement {
	const node = disclosure('Activity by group', 'stats-groups')
	const list = el('div', 'stats-group-list')
	const totals = GROUPS.map((group) => {
		const bucket: Bucket = { at: 0, opens: 0, clicks: 0, refreshes: 0, scroll: 0 }
		let heat = 0
		for (const entry of entries.filter((entry) => entry.source.group === group.id)) {
			bucket.opens += entry.bucket.opens
			bucket.clicks += entry.bucket.clicks
			bucket.refreshes += entry.bucket.refreshes
			bucket.scroll += entry.bucket.scroll
			heat += entry.heat
		}
		return { group, bucket, heat }
	})
	const peak = Math.max(...totals.map((entry) => entry.heat))
	for (const { group, bucket, heat } of totals) {
		const details = el('details', 'stats-detail stats-group')
		const summary = el('summary', 'stats-detail-head')
		const name = el('span', 'stats-group-name', group.label)
		name.style.setProperty('--group-color', group.color)
		summary.append(name, heatValue(heat), heatMeter(heat, peak))
		const body = el('div', 'stats-detail-body')
		body.append(el('p', 'stats-note', 'All-time activity'), counters(bucket))
		details.append(summary, body)
		list.append(details)
	}
	node.append(el('p', 'stats-note', '7-day heat · expand a group for all-time activity.'), list)
	return node
}

function sourceDetails(entry: SourceActivity, rank: number, peak: number): HTMLElement {
	const { source, bucket, heat } = entry
	const row = el('li', 'stats-source')
	row.dataset.source = source.id
	const details = el('details', 'stats-detail')
	const summary = el('summary', 'stats-detail-head')
	const name = el('span', 'stats-source-name')
	const position = el('span', 'stats-rank', String(rank))
	position.setAttribute('aria-hidden', 'true')
	const badge = el('span', 'badge', source.mark)
	badge.setAttribute('aria-hidden', 'true')
	badge.style.setProperty('--badge-bg', source.badge[0])
	badge.style.setProperty('--badge-fg', source.badge[1])
	mountBadgeIcon(badge, source)
	name.append(position, badge, el('span', undefined, source.name))
	summary.append(name, heatValue(heat), heatMeter(heat, peak))
	const body = el('div', 'stats-detail-body')
	body.append(
		el('p', 'stats-note', 'All-time activity'),
		counters(bucket),
		el('p', 'stats-cadence', `Cadence adjustment ×${cadenceFactor(source.id).toFixed(1)}`)
	)
	details.append(summary, body)
	row.append(details)
	return row
}

function sources(entries: readonly SourceActivity[]): HTMLElement {
	const node = section('Sources', 'stats-sources', 'stats-sources-title')
	node.append(
		el(
			'p',
			'stats-note',
			'Hottest first · 7-day half-life. Expand a source for its all-time activity.'
		)
	)
	const explainer = el('details', 'stats-explainer')
	explainer.append(
		el('summary', undefined, 'How temperature works'),
		el(
			'p',
			undefined,
			'Heat reflects engagement and gradually cools, with a half-life of seven days. It is not a count for the calendar week. Hosted sources are adjusted for their refresh cadence, so slower feeds are not penalized.'
		)
	)
	node.append(explainer)
	const search = el('input', 'stats-search')
	search.type = 'search'
	search.placeholder = 'Find a source'
	search.setAttribute('aria-label', 'Search reading statistics')
	const count = el('p', 'stats-result-count')
	count.setAttribute('role', 'status')
	const list = el('ol', 'stats-source-list')
	const sorted = [...entries].sort((a, b) => b.heat - a.heat)
	const peak = sorted[0]?.heat ?? 0
	const rows = sorted.map((entry, index) => {
		const row = sourceDetails(entry, index + 1, peak)
		list.append(row)
		return { row, text: `${entry.source.name} ${entry.source.tagline}`.toLocaleLowerCase() }
	})
	const renderSearch = (): void => {
		const query = search.value.trim().toLocaleLowerCase()
		let matches = 0
		for (const { row, text } of rows) {
			row.hidden = !text.includes(query)
			if (!row.hidden) matches++
		}
		count.textContent =
			matches === 0 ? 'No matching sources.' : `${matches} of ${entries.length} sources`
	}
	search.addEventListener('input', renderSearch)
	renderSearch()
	node.append(search, count, list)
	return node
}

export function openStatsDialog(): HTMLDialogElement {
	const existing = document.querySelector<HTMLDialogElement>('.stats-sheet[open]')
	if (existing) {
		existing.querySelector<HTMLButtonElement>('.done')?.focus()
		return existing
	}
	const dialog = el('dialog', 'sheet stats-sheet')
	dialog.setAttribute('aria-labelledby', 'stats-title')
	dialog.setAttribute('closedby', 'any')
	const head = el('header', 'sheet-head')
	const title = el('h2', undefined, 'Reading statistics')
	title.id = 'stats-title'
	const done = el('button', 'link-btn done', 'Done')
	done.type = 'button'
	done.addEventListener('click', () => dialog.close())
	head.append(title, done)
	const body = el('div', 'sheet-body stats-body')
	const store = readStats()
	const now = Date.now()
	const entries = SOURCES.map((source) => ({
		source,
		bucket: bucketFor(store, source.id, 'all', now),
		heat: temperature(source.id, 'week', now),
	}))
	body.append(activity(store, now), libraries(), groups(entries), sources(entries))
	dialog.append(head, body)
	dialog.addEventListener('close', () => dialog.remove(), { once: true })
	enableOutsideDismiss(dialog)
	document.body.append(dialog)
	dialog.showModal()
	return dialog
}
