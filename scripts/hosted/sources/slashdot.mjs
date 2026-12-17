import { fetchFeed } from '../lib.mjs'

const ENDPOINT = 'https://rss.slashdot.org/Slashdot/slashdotMain'

export default () => fetchFeed(ENDPOINT)
