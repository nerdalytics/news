import { type } from 'arktype'
import { revision } from '../article-dates.ts'
import { decodeEntities, safeUrl } from '../format.ts'
import { getJson } from '../net.ts'
import { SECOND } from '../time.ts'
import { feedRows, feedValue, integer, optionalCount, text } from './schema.ts'
import { type FeedItem, LIMIT, type SourceAdapter } from './types.ts'

const tags = type('string[]')
const ENDPOINT = `https://api.stackexchange.com/2.3/questions?site=stackoverflow&sort=week&order=desc&pagesize=${LIMIT}`

const questionSchema = type({
	'+': 'delete',
	'last_edit_date?': optionalCount,
	question_id: integer,
	title: text,
	link: text,
	score: integer,
	answer_count: integer,
	'creation_date?': optionalCount,
	'tags?': type('unknown').pipe((value) => feedValue(value, tags)),
})
type Question = typeof questionSchema.infer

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
	if (question.creation_date) {
		item.time = question.creation_date * SECOND
		Object.assign(
			item,
			revision(item.time, (question.last_edit_date ?? question.creation_date) * SECOND)
		)
	}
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
