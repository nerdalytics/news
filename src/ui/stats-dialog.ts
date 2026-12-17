import { decimal, language, locale, m, message } from '../i18n/index.ts'
import { MAX_SEARCH_LENGTH, searchText } from '../validation.ts'
import './stats.css'
import { hiddenCount, showAllHidden } from '../hidden.ts'
import { readCount } from '../read.ts'
import { getSettings, updateSettings } from '../settings.ts'
import { SOURCES } from '../sources/index.ts'
import { GROUPS, type SourceMeta } from '../sources/types.ts'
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
} from '../stats.ts'
import { cadenceFactor, temperatures } from '../temperature.ts'
import { dialogCloseButton, el, enableOutsideDismiss, mountBadgeIcon } from './dom.ts'
import { type DomainListKind, openDomainListDialog } from './domain-list-dialog.ts'
import { frequencySection } from './frequency.ts'

const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 })
const PERIOD_SHORT_LABELS: Record<Period, string> = {
	day: m.stats.today,
	week: m.stats.week,
	month: m.stats.month,
	year: m.stats.year,
	all: m.stats.total,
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
		['opens', m.stats.opens],
		['clicks', m.stats.clicks],
		['refreshes', m.stats.refreshes],
	] as const) {
		list.append(
			metric(
				label,
				number.format(bucket[kind]),
				averages
					? message(m.stats.daily, { value: decimal.format(bucket[kind] / days) })
					: undefined
			)
		)
	}
	list.append(metric(m.stats.scroll, number.format(Math.round(bucket.scroll)), m.stats.pixels))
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
	const node = section(m.stats.activity, 'stats-activity', 'stats-activity-title')
	const periods = el('div', 'stats-periods')
	periods.setAttribute('role', 'group')
	periods.setAttribute('aria-label', m.stats.period)
	const content = el('div', 'stats-period-content')
	content.id = 'stats-period-content'
	content.setAttribute('aria-live', 'polite')
	content.setAttribute('aria-atomic', 'true')
	const buttons = new Map<Period, HTMLButtonElement>()
	const selectPeriod = (period: Period): void => {
		for (const [id, button] of buttons) button.setAttribute('aria-pressed', String(id === period))
		content.setAttribute(
			'aria-label',
			message(m.stats.periodLabel, { period: PERIOD_LABELS[period] })
		)
		const totals = totalsFor(store, period, now)
		content.replaceChildren(counters(totals, true, now))
		if (totals.opens + totals.clicks + totals.refreshes + totals.scroll === 0)
			content.append(el('p', 'stats-empty', m.stats.empty))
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
	const node = disclosure(m.stats.saved, 'stats-library')
	const list = el('dl', 'stats-library-grid')
	const hidden = el('div', 'stats-metric stats-hidden')
	const renderHidden = (): void => {
		const count = hiddenCount()
		hidden.replaceChildren(
			el('dt', 'stats-label', m.stats.hidden),
			el('dd', 'stats-value', number.format(count))
		)
		if (count === 0) return
		const action = el('dd', 'stats-note')
		const restore = el('button', 'link-btn stats-restore', m.stats.restore)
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
		const button = el('button', 'link-btn stats-manage-domains', m.stats.manage)
		button.type = 'button'
		button.dataset.kind = kind
		button.setAttribute(
			'aria-label',
			message(m.stats.manageLabel, {
				label: language === 'de' ? label : label.toLocaleLowerCase(locale),
			})
		)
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
		domainMetric('favorites', m.common.favorites),
		domainMetric('blocked', m.common.blocked),
		metric(m.stats.links, number.format(readCount()), m.stats.limit)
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
	value.append(el('strong', undefined, decimal.format(heat)), el('span', undefined, m.stats.heat))
	return value
}

function groups(entries: readonly SourceActivity[]): HTMLElement {
	const node = disclosure(m.stats.byGroup, 'stats-groups')
	const list = el('div', 'stats-group-list')
	const totals = GROUPS.map((group) => {
		const bucket: Bucket = { at: 0, opens: 0, clicks: 0, refreshes: 0, scroll: 0 }
		let heat = 0
		for (const entry of entries) {
			if (entry.source.group !== group.id) continue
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
		body.append(el('p', 'stats-note', m.stats.allTime), counters(bucket))
		details.append(summary, body)
		list.append(details)
	}
	node.append(el('p', 'stats-note', m.stats.groupsHelp), list)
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
		el('p', 'stats-note', m.stats.allTime),
		counters(bucket),
		el(
			'p',
			'stats-cadence',
			message(m.stats.factor, { value: decimal.format(cadenceFactor(source.id)) })
		)
	)
	details.append(summary, body)
	row.append(details)
	return row
}

function sources(entries: readonly SourceActivity[]): HTMLElement {
	const node = section(m.common.sources, 'stats-sources', 'stats-sources-title')
	node.append(el('p', 'stats-note', m.stats.bySource))
	const explainer = el('details', 'stats-explainer')
	explainer.append(
		el('summary', undefined, m.stats.explanation),
		el('p', undefined, m.stats.detail)
	)
	node.append(explainer)
	const search = el('input', 'stats-search')
	search.type = 'search'
	search.maxLength = MAX_SEARCH_LENGTH
	search.placeholder = m.stats.find
	search.setAttribute('aria-label', m.stats.search)
	const count = el('p', 'stats-result-count')
	count.setAttribute('role', 'status')
	const list = el('ol', 'stats-source-list')
	const sorted = [...entries].sort((a, b) => b.heat - a.heat)
	const peak = sorted[0]?.heat ?? 0
	const rows = sorted.map((entry, index) => {
		const row = sourceDetails(entry, index + 1, peak)
		list.append(row)
		return { row, text: `${entry.source.name} ${entry.source.tagline}`.toLocaleLowerCase(locale) }
	})
	const renderSearch = (): void => {
		const query = searchText(search.value).toLocaleLowerCase(locale)
		let matches = 0
		for (const { row, text } of rows) {
			row.hidden = !text.includes(query)
			if (!row.hidden) matches++
		}
		count.textContent =
			matches === 0
				? m.stats.noMatches
				: message(m.stats.results, { matches, total: entries.length })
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
	const title = el('h2', undefined, m.common.stats)
	title.id = 'stats-title'
	const done = dialogCloseButton(dialog, 'link-btn done', m.common.done)
	head.append(title, done)
	const body = el('div', 'sheet-body stats-body')
	const store = readStats()
	const now = Date.now()
	const heat = temperatures('week', now)
	const entries = SOURCES.map((source) => ({
		source,
		bucket: bucketFor(store, source.id, 'all', now),
		heat: heat.get(source.id) ?? 0,
	}))
	body.append(
		frequencySection(),
		activity(store, now),
		libraries(),
		groups(entries),
		sources(entries)
	)
	dialog.append(head, body)
	dialog.addEventListener('close', () => dialog.remove(), { once: true })
	enableOutsideDismiss(dialog)
	document.body.append(dialog)
	dialog.showModal()
	return dialog
}
