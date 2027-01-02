import { afterEach, expect, it, vi } from 'vitest'
import { REPORT_DAYS, reading } from '../src/reading/source-history.ts'
import { enabledIds, getSettings, updateSettings } from '../src/settings.ts'
import { frequencySection } from '../src/ui/frequency.ts'
import { required, requiredElement } from './required.ts'
import { DAY, NOW } from './stats-fixture.ts'

const ids = ['hn', 'github', 'devto', 'lemmy', 'mastodon']
const height = 54
const center = (index: number) => height * (index + 0.5)

afterEach(() => {
	document.querySelector<HTMLDialogElement>('.frequency-sheet[open]')?.close()
	reading.reset()
})

function review() {
	reading.reset()
	updateSettings({ sources: ids.map((id) => ({ id, enabled: true })) })
	reading.sync(enabledIds())
	vi.setSystemTime(NOW + REPORT_DAYS * DAY)
	for (const id of ids) reading.publication(id, Date.now())
	const summary = frequencySection()
	document.body.append(summary)
	requiredElement<HTMLButtonElement>('.secondary-btn', summary).click()
	const sheet = requiredElement<HTMLDialogElement>('.frequency-sheet')
	const body = requiredElement<HTMLElement>('.sheet-body', sheet)
	const submit = requiredElement<HTMLButtonElement>('.primary-btn', sheet)
	const rows = Array.from(body.querySelectorAll<HTMLElement>('.frequency-row'))
	sheet.getBoundingClientRect = () => new DOMRect(0, 0, 320, 500)
	body.setPointerCapture = vi.fn()
	body.getBoundingClientRect = () => new DOMRect(0, 0, 320, height * rows.length)
	rows.forEach((row, index) => {
		row.getBoundingClientRect = () => new DOMRect(0, index * height - body.scrollTop, 320, height)
	})
	const checks = rows.map((row) => requiredElement<HTMLInputElement>('.frequency-lane input', row))
	const selected = () => checks.filter((check) => check.checked).map((check) => check.value)
	const input = (index: number) => required(checks[index])
	const press = (index: number) => pointer(input(index), 'pointerdown', center(index))
	const move = (index: number) => pointer(body, 'pointermove', center(index))
	const release = (index: number) => pointer(body, 'pointerup', center(index))
	return { summary, sheet, body, submit, rows, selected, input, press, move, release }
}

function pointer(target: Element, type: string, y: number, options: PointerEventInit = {}) {
	return target.dispatchEvent(
		new PointerEvent(type, {
			bubbles: true,
			cancelable: true,
			isPrimary: true,
			pointerId: 7,
			pointerType: 'touch',
			button: 0,
			clientX: 22,
			clientY: y,
			...options,
		})
	)
}

it('restores mixed rows when reversing and saves only the confirmed selection, with Undo', () => {
	const { summary, body, submit, selected, input, press, move, release } = review()
	const before = getSettings().sources
	expect(selected()).toEqual(ids)
	input(3).click()
	press(1)
	expect(body.setPointerCapture).toHaveBeenCalledExactlyOnceWith(7)
	expect(selected()).toEqual(['hn', 'devto', 'mastodon'])
	move(4)
	expect(selected()).toEqual(['hn'])
	move(1)
	expect(selected()).toEqual(['hn', 'devto', 'mastodon'])
	move(2)
	release(2)
	expect(selected()).toEqual(['hn', 'mastodon'])
	expect(getSettings().sources).toEqual(before)
	expect(submit.textContent?.replaceAll('\u00a0', ' ')).toBe('Disable selected · 2')
	submit.click()
	expect(enabledIds()).toEqual(['github', 'devto', 'lemmy'])
	requiredElement<HTMLButtonElement>('.frequency-feedback button', summary).click()
	expect(getSettings().sources).toEqual(before)
	expect(reading.report(enabledIds()).entries.every((entry) => entry.suggested)).toBe(true)
})

