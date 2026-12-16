import {
	check,
	fallback,
	type GenericSchema,
	type InferOutput,
	nonEmpty,
	number,
	optional,
	pipe,
	safeInteger,
	safeParse,
	string,
} from 'valibot'
import { isRecord } from '../validation'

const UNPAIRED_SURROGATE = /\p{Surrogate}/u

export const text = pipe(
	string(),
	nonEmpty(),
	check((value) => !UNPAIRED_SURROGATE.test(value))
)
export const optionalText = fallback(optional(string()), undefined)
export const optionalCount = fallback(optional(number()), undefined)
export const integer = pipe(number(), safeInteger())

export function feedRows<T extends GenericSchema>(
	input: unknown,
	schema: T,
	...path: string[]
): InferOutput<T>[] {
	let rows = input
	for (const key of path) {
		if (!isRecord(rows) || !Object.hasOwn(rows, key)) throw new Error('Missing feed data')
		rows = rows[key]
	}
	if (!Array.isArray(rows)) throw new Error('Invalid feed data')
	const result: InferOutput<T>[] = []
	for (const row of rows) {
		const parsed = safeParse(schema, row, { abortEarly: true })
		if (parsed.success) result.push(parsed.output)
	}
	return result
}
