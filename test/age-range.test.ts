import { expect, it } from 'vitest'
import { AGE_STEPS, ageStatus, validAgeRange } from '../src/age-range.ts'
import { DAY, HOUR, WEEK } from '../src/time.ts'

it('accepts each adjacent slider window and rejects unsupported or empty filters', () => {
	const minutes = [0, 15, 30, 60, 120, 180, 240, 360, 480, 720, 1080]
	const days = [1, 2, 3, 5, 7, 14, 21, 28, 56, 84, 182, 364]
	const steps = [...minutes.map((n) => n * 60_000), ...days.map((n) => n * DAY), null]
	expect(AGE_STEPS).toEqual(steps)
	for (const [index, min] of steps.slice(0, -1).entries()) {
		expect(validAgeRange({ min, max: steps[index + 1] })).toBe(true)
	}
	for (const value of [
		null,
		1,
		{},
		{ min: null, max: WEEK },
		{ min: 0, max: null },
		{ min: HOUR, max: HOUR },
		{ min: WEEK, max: DAY },
		{ min: 1, max: DAY },
		{ min: 0, max: 1 },
		{ min: '0', max: DAY },
	])
		expect(validAgeRange(value)).toBe(false)
})

it('schedules changes at the minimum age and one millisecond after the inclusive maximum', () => {
	const time = Date.UTC(2026, 11, 1)
	const range = { min: HOUR, max: DAY }
	const start = time + HOUR
	const end = time + DAY
	expect(ageStatus(time, range, start - 1)).toEqual({ visible: false, next: start })
	expect(ageStatus(time, range, start)).toEqual({ visible: true, next: end + 1 })
	expect(ageStatus(time, range, end)).toEqual({ visible: true, next: end + 1 })
	expect(ageStatus(time, range, end + 1)).toEqual({ visible: false, next: Infinity })
	expect(ageStatus(time, { min: HOUR, max: null }, end + 1)).toEqual({
		visible: true,
		next: Infinity,
	})
})

it('keeps undated and unfiltered items without scheduling a refresh', () => {
	const range = { min: HOUR, max: DAY }
	for (const time of [undefined, Number.NaN, Infinity]) {
		expect(ageStatus(time, range, DAY)).toEqual({ visible: true, next: Infinity })
	}
	expect(ageStatus(0, undefined, WEEK)).toEqual({ visible: true, next: Infinity })
})
