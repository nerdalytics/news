import { fetchFeed } from '../lib.mjs'

const ENDPOINT = 'https://spectrum.ieee.org/feeds/topic/computing.rss'

export default () => fetchFeed(ENDPOINT)