it('uses the anchor state for an upward drag and leaves native activation intact', () => {
	const { body, submit, selected, input, press, move, release } = review()
	press(0)
	move(4)
	release(4)
	expect(submit.disabled).toBe(true)
	expect(selected()).toEqual([])
	const lane = required(input(4).closest('.frequency-lane'))
	pointer(lane, 'pointerdown', center(4))
	move(1)
	release(1)
	pointer(body, 'lostpointercapture', center(1))
	expect(selected()).toEqual(['github', 'devto', 'lemmy', 'mastodon'])
	expect(submit.disabled).toBe(false)
	input(4).dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }))
	expect(input(4).checked).toBe(true)
	input(4).click()
	expect(input(4).checked).toBe(false)
	expect(enabledIds()).toEqual(ids)
})

it.each(['pointercancel', 'lostpointercapture', 'blur'])(
	'rolls back the draft on %s and leaves the review open',
	(ending) => {
		const { sheet, body, selected, input, press, move, release } = review()
		input(1).click()
		const before = selected()
		press(0)
		move(4)
		expect(selected()).toEqual([])
		if (ending === 'blur') window.dispatchEvent(new Event('blur'))
		else pointer(body, ending, center(4))
		release(4)
		expect(selected()).toEqual(before)
		expect(enabledIds()).toEqual(ids)
		expect(sheet.open).toBe(true)
	}
)

it('consumes Escape only while dragging and emits no change for a cancelled range', () => {
	const { sheet, body, selected, input, press, move } = review()
	const change = vi.fn()
	const bubbled = vi.fn()
	body.addEventListener('change', change)
	sheet.addEventListener('keydown', bubbled)
	const pressEscape = () =>
		input(0).dispatchEvent(
			new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'Escape' })
		)
	press(0)
	move(3)
	expect(pressEscape()).toBe(false)
	expect(bubbled).not.toHaveBeenCalled()
	expect(selected()).toEqual(ids)
	expect(change).not.toHaveBeenCalled()
	expect(sheet.open).toBe(true)
	expect(pressEscape()).toBe(true)
	expect(bubbled).toHaveBeenCalledOnce()
})

it('previews input immediately but changes only the final range once on release', () => {
	const { body, press, move, release } = review()
	const band = requiredElement('.selection-band', body)
	const events: string[] = []
	for (const type of ['input', 'change']) {
		body.addEventListener(type, (event) => {
			events.push(`${type}:${(event.target as HTMLInputElement).value}`)
		})
	}
	press(0)
	expect(events).toEqual(['input:hn'])
	expect(band.classList.contains('is-visible')).toBe(false)
	move(2)
	expect(band.classList.contains('is-visible')).toBe(true)
	move(1)
	expect(events).toEqual(['input:hn', 'input:github', 'input:devto', 'input:devto'])
	release(1)
	expect(events.slice(4)).toEqual(['change:hn', 'change:github'])
	expect(band.classList.contains('is-visible')).toBe(false)
})

it('allows name scrolling and ignores modified, secondary and unrelated pointers', () => {
	const { rows, body, input, selected, press, move, release } = review()
	const name = requiredElement('.frequency-row > span:not(.frequency-lane)', body)
	expect(pointer(name, 'pointerdown', center(0), { clientX: 90 })).toBe(true)
	move(3)
	pointer(name, 'pointercancel', center(3))
	for (const options of [
		{ isPrimary: false },
		{ button: 2 },
		{ ctrlKey: true },
		{ altKey: true },
		{ metaKey: true },
		{ shiftKey: true },
	]) {
		pointer(input(1), 'pointerdown', center(1), options)
	}
	expect(body.setPointerCapture).not.toHaveBeenCalled()
	expect(selected()).toEqual(ids)
	press(0)
	pointer(input(3), 'pointerdown', center(3), { pointerId: 9 })
	pointer(body, 'pointermove', center(4), { pointerId: 9 })
	pointer(body, 'pointerup', center(4), { pointerId: 9 })
	expect(selected()).toEqual(ids.slice(1))
	move(1)
	release(1)
	expect(selected()).toEqual(ids.slice(2))
	const label = required(rows[2])
	pointer(label, 'pointerdown', center(2), { clientX: 90 })
	pointer(label, 'pointerup', center(2), { clientX: 90 })
	label.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }))
	expect(selected()).toEqual(ids.slice(3))
})

