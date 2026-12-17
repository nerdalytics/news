import { fetchFeed } from '../lib.mjs'

const ENDPOINT = 'https://spectrum.ieee.org/feeds/topic/diy.rss'

export default () => fetchFeed(ENDPOINT)
