import { fetchFeed } from '../lib.mjs'

const ENDPOINT = 'https://spectrum.ieee.org/feeds/topic/telecommunications.rss'

export default () => fetchFeed(ENDPOINT)
