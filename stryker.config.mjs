import baseline from './test-baseline.json' with { type: 'json' }

export default {
	testRunner: 'vitest',
	tsconfigFile: '',
	vitest: {
		configFile: 'vitest.mutation.ts',
		pool: 'vmThreads',
		related: false,
	},
	coverageAnalysis: 'perTest',
	mutate: [
		'src/age-range.ts',
		'src/net.ts',
		'src/reading/source-history.ts',
		'src/storage/keys.ts',
		'scripts/hosted/lib.mjs',
		'scripts/hosted/sources/betalist.mjs',
		'scripts/hosted/sources/producthunt.mjs',
		'src/ui/gestures.ts',
		'src/ui/reading-visit.ts',
		'src/ui/swipe.ts',
	],
	reporters: ['clear-text', 'progress', 'json', 'html'],
	concurrency: 4,
	timeoutMS: 10000,
	ignorePatterns: ['dist', 'coverage'],
	thresholds: { high: baseline.mutation, low: 90, break: baseline.mutation },
	clearTextReporter: {
		reportTests: false,
		reportMutants: false,
		reportScoreTable: true,
	},
}
