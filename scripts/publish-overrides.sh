set -euo pipefail

repo="repos/$GITHUB_REPOSITORY"
title="Update npm security overrides"
tree=$(git write-tree)
digest=$(git diff --cached -- package.json package-lock.json | sha256sum | cut -d' ' -f1)
branch="security/npm-overrides-$digest"

if [[ "${VERIFY_APP:-}" == true ]]; then
  title="Test npm override publishing (do not merge)"
  branch="security/test-overrides-$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT"
fi

test "$(gh api "$repo/git/ref/heads/main" --jq .object.sha)" = "$GITHUB_SHA"
previous=$(gh pr list --state all --head "$branch" --json url --jq '.[].url')
if [[ -n "$previous" ]]; then
  echo "Already proposed in $previous"
  exit 0
fi

head=$(git ls-remote --heads origin "refs/heads/$branch" | cut -f1)
if [[ "${VERIFY_APP:-}" == true && -n "$head" ]]; then
  echo "Refusing to reuse a test branch" >&2
  exit 1
fi
if [[ -z "$head" ]]; then
  gh api "$repo/git/refs" -f ref="refs/heads/$branch" -f sha="$GITHUB_SHA" --silent
  head="$GITHUB_SHA"
fi

cleanup_test() {
  local current
  current=$(gh api "$repo/git/ref/heads/$branch" --jq .object.sha) || return 1
  if [[ "$current" != "$head" ]]; then
    echo "Test branch changed. Leaving it for review." >&2
    return 1
  fi
  if [[ -n "${draft:-}" ]]; then
    gh pr close "$draft" || return 1
  fi
  gh api --method DELETE "$repo/git/refs/heads/$branch"
}
if [[ "${VERIFY_APP:-}" == true ]]; then
  trap 'cleanup_test || exit 1' EXIT
fi

if [[ "$head" = "$GITHUB_SHA" ]]; then
  jq -n --arg repo "$GITHUB_REPOSITORY" --arg branch "$branch" --arg base "$head" \
    --arg title "$title" --rawfile manifest package.json --rawfile lock package-lock.json '
    {
      query: "mutation($input: CreateCommitOnBranchInput!) { createCommitOnBranch(input: $input) { commit { oid } } }",
      variables: {input: {
        branch: {repositoryNameWithOwner: $repo, branchName: $branch},
        expectedHeadOid: $base,
        message: {headline: $title},
        fileChanges: {additions: [
          {path: "package.json", contents: ($manifest | @base64)},
          {path: "package-lock.json", contents: ($lock | @base64)}
        ]}
      }}
    }' > "$RUNNER_TEMP/commit.json"
  head=$(gh api graphql --input "$RUNNER_TEMP/commit.json" --jq '.data.createCommitOnBranch.commit.oid')
fi

gh api "$repo/git/commits/$head" | jq -e --arg tree "$tree" --arg base "$GITHUB_SHA" '
  .verification.verified and .tree.sha == $tree and [.parents[].sha] == [$base]'

if [[ "${VERIFY_APP:-}" != true ]]; then
  gh pr create --head "$branch" --base main --title "$title" \
    --body "Review the scoped npm overrides and lockfile. The [audit run]($GITHUB_SERVER_URL/$GITHUB_REPOSITORY/actions/runs/$GITHUB_RUN_ID) checked the installed tree for downgrades and remaining advisories. Review compatibility after Verify and CodeQL finish."
  exit 0
fi

draft=$(gh pr create --draft --head "$branch" --base main --title "$title" \
  --body "Temporary test of GitHub App signing and CI. The workflow will close this draft automatically.")
echo "Checking $draft at $head"
echo "Test PR: $draft" >> "$GITHUB_STEP_SUMMARY"
gh pr view "$draft" --json isDraft,headRefOid | jq -e --arg head "$head" '.isDraft and .headRefOid == $head'

for attempt in {1..80}; do
  runs=$(GH_TOKEN="$RUNS_TOKEN" gh api "$repo/actions/runs?event=pull_request&head_sha=$head" \
    --jq '[.workflow_runs[] | select(.name == "Verify and deploy" or .name == "CodeQL") | {name, status, conclusion, html_url}]')
  echo "CI check $attempt: $runs"
  if jq -e 'map(.name) | unique | length == 2' <<< "$runs" >/dev/null &&
    jq -e 'all(.[]; .status == "completed")' <<< "$runs" >/dev/null; then
    jq -e 'all(.[]; .conclusion == "success")' <<< "$runs"
    exit 0
  fi
  sleep 15
done
echo "Timed out waiting for Verify and CodeQL" >&2
exit 1
