import { fetchFeed } from '../lib.mjs'

const ENDPOINT = 'https://spectrum.ieee.org/feeds/topic/artificial-intelligence.rss'

export default () => fetchFeed(ENDPOINT)
