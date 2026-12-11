#!/bin/sh
# Lists the architecture decisions that count, and checks the folder for consistency.
#
#   scripts/adr.sh            accepted ADRs, one per line
#   scripts/adr.sh --all      every ADR with its status
#   scripts/adr.sh --check    validate numbering, statuses and successors
set -eu

dir=adr
mode=${1:-accepted}

status_of() {
	sed -n 's/^Status:[[:space:]]*//p' "$1" | head -n 1
}

title_of() {
	sed -n 's/^#[[:space:]]*//p' "$1" | head -n 1 | sed 's/^[0-9][0-9]*\.[[:space:]]*//'
}

is_accepted() {
	case "$1" in
	Accepted | 'Accepted ('*')') return 0 ;;
	*) return 1 ;;
	esac
}

successor_of() {
	printf '%s\n' "$1" | sed -n 's/^\(Superseded\|Replaced\) by ADR \([0-9][0-9][0-9][0-9]\)$/\2/p'
}

files() {
	for file in "$dir"/[0-9][0-9][0-9][0-9]-*.md; do
		[ -e "$file" ] || continue
		printf '%s\n' "$file"
	done | sort
}

case "$mode" in
accepted)
	for file in $(files); do
		status=$(status_of "$file")
		if is_accepted "$status"; then
			printf '%s  %s\n' "$(basename "$file" .md | cut -c1-4)" "$(title_of "$file")"
		fi
	done
	;;
--all)
	for file in $(files); do
		printf '%s  %-28s  %s\n' "$(basename "$file" .md | cut -c1-4)" "$(status_of "$file")" "$(title_of "$file")"
	done
	;;
--check)
	failed=0
	expected=1
	for file in $(files); do
		base=$(basename "$file")
		number=${base%%-*}
		status=$(status_of "$file")
		if [ "$number" != "$(printf '%04d' "$expected")" ]; then
			echo "$base: expected number $(printf '%04d' "$expected"), found $number" >&2
			failed=1
		fi
		expected=$((expected + 1))
		if is_accepted "$status"; then
			continue
		fi
		successor=$(successor_of "$status")
		if [ -z "$successor" ]; then
			echo "$base: status must be 'Accepted', 'Superseded by ADR NNNN' or 'Replaced by ADR NNNN', found '$status'" >&2
			failed=1
			continue
		fi
		target=$(files | grep "/$successor-" || true)
		if [ -z "$target" ]; then
			echo "$base: names ADR $successor, which does not exist" >&2
			failed=1
			continue
		fi
		if ! is_accepted "$(status_of "$target")"; then
			echo "$base: names ADR $successor, which is not accepted" >&2
			failed=1
		fi
	done
	if [ "$failed" -eq 0 ]; then
		echo "adr: $((expected - 1)) decisions, numbering and statuses consistent"
	fi
	exit "$failed"
	;;
*)
	echo "usage: scripts/adr.sh [--all|--check]" >&2
	exit 2
	;;
esac