it('announces the settled count after 250ms without reading each crossed row', () => {
	const { sheet, press, move, release } = review()
	const count = requiredElement('.frequency-count', sheet)
	expect(count.getAttribute('role')).toBe('status')
	vi.advanceTimersByTime(250)
	expect(count.textContent).toBe('Selected sources: 5')
	press(0)
	move(1)
	vi.advanceTimersByTime(150)
	move(2)
	release(2)
	vi.advanceTimersByTime(249)
	expect(count.textContent).toBe('Selected sources: 5')
	vi.advanceTimersByTime(1)
	expect(count.textContent).toBe('Selected sources: 2')
})

it('allows a label activation without a new pointer press after a drag', () => {
	const { rows, press, move, release, selected } = review()
	press(0)
	move(1)
	release(1)
	expect(selected()).toEqual(ids.slice(2))
	required(rows[2]).click()
	expect(selected()).toEqual(ids.slice(3))
})

it('waits for intentional movement near the edge and extends as the list scrolls', () => {
	const { body, selected, press } = review()
	press(0)
	pointer(body, 'pointermove', center(3))
	vi.advanceTimersByTime(50)
	expect(body.scrollTop).toBe(0)
	pointer(body, 'pointercancel', center(3))
	body.getBoundingClientRect = () => new DOMRect(0, 0, 320, 3 * height)
	press(2)
	pointer(body, 'pointermove', center(2) + 10)
	vi.advanceTimersByTime(100)
	expect(body.scrollTop).toBe(0)
	expect(selected()).toEqual(['hn', 'github', 'lemmy', 'mastodon'])
	pointer(body, 'pointermove', center(2) - 12)
	vi.advanceTimersByTime(50)
	expect(body.scrollTop).toBe(0)
	const edge = 3 * height - 1
	pointer(body, 'pointermove', edge)
	vi.advanceTimersByTime(100)
	expect(body.scrollTop).toBeGreaterThan(0)
	expect(selected()).not.toContain('lemmy')
	pointer(body, 'pointerup', edge)
	const top = body.scrollTop
	vi.advanceTimersByTime(100)
	expect(body.scrollTop).toBe(top)
	expect(enabledIds()).toEqual(ids)
})

it('extends under a stationary mouse on scroll and stops on dialog close', () => {
	const { sheet, input, body, selected } = review()
	body.getBoundingClientRect = () => new DOMRect(0, 0, 320, 3 * height)
	body.hasPointerCapture = vi.fn(() => true)
	body.releasePointerCapture = vi.fn()
	pointer(input(2), 'pointerdown', center(2), { pointerType: 'mouse' })
	pointer(body, 'pointermove', center(2) + 3, { pointerType: 'mouse' })
	vi.advanceTimersByTime(32)
	expect(body.scrollTop).toBeGreaterThan(0)
	body.scrollTop = 2 * height
	body.dispatchEvent(new Event('scroll'))
	expect(selected()).toEqual(['hn', 'github'])
	sheet.close()
	expect(body.releasePointerCapture).toHaveBeenCalledExactlyOnceWith(7)
	vi.advanceTimersByTime(300)
	expect(body.scrollTop).toBe(2 * height)
	expect(selected()).toEqual(ids)
	expect(enabledIds()).toEqual(ids)
})

it('clamps a drag outside the rows and lets the same pointer retreat', () => {
	const { press, body, selected, release } = review()
	body.dispatchEvent(new Event('scroll'))
	press(2)
	pointer(body, 'pointermove', height * ids.length + 10)
	expect(selected()).toEqual(['hn', 'github'])
	pointer(body, 'pointermove', -5)
	expect(selected()).toEqual(['lemmy', 'mastodon'])
	release(0)
	expect(selected()).toEqual(['lemmy', 'mastodon'])
})
