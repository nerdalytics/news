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
let cacheRestores = 0
const lobsters = { source: 'lobsters', method: 'rules', label: 'Lobsters with hint' }
const firstControl = { source: 'control', method: 'rules', label: 'TheNews A with hint' }
const baseline = { source: 'control', method: 'none', label: 'TheNews without hint' }
const sequence = [
	lobsters,
	firstControl,
	{ ...firstControl, label: 'TheNews B with hint' },
	baseline,
]
const previousSequence = [firstControl, lobsters, baseline]
function planFor(trial) {
	if (trial.fetchScope) return fetchPlan(trial.fetchScope)
	return trial.seriesLength === undefined ? previousSequence : sequence
}
function seriesLabel(trial) {
	if (trial.fetchScope) return `${trial.position} of ${trial.seriesLength} · ${trial.fetchLabel}`
	const plan = planFor(trial)
	return `${trial.position} of ${plan.length} · ${plan[trial.position - 1].label}`
}
const support = {
	rules: HTMLScriptElement.supports?.('speculationrules') ?? false,
	link: document.createElement('link').relList.supports('prefetch'),
}
if (!support.link) method.querySelector('[value="link"]').remove()
let catalog = []
let article
let preparing
const sample = byId('sample')
const fetchStart = byId('fetchStart')
const preparation = byId('preparation')
const requestTimeout = 20000
const parallelRequests = 4
let returnTimer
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
		trial.series ? seriesLabel(trial) : trial.source,
		trial.series ? trial.control?.delivery : trial.method,
		trial.tab === '_blank' ? 'new tab' : 'same tab',
		trial.withdrawn ? 'hint withdrawn' : '',
		trial.reopened ? 'reopened' : '',
	]
		.filter(Boolean)
		.join(' · ')
}
function captureTiming(trial, persist = true) {
	if (trial.opened || trial.timing) return
	const entry = performance
		.getEntriesByName(new URL(trial.url).href.split('#')[0], 'resource')
		.at(-1)
	if (
		entry &&
		entry.startTime + performance.timeOrigin >= (trial.request?.started ?? trial.started) - 1
	) {
		trial.timing = {
			observedAt: Date.now(),
			pageId,
			initiator: entry.initiatorType,
			duration: entry.duration,
			transfer: entry.transferSize,
		}
		if (persist) save()
	}
}
function seriesStep(trial, left) {
	if (trial.opened) {
		if (trial.control) return 'Control loaded. Saving the result…'
		return state.queue.length === 0
			? 'What happened? Tap a result to finish.'
			: 'What happened? Tap a result to open the next test. Stay offline.'
	}
	if (trial.fetchScope && trial.position === 1)
		return 'Ready. Turn on airplane mode and turn Wi-Fi off once. Stay offline until the run ends. Use Back from an article or error and tap what you saw.'
	if (left > 0) return `Stay online for ${left} s while the browser considers the hints.`
	if (trial.position === 1)
		return 'Turn on airplane mode and turn Wi-Fi off. Stay offline through the last test. Use Back if an article or error page opens.'
	return 'Stay in airplane mode with Wi-Fi off. Use Back after the article or an error.'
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
	if (!trial.fetchScope) {
		captureTiming(trial)
		for (const pending of state.queue ?? []) captureTiming(pending)
	}
	const left = trial.fetchScope ? 0 : Math.ceil((trial.started + waitMs - Date.now()) / 1000)
	const opened = Boolean(trial.opened)
	visit.hidden = left > 0 || opened
	byId('record').hidden = !opened || Boolean(trial.series)
	byId('quick').hidden = !opened || !trial.series || Boolean(trial.control)
	byId('withdraw').hidden = Boolean(trial.series) || opened || !hint || left > 0
	byId('step').textContent = trial.series
		? seriesStep(trial, left)
		: opened
			? 'Record what you saw. A browser error counts as failed.'
			: left > 0
				? `Wait ${left} s. This timer does not confirm a download.`
				: 'For offline testing, turn on airplane mode and turn Wi-Fi off now. Then open the test page.'
	const evidence = trial.timing
		? 'Resource timing entry observed.'
		: 'No resource timing entry observed.'
	byId('signal').textContent = [
		trial.reopened ? 'Lab reopened. No new request sent.' : '',
		trial.fetchScope ? requestSummary(trial) : '',
		trial.withdrawn ? 'Hint removed.' : '',
		trial.linkEvent ? `Link event: ${trial.linkEvent}.` : '',
		trial.control ? `Control loaded. Delivery: ${trial.control.delivery}.` : evidence,
	]
		.filter(Boolean)
		.join(' ')
	if (trial.series && trial.opened && trial.control && !returnTimer) {
		returnTimer = setTimeout(() => {
			returnTimer = null
			if (state.trial === trial) advance('Readable', 'control')
		}, 600)
	}
}
function draw() {
	clearInterval(timer)
	clearTimeout(returnTimer)
	returnTimer = null
	const trial = state.trial
	byId('ordinary').hidden = Boolean(trial)
	if (!trial && catalog.length) previewFetch()
	byId('flight').hidden = Boolean(trial) || !support.rules || !article
	byId('prior').hidden = !state.history.some(
		(row) => row.url === article || row.scan?.some((r) => r.url === article)
	)
	byId('setup').hidden = Boolean(trial)
	byId('batch').hidden = Boolean(trial) || !support.rules
	byId('active').hidden = !trial
	if (trial) {
		byId('heading').textContent = trial.series ? seriesLabel(trial) : describe(trial)
		visit.textContent = trial.series
			? trial.position === 1
				? 'I’m offline · Run tests'
				: 'Continue offline'
			: 'Open test page'
		byId('cancel').textContent = trial.series ? 'Stop remaining tests' : 'Discard test'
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
	byId('clear').disabled = Boolean(trial?.series)
	if (exportUrl) URL.revokeObjectURL(exportUrl)
	byId('json').value = JSON.stringify(state.history, null, 2)
	exportUrl = URL.createObjectURL(new Blob([byId('json').value], { type: 'application/json' }))
	byId('export').href = exportUrl
	preview()
}
function controlUrl(id) {
	return new URL(`../prefetch-control.html?trial=${id}`, location.href).href
}
function makeTrial(sourceId, url, hintMethod, tab = '_self') {
	const id = crypto.randomUUID()
	return {
		id,
		url: url ?? controlUrl(id),
		source: sourceId,
		method: hintMethod,
		tab,
		started: Date.now(),
		onlineAtStart: navigator.onLine,
		agent: navigator.userAgent,
		support,
		pageId,
	}
}
function start() {
	notice('')
	const trial = makeTrial(source.value || 'control', selected(), method.value, byId('tab').value)
	state.trial = trial
	save()
	submit(trial)
	draw()
}
function prepare() {
	if (state.trial || scan || !article || !support.rules) return
	if (!navigator.onLine) {
		byId('ready').textContent = 'Reconnect to prepare the tests.'
		byId('ready').hidden = false
		return
	}
	byId('ready').hidden = true
	notice('')
	const series = crypto.randomUUID()
	const trials = sequence.map((step, i) => ({
		...makeTrial(step.source, step.source === 'lobsters' ? article : null, step.method),
		series,
		seriesLength: sequence.length,
		position: i + 1,
	}))
	state.trial = trials[0]
	state.queue = trials.slice(1)
	save()
	submit(
		trials[0],
		trials.filter((t) => t.method === 'rules').map((t) => t.url)
	)
	draw()
	byId('active').scrollIntoView({ block: 'center' })
}
function advance(result, evidence) {
	const trial = state.trial
	if (!trial?.series || !trial.opened) return
	state.history.unshift({
		...trial,
		connection: trial.onlineAtOpen ? 'Uncertain' : 'Offline · airplane mode, Wi-Fi off',
		outcome: result,
		evidence,
	})
	const next = state.queue.shift()
	if (!next) {
		finish()
		notice(
			`All ${trial.seriesLength ?? planFor(trial).length} results saved. You can reconnect and export JSON.`
		)
		byId('notice').scrollIntoView({ block: 'center' })
		return
	}
	state.trial = next
	if (next.pageId !== pageId) next.reopened = true
	save()
	draw()
	if (!navigator.onLine && !document.hidden && !visit.hidden) visit.click()
}
function finish() {
	hint?.remove()
	hint = null
	connection.value = ''
	outcome.value = ''
	state.trial = null
	state.queue = undefined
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
	article = catalog.find((s) => s.id === 'lobsters')?.items[0]
	for (const feed of catalog) sample.add(new Option(feed.name, `feed:${feed.id}`))
	byId('scan').disabled = !support.rules
	for (const s of catalog) source.add(new Option(s.name, s.id))
	try {
		const saved = JSON.parse(localStorage.getItem(key) ?? 'null')
		if (saved?.history && Array.isArray(saved.history)) {
			state = saved
			const t = state.trial
			if (t) {
				const valid = (row) =>
					row.source === 'control'
						? row.url === controlUrl(row.id)
						: catalog.some(
								(s) =>
									s.id === row.source &&
									s.items.some((url) => url.replace(httpScheme, 'https:') === row.url)
							)
				const plan = planFor(t)
				const ok = t.series
					? Array.isArray(state.queue) &&
						(t.seriesLength ?? plan.length) === plan.length &&
						state.queue.length === plan.length - t.position &&
						[t, ...state.queue].every((row, i) => {
							const expected = plan[row.position - 1]
							return (
								expected &&
								row.series === t.series &&
								row.seriesLength === t.seriesLength &&
								row.fetchScope === t.fetchScope &&
								row.position === t.position + i &&
								row.tab === '_self' &&
								row.source === expected.source &&
								row.method === expected.method &&
								row.url ===
									(expected.url ?? (row.source === 'lobsters' ? article : controlUrl(row.id))) &&
								valid(row)
							)
						})
					: valid(t)
				if (!ok) {
					state.trial = null
					state.queue = undefined
				} else if (!t.opened && t.pageId !== pageId) t.reopened = true
			}
		}
	} catch {
		notice('Could not restore past results.')
	}
	showItems()
	draw()
	if ('serviceWorker' in navigator) {
		const registration = await navigator.serviceWorker.register('./worker.js')
		if (registration.installing) {
			const worker = registration.installing
			await new Promise((resolve, reject) => {
				worker.addEventListener('statechange', () => {
					if (worker.state === 'installed' || worker.state === 'activated') resolve()
					if (worker.state === 'redundant') reject(new Error('Offline cache unavailable'))
				})
			})
		}
		await navigator.serviceWorker.ready
		fetchStart.disabled = false
		preparation.textContent = 'Keep this tab visible during preparation.'
		byId('prepare').disabled = false
		byId('ready').hidden = true
		byId('shell').textContent =
			'Test controls cached for offline return. Article URLs and the control are excluded.'
	} else offlineUnavailable()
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
	byId('ordinary').hidden = true
	byId('flight').hidden = true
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
function fetchPlan(scope) {
	const entries = new Map()
	function add(feed, value) {
		const url = value.replace(httpScheme, 'https:')
		const keyUrl = new URL(url)
		keyUrl.hash = ''
		if (!entries.has(keyUrl.href))
			entries.set(keyUrl.href, {
				source: feed.id,
				method: 'fetch',
				url,
				label: `${feed.name} · GET`,
			})
	}
	if (scope === 'single' || scope === 'recent' || scope === 'all') {
		const ids = scope === 'single' ? ['lobsters'] : ['lobsters', 'golem', 'heiseonline', 'hn']
		for (const id of ids) {
			const feed = catalog.find((s) => s.id === id)
			add(feed, feed.items[0])
		}
	}
	for (const feed of catalog) {
		if (scope !== 'all' && scope !== `feed:${feed.id}`) continue
		for (const url of feed.items) add(feed, url)
	}
	if (!entries.size) return []
	const plan = [...entries.values()]
	plan.splice(
		1,
		0,
		{ source: 'control', method: 'fetch', label: 'TheNews A · GET' },
		{ source: 'control', method: 'fetch', label: 'TheNews B · GET' },
		{ source: 'control', method: 'none', label: 'TheNews · no request' }
	)
	return plan
}
function previewFetch() {
	const plan = fetchPlan(sample.value)
	if (!plan.length) return
	const urls = new Set(plan.filter((step) => step.url).map((step) => step.url))
	byId('order').textContent =
		`Open ${plan[0].label.split(' · ')[0]} first, then two requested TheNews pages and one untouched page.${urls.size > 1 ? ' The remaining articles follow.' : ''} ${plan.length} tests in this tab.`
	byId('repeatFetch').hidden = !state.history.some(
		(row) => urls.has(row.url) || row.scan?.some((r) => urls.has(r.url))
	)
	byId('large').hidden = urls.size <= 4
}
function requestSummary(trial) {
	const req = trial.request
	if (!req) return 'No preparation request.'
	if (req.error) return `GET failed (${req.error}).`
	if (req.type === 'opaque') return 'Opaque GET response. Status and contents unknown.'
	return `GET returned HTTP ${req.status}.`
}
async function ordinaryGet(trial, signal) {
	const timeout = AbortSignal.timeout(requestTimeout)
	const options = {
		mode: 'no-cors',
		credentials: 'omit',
		cache: 'default',
		referrerPolicy: 'no-referrer',
	}
	const request = { started: Date.now(), ...options }
	trial.request = request
	try {
		const response = await fetch(trial.url, {
			...options,
			signal: AbortSignal.any([signal, timeout]),
		})
		request.type = response.type
		if (response.type !== 'opaque') {
			request.status = response.status
			request.cacheControl = response.headers.get('cache-control')
			await response.arrayBuffer()
		}
	} catch (error) {
		request.error = timeout.aborted ? 'Timeout' : error.name
	}
	request.settled = Date.now()
}
function togglePreparation(active) {
	for (const id of ['flight', 'setup', 'batch', 'fetchStart']) byId(id).hidden = active
	sample.disabled = active
	byId('abortFetch').hidden = !active
	if (!active) draw()
}
async function prepareFetch() {
	if (preparing || scan || state.trial || fetchStart.disabled) return
	if (!navigator.onLine) {
		preparation.textContent = 'Reconnect before starting preparation.'
		return
	}
	notice('')
	const scope = sample.value
	const series = crypto.randomUUID()
	const plan = fetchPlan(scope)
	if (!plan.length) return
	const trials = plan.map((step, i) => ({
		...makeTrial(step.source, step.url, step.method),
		series,
		seriesLength: plan.length,
		position: i + 1,
		fetchScope: scope,
		fetchLabel: step.label,
	}))
	const requests = trials.filter((t) => t.method === 'fetch')
	const controller = new AbortController()
	preparing = controller
	togglePreparation(true)
	performance.setResourceTimingBufferSize(2000)
	const lanes = Array.from({ length: parallelRequests }, () => Promise.resolve())
	let done = 0
	function progress() {
		preparation.textContent = `Stay online · ${done} of ${requests.length} requests settled. Keep this tab visible.`
	}
	async function runRequest(trial) {
		if (controller.signal.aborted) return
		await ordinaryGet(trial, controller.signal)
		done++
		progress()
	}
	progress()
	try {
		for (const [i, trial] of requests.entries()) {
			const lane = i % lanes.length
			lanes[lane] = lanes[lane].then(() => runRequest(trial))
		}
		await Promise.all(lanes)
		const deadline = Date.now() + waitMs
		await new Promise((resolve) => {
			function checkTimings() {
				for (const trial of requests) captureTiming(trial, false)
				if (
					controller.signal.aborted ||
					requests.every((t) => t.timing || t.request.error) ||
					Date.now() >= deadline
				) {
					resolve()
					return
				}
				preparation.textContent =
					'Stay online while the browser finishes reporting request timings.'
				setTimeout(checkTimings, 250)
			}
			checkTimings()
		})
		if (controller.signal.aborted) {
			preparation.textContent = 'Preparation stopped. Reconnect and prepare again when ready.'
			return
		}
		const preparedAt = Date.now()
		for (const trial of trials) trial.preparedAt = preparedAt
		state.trial = trials[0]
		state.queue = trials.slice(1)
		save()
		preparation.textContent = 'Keep this tab visible during preparation.'
	} finally {
		preparing = undefined
		togglePreparation(false)
	}
	if (state.trial) byId('active').scrollIntoView({ block: 'center' })
}
sample.onchange = previewFetch
fetchStart.onclick = prepareFetch
byId('abortFetch').onclick = () => preparing?.abort()
window.addEventListener('offline', () => preparing?.abort())
byId('prepare').onclick = prepare
for (const button of byId('quick').querySelectorAll('button[data-result]')) {
	button.onclick = () => advance(button.dataset.result, 'user')
}
byId('json').onclick = () => byId('json').select()
byId('scan').onclick = runScan
byId('stop').onclick = () => stopScan('Stopped early.')
document.addEventListener('visibilitychange', () => {
	if (document.hidden) {
		preparing?.abort()
		stopScan('Stopped when hidden.')
	}
})
source.onchange = showItems
item.onchange = method.onchange = preview
byId('start').onclick = start
byId('cancel').onclick = () => {
	if (state.trial?.fetchScope) {
		const pending = [state.trial, ...state.queue]
		for (const trial of pending) {
			state.history.unshift({
				...trial,
				outcome: trial.opened ? 'Unrecorded' : 'Not opened',
				evidence: 'stopped',
			})
		}
		notice('Stopped. The export includes preparation details for the remaining pages.')
	}
	finish()
}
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
	if (t.series) {
		t.openingPageId = pageId
		t.cacheRestoresAtOpen = cacheRestores
	}
	if (t.series && t.source === 'control') {
		try {
			sessionStorage.setItem('thenews:lab:return', t.id)
		} catch {
			notice('Use Back to return after each test.')
		}
	}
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
window.addEventListener('pageshow', (event) => {
	if (event.persisted) cacheRestores++
	network()
	inspect()
})
window.addEventListener('focus', inspect)
network()
function offlineUnavailable() {
	preparation.textContent = 'Offline return unavailable. Use an individual test below.'
	byId('ready').textContent = preparation.textContent
}
load().catch(() => {
	offlineUnavailable()
	notice(
		catalog.length
			? 'Offline return unavailable. Keep the lab open.'
			: 'Could not load sample. Reconnect and reload.'
	)
})
