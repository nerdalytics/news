import { fetchFeed } from '../lib.mjs'

const ENDPOINT = 'https://spectrum.ieee.org/feeds/topic/tech-history.rss'

export default () => fetchFeed(ENDPOINT)
