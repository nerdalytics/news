import { fetchFeed } from '../lib.mjs'

const ENDPOINT = 'https://spectrum.ieee.org/feeds/topic/consumer-electronics.rss'

export default () => fetchFeed(ENDPOINT)
