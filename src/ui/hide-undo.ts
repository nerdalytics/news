import { safeUrl } from '../format.ts'
import { hide, isHidden, unhide } from '../hidden.ts'
import { m, message } from '../i18n/index.ts'
import { HEAT, recordHeat } from '../temperature.ts'
import { el } from './dom.ts'

const UNDO_MS = 8000

export class HideUndo {
	private readonly pending = new Map<string, string | undefined>()
	private readonly notice = el('div', 'hide-notice')
	private readonly status = el('span', 'hide-status')
	private readonly undo = el('button', 'hide-undo', m.order.undo)
	private timer: number | undefined

	constructor(private readonly restore: () => void) {
		this.status.setAttribute('role', 'status')
		this.undo.type = 'button'
		this.undo.addEventListener('focus', () => window.clearTimeout(this.timer))
		this.undo.addEventListener('blur', this.resume)
		this.undo.addEventListener('click', () => {
			for (const url of this.pending.keys()) unhide(url)
			this.dismiss()
			this.restore()
		})
		this.notice.append(this.status, this.undo)
	}

	add(value: string, sourceId: string | undefined): void {
		const url = safeUrl(value)
		if (!url || isHidden(url)) return
		hide(url)
		this.pending.set(url, sourceId)
		if (!this.notice.isConnected) {
			document.body.append(this.notice)
			window.addEventListener('pagehide', this.commit)
		}
		const n = this.pending.size
		this.status.textContent = n === 1 ? m.actions.hiddenOne : message(m.actions.hiddenMany, { n })
		if (document.activeElement !== this.undo) this.resume()
	}

	sync(): void {
		if (this.pending.size && ![...this.pending.keys()].some(isHidden)) this.dismiss()
	}

	private readonly resume = (): void => {
		window.clearTimeout(this.timer)
		this.timer = window.setTimeout(this.commit, UNDO_MS)
	}

	private readonly commit = (): void => {
		for (const [url, sourceId] of this.pending) {
			if (sourceId && isHidden(url)) recordHeat(sourceId, HEAT.hide)
		}
		this.dismiss()
	}

	private dismiss() {
		this.pending.clear()
		this.notice.remove()
		window.clearTimeout(this.timer)
		window.removeEventListener('pagehide', this.commit)
	}
}
