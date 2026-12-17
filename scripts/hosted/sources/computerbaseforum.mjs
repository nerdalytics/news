import { fetchFeed } from '../lib.mjs'

const ENDPOINT = 'https://www.computerbase.de/forum/forums/-/index.rss'

export default () => fetchFeed(ENDPOINT)
