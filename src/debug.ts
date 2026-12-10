import { SECOND } from './time'

const panel = document.createElement('pre')
panel.className = 'debug'
panel.textContent = `TheNews debug\n${navigator.userAgent}\n`
document.body.append(panel)

function log(line: string): void {
	const seconds = (performance.now() / SECOND).toFixed(2)
	panel.textContent += `${seconds}s  ${line}\n`
	panel.scrollTop = panel.scrollHeight
}

addEventListener('error', (event) => {
	log(`ERROR ${event.message} (${event.filename.split('/').pop()}:${event.lineno})`)
})

addEventListener('unhandledrejection', (event) => {
	log(`REJECTION ${String(event.reason)}`)
})

addEventListener('thenews:fetch', (event) => {
	const { id, ms, error } = (event as CustomEvent<FetchReport>).detail
	log(`${id} ${error ? `failed after ${ms} ms: ${error}` : `loaded in ${ms} ms`}`)
})

for (const type of ['pointerdown', 'pointerup', 'click', 'change']) {
	addEventListener(
		type,
		(event) => {
			const row = (event.target as Element | null)?.closest?.<HTMLElement>('.src')
			if (!row) return
			const check = row.querySelector<HTMLInputElement>('.check')
			log(`${type} ${row.dataset.id} prevented=${event.defaultPrevented} checked=${check?.checked}`)
		},
		true
	)
}

export interface FetchReport {
	id: string
	ms: number
	error?: string
}

log('ready')
