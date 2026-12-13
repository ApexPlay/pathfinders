#!/usr/bin/env bash
# Merge origin/main, test, push, and wait until the live site matches this checkout.
set -u
SITE=https://apexplay.github.io/pathfinders
REPO=ApexPlay/pathfinders

cd "$(git rev-parse --show-toplevel)" || exit 1
[ "$(git branch --show-current)" = main ] || { echo "Not on main."; exit 1; }
[ -z "$(git status --porcelain --untracked-files=no)" ] || { echo "Uncommitted changes."; exit 1; }

git fetch -q || exit 1
git merge -q --no-edit origin/main || { echo "Merge conflict with origin/main."; exit 1; }
log=$(mktemp)
npm test >"$log" 2>&1 || { tail -40 "$log"; echo "Tests failed: not pushed."; exit 1; }
tail -4 "$log"
git push -q origin main || { echo "Push failed."; exit 1; }

# every file the game loads, asked for compressed as a browser does: the site has
# served an empty compressed copy while the plain one was fine
differing() {
  local f
  for f in $(git ls-files index.html manifest.json 'css/*' 'js/*'); do
    curl -sf --compressed "$SITE/$f?v=$(date +%s%N)" | diff -q --strip-trailing-cr - "$f" >/dev/null 2>&1 || echo "$f"
  done
  curl -sf --compressed "$SITE/" | diff -q --strip-trailing-cr - index.html >/dev/null 2>&1 || echo "the front page"
}

# the outcome of GitHub's deploy of the commit we pushed: success, failure, or nothing yet
deploy() {
  curl -s "https://api.github.com/repos/$REPO/actions/runs?head_sha=$(git rev-parse HEAD)" |
    node -e 'let d="";process.stdin.on("data",c=>d+=c).on("end",()=>{try{const r=JSON.parse(d).workflow_runs.find(r=>r.name.startsWith("pages"));console.log(r?.conclusion||"")}catch{console.log("")}})'
}

retried=0
for i in $(seq 1 60); do
  left=$(differing)
  [ -z "$left" ] && { echo "LIVE at $SITE/ ($(git rev-parse --short HEAD))"; exit 0; }
  # asked every third round only: GitHub limits how often a stranger may ask
  if [ $((i % 3)) = 0 ] && [ "$(deploy)" = failure ]; then
    [ $retried = 1 ] && { echo "GitHub failed to deploy twice. Check https://github.com/$REPO/actions"; exit 1; }
    retried=1
    echo "GitHub failed to deploy; trying again."
    git commit -q --allow-empty -m "Publish again after GitHub Pages failed to deploy" && git push -q origin main
  fi
  timeout 15 tail -f /dev/null
done
echo "Still not live. Differing:"; echo "$left"; exit 1
