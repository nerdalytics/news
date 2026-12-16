import { array, fallback, type InferOutput, object, optional, string } from 'valibot'
import { decodeEntities, safeUrl } from '../format'
import { getJson } from '../net'
import { SECOND } from '../time'
import { feedRows, integer, optionalCount, text } from './schema'
import { type FeedItem, LIMIT, type SourceAdapter } from './types'

const ENDPOINT = `https://api.stackexchange.com/2.3/questions?site=stackoverflow&sort=week&order=desc&pagesize=${LIMIT}`

const questionSchema = object({
	question_id: integer,
	title: text,
	link: text,
	score: integer,
	answer_count: integer,
	creation_date: optionalCount,
	tags: fallback(optional(array(string())), undefined),
})
type Question = InferOutput<typeof questionSchema>

function toItem(question: Question): FeedItem | undefined {
	const url = safeUrl(question.link)
	if (!url) return undefined
	const item: FeedItem = {
		id: String(question.question_id),
		title: decodeEntities(question.title),
		url,
		comments: { count: question.answer_count, label: 'answer', url: `${url}#answers` },
		score: { label: 'vote', value: question.score },
	}
	if (question.creation_date) item.time = question.creation_date * SECOND
	const tag = question.tags?.[0]
	if (tag) item.tag = tag
	return item
}

export function parse(input: unknown): FeedItem[] {
	const questions = feedRows(input, questionSchema, 'items')
	return questions.flatMap((question) => toItem(question) ?? []).slice(0, LIMIT)
}

const adapter: SourceAdapter = {
	async fetch(ctx) {
		return parse(await getJson(ENDPOINT, ctx))
	},
}

export default adapter
