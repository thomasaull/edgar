#!/usr/bin/env bash
# Release the version that the changesets ask for: set the version, commit, push, and create the
# GitHub release with the zip. It asks once, before it changes anything.
#
# It does not run the headless tests. Test the version first (just headless, just install).
#
# If a step fails after the release commit, run it again: it continues with the same version.
set -euo pipefail

cd "$(dirname "$0")/.."

ZIP=build/edgar@thomasaull.de.shell-extension.zip
PLAN=.dev/release.json

fail() {
    echo "$1" >&2
    exit 1
}

# The changelog entry of one version, without its heading.
notes() {
    awk -v heading="## $1" '$0 == heading { on = 1; next } /^## / { on = 0 } on' CHANGELOG.md
}

[[ "$(git branch --show-current)" == main ]] || fail "Switch to main first."
[[ -z "$(git status --porcelain)" ]] || fail "Commit or stash your changes first."
git fetch --quiet origin main
git merge-base --is-ancestor origin/main HEAD || fail "origin/main has commits that you do not have. Pull first."
gh auth status > /dev/null || fail "Log in with gh auth login first."

# Without changesets, the version is already set: either released, or left over from a failed run.
if compgen -G '.changeset/*.md' > /dev/null; then
    mkdir -p .dev
    pnpm changeset status --output="$PLAN" > /dev/null
    version=$(jq -r '.releases[0].newVersion' "$PLAN")
    changes=$(jq -r '.changesets[] | "- \(.releases[0].type): \(.summary)"' "$PLAN")
    pending=true
else
    version=$(jq -r .version package.json)
    changes="The release commit already exists. Continuing with it."
    pending=false
fi
tag="v$version"
released=$(git ls-remote --tags origin "refs/tags/$tag")
[[ -z "$released" ]] || fail "$tag is already released. Add a changeset for the next release."

echo "Edgar $version"
echo "$changes"
echo
read -r -p "Push main and publish $tag on GitHub? [y/N] " answer
[[ "$answer" == [yY] ]] || fail "Nothing released."

just verify
if $pending; then
    pnpm changeset version
    git add .changeset CHANGELOG.md package.json
    git commit --quiet -m "🔖 Release $version"
fi
just pack

# Push first. The tag must point to a commit that GitHub has.
git push origin main
gh release create "$tag" "$ZIP" --title "Edgar $version" --notes "$(notes "$version")" --target "$(git rev-parse HEAD)"
git fetch --quiet --tags origin

echo
echo "Released Edgar $version. For extensions.gnome.org, upload $ZIP at https://extensions.gnome.org/upload/"
