import { getJson, LIMIT } from '../lib.mjs'

const INSTANCE = 'https://discuit.org'
const SPARE_POSTS = 10
const ENDPOINT = `${INSTANCE}/api/posts?limit=${LIMIT + SPARE_POSTS}`

export default async function fetchItems() {
	const { posts } = await getJson(ENDPOINT)
	const items = []
	for (const post of posts) {
		if (post.type !== 'link' || post.deleted || post.isPinned || post.isPinnedSite) continue
		const url = post.link?.url
		if (!url) continue
		const item = {
			id: post.publicId,
			title: post.title,
			url,
			comments: {
				count: post.noComments,
				label: 'comment',
				url: `${INSTANCE}/post/${post.publicId}`,
			},
			score: { label: 'point', value: post.upvotes - post.downvotes },
			tag: post.communityName,
		}
		if (post.createdAt) item.time = Date.parse(post.createdAt)
		items.push(item)
	}
	return items
}
