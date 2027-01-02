import { fetchFeed } from '../lib.mjs'

const ENDPOINT = 'https://www.ingenieur.de/feed/'

export default () => fetchFeed(ENDPOINT)
