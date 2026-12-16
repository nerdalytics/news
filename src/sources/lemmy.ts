import { boolean, type InferOutput, object, optional } from 'valibot'
import { safeUrl } from '../format'
import { getJson } from '../net'
import { feedRows, integer, optionalText, text } from './schema'
import { type FeedItem, LIMIT, type SourceAdapter } from './types'

const DEFAULT_INSTANCE = 'https://lemmy.world'
const SPARE_POSTS = 10

const postViewSchema = object({
	post: object({
		id: integer,
		name: text,
		url: optionalText,
		published: optionalText,
		nsfw: optional(boolean()),
		removed: optional(boolean()),
		deleted: optional(boolean()),
		featured_community: optional(boolean()),
	}),
	counts: object({ comments: integer, score: integer }),
})
type PostView = InferOutput<typeof postViewSchema>

function isListed({ post }: PostView): boolean {
	return !(post.nsfw || post.removed || post.deleted || post.featured_community)
}

function toItem({ post, counts }: PostView, instance: string): FeedItem {
	const discussion = `${instance}/post/${post.id}`
	const item: FeedItem = {
		id: String(post.id),
		title: post.name,
		url: safeUrl(post.url) ?? discussion,
		comments: { count: counts.comments, label: 'comment', url: discussion },
		score: { label: 'point', value: counts.score },
	}
	if (post.published) item.time = Date.parse(post.published)
	return item
}

function uniqueByUrl(items: FeedItem[]): FeedItem[] {
	const seen = new Set<string>()
	return items.filter((item) => !seen.has(item.url) && seen.add(item.url))
}

export function parse(input: unknown, instance = DEFAULT_INSTANCE): FeedItem[] {
	const posts = feedRows(input, postViewSchema, 'posts')
	return uniqueByUrl(posts.filter(isListed).map((view) => toItem(view, instance))).slice(0, LIMIT)
}

export function community(instance: string, name: string): SourceAdapter {
	const endpoint = `${instance}/api/v3/post/list?community_name=${name}&sort=Hot&limit=${LIMIT + SPARE_POSTS}`
	return {
		async fetch(ctx) {
			return parse(await getJson(endpoint, ctx), instance)
		},
	}
}

export default community(DEFAULT_INSTANCE, 'technology')
