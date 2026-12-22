import { fetchFeed } from '../lib.mjs'

const ENDPOINT = 'https://anriku.com/en/patterns/feed.xml'

export default () => fetchFeed(ENDPOINT, { chronological: true })
