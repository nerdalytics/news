// biome-ignore lint/correctness/noUnresolvedImports: fast-fuzzy declares Searcher in an ambient module and exports it from fuzzy.mjs.
import { Searcher } from 'fast-fuzzy'
import { SOURCES } from './sources/index'
import type { SourceMeta } from './sources/types'
import { searchText } from './validation'

const LETTERS_PER_EDIT = 4
const MAX_EDITS = 2
const MIN_SHORTCUT_PREFIX = 3

function tokenize(text: string): string[] {
	const normalized = text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
	return normalized.match(/[\p{L}\p{N}]+/gu) ?? []
}

function sourceTokens(source: SourceMeta) {
	const name = tokenize(source.name).join('')
	const parts = source.name.replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2')
	const host = new URL(source.home).hostname
	const words = tokenize(
		`${source.name} ${parts} ${name} ${source.id} ${source.mark} ${host} ${source.tagline}`
	)
	const shortcuts = [name, ...tokenize(source.name), ...tokenize(parts)].map((word) =>
		word.replace(/[aeiou]/g, '')
	)
	return { words: [...new Set(words)], shortcuts }
}

const tokens = new Map(SOURCES.map((source) => [source.id, sourceTokens(source)]))
const vocabulary = [...new Set([...tokens.values()].flatMap(({ words }) => words))]
const longest = Math.max(...vocabulary.map((word) => word.length))
const index = new Searcher(
	vocabulary.filter((word) => word.length >= LETTERS_PER_EDIT),
	{
		useDamerau: true,
		useSellers: false,
	}
)

function matchTerm(term: string) {
	const edits = Math.min(MAX_EDITS, Math.floor(term.length / LETTERS_PER_EDIT))
	const similar = new Set(
		edits && term.length <= longest + edits
			? index.search(term, { threshold: 1 - edits / term.length })
			: []
	)
	return ({ words, shortcuts }: ReturnType<typeof sourceTokens>) =>
		words.some((word) => word.startsWith(term) || similar.has(word)) ||
		shortcuts.some((alias) =>
			term.length < MIN_SHORTCUT_PREFIX ? alias === term : alias.startsWith(term)
		)
}

export function sourceSearch(value: string) {
	const query = searchText(value)
	const active = query !== ''
	const terms = [...new Set(tokenize(query))].map(matchTerm)
	return {
		active,
		matches(source: SourceMeta) {
			if (!active) return true
			const entry = tokens.get(source.id)
			return terms.length > 0 && entry !== undefined && terms.every((matches) => matches(entry))
		},
	}
}
