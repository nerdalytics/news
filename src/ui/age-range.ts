import { AGE_STEPS, type AgeRange, ageStatus } from '../age-range.ts'
import { locale, m, message } from '../i18n/index.ts'
import type { FeedItem } from '../sources/types.ts'
import { DAY, HOUR, MINUTE, WEEK } from '../time.ts'
import { el } from './dom.ts'

const TIMELINE = AGE_STEPS.toReversed()
const LAST = TIMELINE.length - 1

function duration(n: number, unit: string): string {
	return new Intl.NumberFormat(locale, { style: 'unit', unit, unitDisplay: 'long' }).format(n)
}

const durations = TIMELINE.map((age) => {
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

function rangeFields(hasItems: boolean) {
	const group = el('div', 'age-range')
	const header = el('div', 'age-heading')
	const legend = el('h3', 'blocklist-label', m.age.title)
	legend.id = 'age-title'
	group.setAttribute('role', 'group')
	group.setAttribute('aria-labelledby', legend.id)
	const reset = el('button', 'age-reset', m.age.reset)
	reset.type = 'button'
	const oldest = handle('age-max', m.age.maximum)
	const youngest = handle('age-min', m.age.minimum)
	const labels = el('div', 'age-labels')
	labels.append(oldest.label, youngest.label)
	const track = el('div', 'age-track')
	track.style.setProperty('--steps', String(LAST - 1))
	track.append(oldest.input, youngest.input)
	const hint = el('p', 'blocklist-field-hint', m.age.hint)
	hint.id = 'age-hint'
	const count = el('p', 'blocklist-field-hint age-count')
	count.setAttribute('role', 'status')
	header.append(legend, reset)
	group.append(header, labels, track, hint)
	if (hasItems) group.append(count)

	return { group, oldest, youngest, track, reset, count }
}

export function ageRangeControl(initial: AgeRange | undefined, items: readonly FeedItem[]) {
	const { group, oldest, youngest, track, reset, count } = rangeFields(items.length > 0)
	let range = initial
	const update = (left: number, right: number) => {
		range =
			left === 0 && right === LAST
				? undefined
				: { min: TIMELINE[right] ?? 0, max: TIMELINE[left] ?? null }
		oldest.input.max = String(right - 1)
		youngest.input.min = String(left + 1)
		youngest.input.max = String(LAST)
		for (const [slider, index] of [
			[oldest, left],
			[youngest, right],
		] as const) {
			const text = durations[index] ?? m.age.unlimited
			slider.input.valueAsNumber = index
			slider.input.setAttribute('aria-valuetext', text)
			slider.value.textContent = text
		}
		track.style.setProperty('--oldest', String(left))
		track.style.setProperty('--youngest', String(right))
		reset.disabled = !range
		const now = Date.now()
		const hidden = items.filter((item) => !ageStatus(item.time, range, now).visible).length
		count.textContent = message(m.age.count, { hidden, total: items.length })
	}
	const slide = () => update(oldest.input.valueAsNumber, youngest.input.valueAsNumber)
	oldest.input.addEventListener('input', slide)
	youngest.input.addEventListener('input', slide)
	reset.addEventListener('click', () => update(0, LAST))
	update(TIMELINE.indexOf(initial?.max ?? null), TIMELINE.indexOf(initial?.min ?? 0))
	return { group, value: () => range }
}
