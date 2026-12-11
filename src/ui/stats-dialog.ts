import { hiddenCount, showAllHidden } from '../hidden'
import { readCount } from '../read'
import { getSettings, updateSettings } from '../settings'
import { SOURCES } from '../sources/index'
import { GROUPS } from '../sources/types'
import {
	type Bucket,
	bucketFor,
	elapsedDays,
	PERIOD_LABELS,
	PERIODS,
	readStats,
	totalsFor,
} from '../stats'
import { cadenceFactor, temperature } from '../temperature'
import { el, enableOutsideDismiss } from './dom'

function counts(bucket: Bucket): string {
	return `${bucket.opens} opens · ${bucket.clicks} clicks · ${bucket.refreshes} refreshes · ${Math.round(bucket.scroll)} px scrolled`
}

function averages(bucket: Bucket): string {
	const days = elapsedDays(bucket)
	return `${(bucket.opens / days).toFixed(1)} opens/day · ${(bucket.clicks / days).toFixed(1)} clicks/day · ${(bucket.refreshes / days).toFixed(1)} refreshes/day`
}

function table(heads: readonly string[], rows: readonly (readonly string[])[]): HTMLElement {
	const node = el('table', 'stats-table')
	const thead = el('thead')
	const headRow = el('tr')
	for (const head of heads) headRow.append(el('th', undefined, head))
	thead.append(headRow)
	const tbody = el('tbody')
	for (const row of rows) {
		const tr = el('tr')
		for (const cell of row) tr.append(el('td', undefined, cell))
		tbody.append(tr)
	}
	node.append(thead, tbody)
	return node
}

export function openStatsDialog(): void {
	const dialog = el('dialog', 'sheet stats-sheet')
	dialog.setAttribute('aria-labelledby', 'stats-title')
	const head = el('header', 'sheet-head')
	const title = el('h2', undefined, 'Reading statistics')
	title.id = 'stats-title'
	const done = el('button', 'link-btn done', 'Done')
	done.type = 'button'
	done.addEventListener('click', () => dialog.close())
	head.append(title, done)

	const body = el('div', 'sheet-body')
	const store = readStats()

	const activity = el('section', 'pref')
	activity.append(el('h3', undefined, 'Activity'))
	for (const period of PERIODS) {
		const bucket = totalsFor(store, period)
		const row = el('p', 'stat-row')
		row.append(
			el('strong', undefined, PERIOD_LABELS[period]),
			el('span', undefined, counts(bucket)),
			el('span', 'stat-avg', averages(bucket))
		)
		activity.append(row)
	}
	body.append(activity)

	const libraries = el('section', 'pref')
	libraries.append(el('h3', undefined, 'Libraries'))
	const hiddenLine = el('p', 'stat-row')
	const renderHidden = (): void => {
		const count = hiddenCount()
		hiddenLine.replaceChildren(
			el('strong', undefined, 'Hidden entries'),
			el('span', undefined, `${count}`)
		)
		if (count === 0) return
		const unhide = el('button', 'link-btn', 'Show them again')
		unhide.type = 'button'
		unhide.addEventListener('click', () => {
			showAllHidden()
			updateSettings({})
			renderHidden()
		})
		hiddenLine.append(unhide)
	}
	renderHidden()
	const settings = getSettings()
	libraries.append(
		hiddenLine,
		el('p', 'stat-row', `Blocked domains: ${settings.blocked.length}`),
		el('p', 'stat-row', `Favorite domains: ${settings.favorites.length}`),
		el('p', 'stat-row', `Distinct links opened: ${readCount()}`)
	)
	body.append(libraries)

	const groups = el('section', 'pref')
	groups.append(el('h3', undefined, 'Groups'))
	const groupRows = GROUPS.map((group) => {
		const members = SOURCES.filter((source) => source.group === group.id)
		const bucket = { at: 0, opens: 0, clicks: 0, refreshes: 0, scroll: 0 }
		let heat = 0
		for (const source of members) {
			const all = bucketFor(store, source.id, 'all')
			bucket.opens += all.opens
			bucket.clicks += all.clicks
			bucket.refreshes += all.refreshes
			bucket.scroll += all.scroll
			heat += temperature(source.id, 'week')
		}
		return [group.label, counts(bucket), heat.toFixed(1)]
	})
	groups.append(table(['Group', 'All time', 'Heat this week'], groupRows))
	body.append(groups)

	const sources = el('section', 'pref')
	sources.append(el('h3', undefined, 'Sources'))
	sources.append(
		el(
			'p',
			'stat-avg',
			'Heat is engagement that decays over time. Hosted sources are scaled by how often they publish, so a slow feed is not punished for publishing less.'
		)
	)
	const sourceRows = [...SOURCES]
		.sort((a, b) => temperature(b.id, 'week') - temperature(a.id, 'week'))
		.map((source) => {
			const bucket = bucketFor(store, source.id, 'all')
			return [
				source.name,
				counts(bucket),
				temperature(source.id, 'week').toFixed(1),
				`x${cadenceFactor(source.id).toFixed(1)}`,
			]
		})
	sources.append(table(['Source', 'All time', 'Heat week', 'Cadence'], sourceRows))
	body.append(sources)

	dialog.append(head, body)
	enableOutsideDismiss(dialog)
	document.body.append(dialog)
	dialog.showModal()
}
