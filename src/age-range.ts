import { DAY, HOUR, MINUTE, WEEK } from './time'

export interface AgeRange {
	min: number
	max: number | null
}

export const AGE_STEPS: readonly (number | null)[] = [
	0,
	15 * MINUTE,
	30 * MINUTE,
	HOUR,
	2 * HOUR,
	3 * HOUR,
	4 * HOUR,
	6 * HOUR,
	8 * HOUR,
	12 * HOUR,
	18 * HOUR,
	DAY,
	2 * DAY,
	3 * DAY,
	5 * DAY,
	WEEK,
	2 * WEEK,
	3 * WEEK,
	4 * WEEK,
	8 * WEEK,
	12 * WEEK,
	26 * WEEK,
	52 * WEEK,
	null,
]

export function validAgeRange(value: unknown): value is AgeRange {
	if (!value || typeof value !== 'object') return false
	const { min, max } = value as Partial<AgeRange>
	return (
		typeof min === 'number' &&
		AGE_STEPS.includes(min) &&
		(max === null ? min > 0 : typeof max === 'number' && AGE_STEPS.includes(max) && max > min)
	)
}

export function ageStatus(time: number | undefined, range: AgeRange | undefined, now: number) {
	if (!range || time === undefined || !Number.isFinite(time))
		return { visible: true, next: Infinity }
	if (now < time + range.min) return { visible: false, next: time + range.min }
	if (range.max === null) return { visible: true, next: Infinity }
	const expires = time + range.max + 1
	return now < expires ? { visible: true, next: expires } : { visible: false, next: Infinity }
}
