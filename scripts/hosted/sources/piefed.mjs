import { getJson, LIMIT } from '../lib.mjs'

const INSTANCE = 'https://piefed.social'
const SPARE_POSTS = 10
const ENDPOINT = `${INSTANCE}/api/alpha/post/list?sort=Hot&limit=${LIMIT + SPARE_POSTS}`

export default async function fetchItems() {
	const { posts } = await getJson(ENDPOINT)
	const seen = new Set()
	const items = []
	for (const { post, counts } of posts) {
		if (post.nsfw || post.removed || post.deleted || post.sticky || post.instance_sticky) continue
		const discussion = `${INSTANCE}/post/${post.id}`
		const url = post.url || discussion
		if (seen.has(url)) continue
		seen.add(url)
		const item = {
			id: String(post.id),
			title: post.title,
			url,
			comments: { count: counts.comments, label: 'comment', url: discussion },
			score: { label: 'point', value: counts.score },
		}
		if (post.published) item.time = Date.parse(post.published)
		items.push(item)
	}
	return items
}