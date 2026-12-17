import { DAY, HOUR, MINUTE, WEEK } from './time.ts'
import { isRecord } from './validation.ts'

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

function isAgeStep(value: unknown): value is number {
	return typeof value === 'number' && AGE_STEPS.includes(value)
}

export function validAgeRange(value: unknown): value is AgeRange {
	if (!isRecord(value)) return false
	const { min, max } = value
	return isAgeStep(min) && (max === null ? min > 0 : isAgeStep(max) && max > min)
}

export function ageStatus(time = Number.NaN, range: AgeRange | undefined, now: number) {
	if (!range || !Number.isFinite(time)) return { visible: true, next: Infinity }
	if (now < time + range.min) return { visible: false, next: time + range.min }
	if (range.max === null) return { visible: true, next: Infinity }
	const expires = time + range.max + 1
	return now < expires ? { visible: true, next: expires } : { visible: false, next: Infinity }
}
