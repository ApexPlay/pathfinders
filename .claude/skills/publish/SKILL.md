---
name: publish
description: Put committed work on main live - merge the latest changes, test, push, and wait until the live site serves the same files. Use after committing a finished change, or when the live site looks out of date.
---

Run from the main checkout, on `main`, with the work already committed (merge a feature worktree's branch first). Run it in the background; it takes several minutes.

```bash
bash .claude/skills/publish/publish.sh
```

It fetches and merges `origin/main` (the collaborator pushes often), runs `npm test`, pushes, then compares the live files with the local ones until they match.

- It stops on a merge conflict or a failing test. Fix it, commit and run again.
- GitHub Pages sometimes fails to deploy ("try again later"), and a newer push cancels a running deploy. The script retries a failed deploy once with an empty commit.
- Only one publish at a time: a second push cancels the first deploy.
- Say it is live only when it prints `LIVE`.
- A change to game rules needs a higher `SAVE_VERSION` in `js/sim/save.js`, . Saved towns still open, from the snapshot in the save (`js/sim/snapshot.js`): a new field on the World needs a default there.
- If the site has moved again, check "Publishing" in README.md and update `SITE` and `REPO` in the script.
