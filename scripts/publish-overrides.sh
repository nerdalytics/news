set -euo pipefail

repo="repos/$GITHUB_REPOSITORY"
title="Update npm security overrides"
tree=$(git write-tree)
digest=$(git diff --cached -- package.json package-lock.json | sha256sum | cut -d' ' -f1)
branch="security/npm-overrides-$digest"

test "$(gh api "$repo/git/ref/heads/main" --jq .object.sha)" = "$GITHUB_SHA"
previous=$(gh pr list --state all --head "$branch" --json url --jq '.[].url')
if [[ -n "$previous" ]]; then
  echo "Already proposed in $previous"
  exit 0
fi

head=$(git ls-remote --heads origin "refs/heads/$branch" | cut -f1)
if [[ -z "$head" ]]; then
  gh api "$repo/git/refs" -f ref="refs/heads/$branch" -f sha="$GITHUB_SHA" --silent
  head="$GITHUB_SHA"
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
gh pr create --head "$branch" --base main --title "$title" \
  --body "Review the scoped npm overrides and lockfile. The [audit run]($GITHUB_SERVER_URL/$GITHUB_REPOSITORY/actions/runs/$GITHUB_RUN_ID) checked the installed tree for downgrades and remaining advisories. Review compatibility after Verify and CodeQL finish."
