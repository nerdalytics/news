import { fetchFeed } from '../lib.mjs'

const ENDPOINT = 'https://spectrum.ieee.org/feeds/feed.rss'

export default () => fetchFeed(ENDPOINT)
