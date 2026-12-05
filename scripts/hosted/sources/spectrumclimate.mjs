import { fetchFeed } from '../lib.mjs'

const ENDPOINT = 'https://spectrum.ieee.org/feeds/topic/climate-tech.rss'

export default () => fetchFeed(ENDPOINT)
