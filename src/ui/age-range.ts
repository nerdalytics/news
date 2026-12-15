import { AGE_STEPS, type AgeRange, ageStatus } from '../age-range'
import { locale, m, message } from '../i18n'
import type { FeedItem } from '../sources/types'
import { DAY, HOUR, MINUTE, WEEK } from '../time'
import { el } from './dom'

const LAST = AGE_STEPS.length - 1

function duration(n: number, unit: string): string {
	return new Intl.NumberFormat(locale, { style: 'unit', unit, unitDisplay: 'long' }).format(n)
}

const durations = AGE_STEPS.map((age) => {
	if (age === null) return m.age.unlimited
	if (age === 0) return m.age.now
	if (age >= WEEK) return duration(age / WEEK, 'week')
	if (age >= DAY) return duration(age / DAY, 'day')
	if (age >= HOUR) return duration(age / HOUR, 'hour')
	return duration(age / MINUTE, 'minute')
})

function handle(id: string, name: string) {
	const input = el('input')
	input.type = 'range'
	input.id = id
	input.setAttribute('aria-describedby', 'age-hint')
	const label = el('label', undefined, name)
	label.htmlFor = id
	const value = el('strong')
	value.setAttribute('aria-hidden', 'true')
	label.append(value)
	return { input, label, value }
}

export function ageRangeControl(initial: AgeRange | undefined, items: readonly FeedItem[]) {
	const group = el('div', 'age-range')
	const header = el('div', 'age-heading')
	const legend = el('h3', 'blocklist-label', m.age.title)
	legend.id = 'age-title'
	group.setAttribute('role', 'group')
	group.setAttribute('aria-labelledby', legend.id)
	const reset = el('button', 'age-reset', m.age.reset)
	reset.type = 'button'
	const youngest = handle('age-min', m.age.minimum)
	const oldest = handle('age-max', m.age.maximum)
	const labels = el('div', 'age-labels')
	labels.append(youngest.label, oldest.label)
	const track = el('div', 'age-track')
	track.style.setProperty('--steps', String(LAST - 1))
	track.append(youngest.input, oldest.input)
	const hint = el('p', 'blocklist-field-hint', m.age.hint)
	hint.id = 'age-hint'
	const count = el('p', 'blocklist-field-hint age-count')
	count.setAttribute('role', 'status')
	header.append(legend, reset)
	group.append(header, labels, track, hint)
	if (items.length) group.append(count)

	let range = initial
	const update = (min: number, max: number) => {
		range =
			min === 0 && max === LAST
				? undefined
				: { min: AGE_STEPS[min] ?? 0, max: AGE_STEPS[max] ?? null }
		youngest.input.max = String(max - 1)
		oldest.input.min = String(min + 1)
		oldest.input.max = String(LAST)
		for (const [slider, index] of [
			[youngest, min],
			[oldest, max],
		] as const) {
			const text = durations[index] ?? m.age.unlimited
			slider.input.valueAsNumber = index
			slider.input.setAttribute('aria-valuetext', text)
			slider.value.textContent = text
		}
		track.style.setProperty('--youngest', String(min))
		track.style.setProperty('--oldest', String(max))
		reset.disabled = !range
		const now = Date.now()
		const hidden = items.filter((item) => !ageStatus(item.time, range, now).visible).length
		count.textContent = message(m.age.count, { hidden, total: items.length })
	}
	const slide = () => update(youngest.input.valueAsNumber, oldest.input.valueAsNumber)
	youngest.input.addEventListener('input', slide)
	oldest.input.addEventListener('input', slide)
	reset.addEventListener('click', () => update(0, LAST))
	update(AGE_STEPS.indexOf(initial?.min ?? 0), AGE_STEPS.indexOf(initial?.max ?? null))
	return { group, value: () => range }
}
