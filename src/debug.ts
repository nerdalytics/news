import { m, message } from './i18n/index.ts'
import { SECOND } from './time.ts'
import { SLOP_PX } from './ui/gestures.ts'

const panel = document.createElement('pre')
panel.className = 'debug'
document.body.append(panel)

const lines: string[] = [`TheNews debug ${__BUILD_ID__}`, navigator.userAgent]

function render(): void {
	panel.textContent = lines.slice(-3).join('\n')
}

function log(line: string): void {
	const seconds = (performance.now() / SECOND).toFixed(2)
	lines.push(`${seconds}s  ${line}`)
	render()
}

function copied(): void {
	panel.textContent = message(m.common.copied, { n: lines.length })
	setTimeout(render, SECOND)
}

function copy(): void {
	const text = lines.join('\n')
	if (navigator.clipboard?.writeText) {
		navigator.clipboard.writeText(text).then(copied, copied)
		return
	}
	const area = document.createElement('textarea')
	area.value = text
	document.body.append(area)
	area.select()
	document.execCommand('copy')
	area.remove()
	copied()
}

const pos = { x: 0, y: 0 }
let drag: { x: number; y: number; dx: number; dy: number; moved: boolean } | null = null

panel.addEventListener('pointerdown', (event) => {
	drag = { x: event.clientX, y: event.clientY, dx: 0, dy: 0, moved: false }
	panel.setPointerCapture(event.pointerId)
})

panel.addEventListener('pointermove', (event) => {
	if (!drag) return
	drag.dx = event.clientX - drag.x
	drag.dy = event.clientY - drag.y
	if (Math.hypot(drag.dx, drag.dy) > SLOP_PX) drag.moved = true
	if (drag.moved) panel.style.translate = `${pos.x + drag.dx}px ${pos.y + drag.dy}px`
})

panel.addEventListener('pointerup', () => {
	if (!drag) return
	if (drag.moved) {
		pos.x += drag.dx
		pos.y += drag.dy
	} else copy()
	drag = null
})

panel.addEventListener('pointercancel', () => {
	drag = null
})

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
render()
