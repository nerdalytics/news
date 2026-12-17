import { type } from 'arktype'
import { isRecord } from '../validation.ts'

const UNPAIRED_SURROGATE = /\p{Surrogate}/u

function wellFormed(value: string): boolean {
	return !UNPAIRED_SURROGATE.test(value)
}

function asString(value: unknown): string | undefined {
	return typeof value === 'string' ? value : undefined
}

function asNumber(value: unknown): number | undefined {
	return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

export const text = type('string>0').narrow(wellFormed)
export const optionalText = type('unknown').pipe(asString)
export const optionalCount = type('unknown').pipe(asNumber)
export const integer = type('number.safe & number.integer')

export function feedValue<T extends type.Any>(input: unknown, schema: T): T['infer'] | undefined {
	const value = schema(input)
	return value instanceof type.errors ? undefined : value
}

export function feedRows<T extends type.Any>(
	input: unknown,
	schema: T,
	...path: string[]
): T['infer'][] {
	let rows = input
	for (const key of path) {
		if (!isRecord(rows) || !Object.hasOwn(rows, key)) throw new Error('Missing feed data')
		rows = rows[key]
	}
	if (!Array.isArray(rows)) throw new Error('Invalid feed data')
	const result: T['infer'][] = []
	for (const row of rows) {
		const parsed = feedValue(row, schema)
		if (parsed !== undefined) result.push(parsed)
	}
	return result
}
