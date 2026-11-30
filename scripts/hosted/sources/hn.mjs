import { getJson, LIMIT } from '../lib.mjs'

const SPARE_HITS = 10
const MS_PER_S = 1000
const FIELDS = 'title,url,points,num_comments,created_at_i'
const ENDPOINT = `https://hn.algolia.com/api/v1/search?tags=front_page&hitsPerPage=${LIMIT + SPARE_HITS}&attributesToRetrieve=${FIELDS}`

export default async function fetchItems() {
	const { hits } = await getJson(ENDPOINT)
	return hits.map((hit) => {
		const discussion = `https://news.ycombinator.com/item?id=${hit.objectID}`
		const url = /^https?:\/\//.test(hit.url ?? '') ? hit.url : discussion
		const item = {
			id: hit.objectID,
			title: hit.title,
			url,
			comments: { count: hit.num_comments ?? 0, label: 'comment', url: discussion },
			score: { label: 'point', value: hit.points ?? 0 },
		}
		if (hit.created_at_i) item.time = hit.created_at_i * MS_PER_S
		return item
	})
}