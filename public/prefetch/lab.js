const nonce = crypto.randomUUID()
const policy = document.createElement('meta')
policy.httpEquiv = 'Content-Security-Policy'
policy.content = `default-src 'none'; script-src 'self' 'nonce-${nonce}'; style-src 'self'; connect-src 'self' https:; worker-src 'self'`
document.head.append(policy)
const byId = (id) => document.getElementById(id)
const source = byId('source')
const item = byId('item')
const method = byId('method')
const visit = byId('visit')
const connection = byId('connection')
const outcome = byId('outcome')
const key = 'thenews:lab:trials:v1'
const httpScheme = /^http:/
const waitMs = 10000
const pageId = crypto.randomUUID()
const support = {
	rules: HTMLScriptElement.supports?.('speculationrules') ?? false,
	link: document.createElement('link').relList.supports('prefetch'),
}
let catalog = []
let state = { history: [], trial: null }
let hint = null
let timer
let exportUrl
function notice(text) {
	byId('notice').textContent = text
}
function save() {
	try {
		localStorage.setItem(key, JSON.stringify(state))
	} catch {
		notice('Storage unavailable. Keep this tab open and export before leaving.')
	}
}
function selected() {
	const entry = catalog.find((row) => row.id === source.value)
	return entry?.items[item.selectedIndex]?.replace(httpScheme, 'https:') ?? null
}
function preview() {
	const url = selected()
	byId('destination').textContent = url ?? 'A fresh test URL outside the lab cache.'
	byId('repeat').hidden = !url || !state.history.some((row) => row.url === url)
	const supported = method.value === 'none' || support[method.value]
	byId('support').textContent =
		method.value === 'none'
			? 'The lab will send no hint.'
			: supported
				? 'API detected. The browser decides whether to fetch.'
				: 'This browser does not report support for this method.'
	byId('start').disabled = !supported
}
function showItems() {
	const entry = catalog.find((row) => row.id === source.value)
	byId('items').hidden = !entry
	item.replaceChildren()
	for (const [index, url] of (entry?.items ?? []).entries())
		item.add(new Option(`${index + 1}. ${new URL(url).hostname}`, String(index)))
	preview()
}
function submit(trial, urls = [trial.url]) {
	if (trial.method === 'none') return
	if (trial.method === 'rules') {
		hint = document.createElement('script')
		hint.type = 'speculationrules'
		hint.nonce = nonce
		hint.textContent = JSON.stringify({
			prefetch: [{ source: 'list', urls, eagerness: 'immediate' }],
		})
	} else {
		hint = document.createElement('link')
		hint.rel = 'prefetch'
		hint.href = trial.url
		hint.addEventListener('load', () => {
			trial.linkEvent = 'load'
			save()
		})
		hint.addEventListener('error', () => {
			trial.linkEvent = 'error'
			save()
		})
	}
	document.head.append(hint)
}
function describe(trial) {
	return [
		trial.source,
		trial.method,
		trial.tab === '_blank' ? 'new tab' : 'same tab',
		trial.withdrawn ? 'hint withdrawn' : '',
		trial.reopened ? 'reopened' : '',
	]
		.filter(Boolean)
		.join(' · ')
}
function inspect() {
	const trial = state.trial
	if (!trial) return
	if (trial.source === 'control') {
		let control
		try {
			control = JSON.parse(localStorage.getItem('thenews:lab:control') ?? 'null')
		} catch {
			control = null
		}
		if (control?.trial === trial.id) trial.control = control
	}
	const left = Math.ceil((trial.started + waitMs - Date.now()) / 1000)
	const opened = Boolean(trial.opened)
	visit.hidden = left > 0 || opened
	byId('record').hidden = !opened
	byId('withdraw').hidden = opened || !hint || left > 0
	byId('step').textContent = opened
		? 'Record what you saw. A browser error counts as failed.'
		: left > 0
			? `Wait ${left} s. This timer does not confirm a download.`
			: 'For offline testing, turn on airplane mode and turn Wi-Fi off now. Then open the test page.'
	const evidence = trial.timing
		? 'Resource timing entry observed.'
		: 'No resource timing entry observed.'
	byId('signal').textContent = [
		trial.reopened ? 'Launcher reopened. No new hint sent.' : '',
		trial.withdrawn ? 'Hint removed.' : '',
		trial.linkEvent ? `Link event: ${trial.linkEvent}.` : '',
		trial.control ? `Control loaded. Delivery: ${trial.control.delivery}.` : evidence,
	]
		.filter(Boolean)
		.join(' ')
	if (!opened) {
		const entry = performance
			.getEntriesByName(new URL(trial.url).href.split('#')[0], 'resource')
			.at(-1)
		if (entry && !trial.timing && entry.startTime + performance.timeOrigin >= trial.started - 1) {
			trial.timing = {
				initiator: entry.initiatorType,
				duration: entry.duration,
				transfer: entry.transferSize,
			}
			save()
		}
	}
}
function draw() {
	clearInterval(timer)
	const trial = state.trial
	byId('setup').hidden = Boolean(trial)
	byId('batch').hidden = Boolean(trial) || !support.rules
	byId('active').hidden = !trial
	if (trial) {
		byId('heading').textContent = describe(trial)
		byId('target').textContent = trial.url
		visit.href = trial.url
		visit.target = trial.tab
		inspect()
		if (!trial.opened) timer = setInterval(inspect, 500)
	}
	const history = byId('history')
	history.replaceChildren()
	for (const result of state.history) {
		const row = document.createElement('p')
		row.textContent = result.scan
			? scanSummary(result)
			: [describe(result), new URL(result.url).hostname, result.connection, result.outcome].join(
					' · '
				)
		history.append(row)
	}
	byId('count').textContent = String(state.history.length)
	byId('tools').hidden = !state.history.length
	if (exportUrl) URL.revokeObjectURL(exportUrl)
	byId('json').value = JSON.stringify(state.history, null, 2)
	exportUrl = URL.createObjectURL(new Blob([byId('json').value], { type: 'application/json' }))
	byId('export').href = exportUrl
	preview()
}
function start() {
	notice('')
	const id = crypto.randomUUID()
	const url = selected() ?? new URL(`../prefetch-control.html?trial=${id}`, location.href).href
	const trial = {
		id,
		url,
		source: source.value || 'control',
		method: method.value,
		tab: byId('tab').value,
		started: Date.now(),
		onlineAtStart: navigator.onLine,
		agent: navigator.userAgent,
		support,
		pageId,
	}
	state.trial = trial
	save()
	submit(trial)
	draw()
}
function finish() {
	hint?.remove()
	hint = null
	connection.value = ''
	outcome.value = ''
	state.trial = null
	save()
	draw()
}
function record() {
	if (!connection.value || !outcome.value) {
		notice('Select both the connection and the page result.')
		return
	}
	inspect()
	state.history.unshift({ ...state.trial, connection: connection.value, outcome: outcome.value })
	notice('Result saved on this device.')
	finish()
}
function network() {
	byId('network').textContent = navigator.onLine ? 'Online signal' : 'Offline signal'
}
async function load() {
	const response = await fetch('./sample.json')
	if (!response.ok) throw new Error('Sample unavailable')
	catalog = await response.json()
	byId('scan').disabled = !support.rules
	for (const s of catalog) source.add(new Option(s.name, s.id))
	try {
		const saved = JSON.parse(localStorage.getItem(key) ?? 'null')
		if (saved?.history && Array.isArray(saved.history)) {
			state = saved
			const t = state.trial
			if (t) {
				const ok =
					t.source === 'control'
						? t.url === new URL(`../prefetch-control.html?trial=${t.id}`, location.href).href
						: catalog.some(
								(s) =>
									s.id === t.source &&
									s.items.some((url) => url.replace(httpScheme, 'https:') === t.url)
							)
				if (!ok) state.trial = null
				else if (!t.opened && t.pageId !== pageId) t.reopened = true
			}
		}
	} catch {
		notice('Could not restore past results.')
	}
	showItems()
	draw()
	if ('serviceWorker' in navigator) {
		await navigator.serviceWorker.register('./worker.js')
		await navigator.serviceWorker.ready
		byId('shell').textContent =
			'Test controls cached for offline return. Article URLs and the control are excluded.'
	}
}
const batchSize = 4
const observationMs = 3000
let scanTimer
let scan
function scanSummary(result) {
	const hits = result.scan.filter((row) => row.timing).length
	const control = result.controlTiming ? 'observed' : 'unknown'
	return `${result.source} · ${hits} of ${result.scan.length} external URLs with timing entries · control ${control}. ${result.outcome}`
}
function observe() {
	if (!scan) return
	const entries = performance
		.getEntriesByType('resource')
		.filter((entry) => entry.startTime >= scan.since)
	for (const entry of entries) {
		const timing = {
			duration: entry.duration,
			transfer: entry.transferSize,
			initiator: entry.initiatorType,
		}
		if (entry.name === scan.controlUrl) scan.controlTiming = timing
		const match = scan.scan.find((row) => row.url === entry.name)
		if (match) match.timing = timing
	}
}
function stopScan(reason) {
	if (!scan) return
	clearTimeout(scanTimer)
	observe()
	hint?.remove()
	hint = null
	scan.outcome = reason
	scan.ended = Date.now()
	state.history.unshift(scan)
	save()
	byId('progress').textContent = scanSummary(scan)
	scan = null
	byId('setup').hidden = false
	byId('scanOptions').hidden = false
	byId('stop').hidden = true
	draw()
}
function runScan() {
	const scope = byId('scope').value
	const urls = new Set()
	for (const feed of catalog) {
		if (scope !== 'all' && scope !== feed.id) continue
		for (const value of feed.items) {
			const url = new URL(value.replace(httpScheme, 'https:'))
			url.hash = ''
			urls.add(url.href)
		}
	}
	performance.setResourceTimingBufferSize(2000)
	scan = {
		source: scope,
		started: Date.now(),
		since: performance.now(),
		agent: navigator.userAgent,
		scan: [],
		method: 'rules',
		controlUrl: new URL(`../prefetch-control.html?trial=${crypto.randomUUID()}`, location.href)
			.href,
	}
	byId('setup').hidden = true
	byId('scanOptions').hidden = true
	byId('stop').hidden = false
	const queue = [...urls]
	function next() {
		if (!scan) return
		observe()
		hint?.remove()
		if (!queue.length) return stopScan('Finished.')
		if (document.hidden || !navigator.onLine) return stopScan('Stopped early.')
		const batch = queue.splice(0, batchSize)
		if (!scan.scan.length) batch.unshift(scan.controlUrl)
		for (const url of batch) if (url !== scan.controlUrl) scan.scan.push({ url, at: Date.now() })
		submit(scan, batch)
		byId('progress').textContent =
			`Testing ${scan.scan.length} of ${urls.size} external destinations…`
		scanTimer = setTimeout(next, observationMs)
	}
	next()
}
byId('json').onclick = () => byId('json').select()
byId('scan').onclick = runScan
byId('stop').onclick = () => stopScan('Stopped early.')
document.addEventListener('visibilitychange', () => {
	if (document.hidden) stopScan('Stopped when hidden.')
})
source.onchange = showItems
item.onchange = method.onchange = preview
byId('start').onclick = start
byId('cancel').onclick = finish
byId('save').onclick = record
byId('withdraw').onclick = () => {
	hint?.remove()
	hint = null
	state.trial.withdrawn = Date.now()
	save()
	inspect()
}
visit.onclick = () => {
	inspect()
	const t = state.trial
	t.opened = Date.now()
	t.onlineAtOpen = navigator.onLine
	save()
	clearInterval(timer)
	setTimeout(inspect, 0)
}
byId('clear').onclick = () => {
	byId('clear').parentElement.open = false
	state.history = []
	save()
	draw()
}
window.addEventListener('online', network)
window.addEventListener('offline', network)
window.addEventListener('pageshow', () => {
	network()
	inspect()
})
window.addEventListener('focus', inspect)
network()
load().catch(() =>
	notice(
		catalog.length
			? 'Offline return unavailable. Keep the lab open.'
			: 'Could not load sample. Reconnect and reload.'
	)
)
