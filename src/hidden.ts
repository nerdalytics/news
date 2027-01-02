import { HIDDEN_KEY } from './storage/keys.ts'
import { createUrlList } from './url-list.ts'

const MAX_ENTRIES = 500

const list = createUrlList(HIDDEN_KEY, MAX_ENTRIES)

export const isHidden = (url: string): boolean => list.has(url)
export const hide = (url: string): void => list.add(url)
export const unhide = (url: string): void => list.delete(url)
export const showAllHidden = (): void => list.clear()
export const hiddenCount = (): number => list.size()
