---
name: GitHub sync with divergent history
description: GitHub main has its own rewritten history and its own edits (zod v4, LICENSE, README); how to push workspace changes on top without force or old history.
---
GitHub `main` (jberon/LocalForge-AI-Builder) does NOT share history with the workspace `main`. The user edits it directly on GitHub (zod v4 upgrade, LICENSE, README, CI workflow, removed junk files). The user's rule: add new commits on top of GitHub's current head; never force-push; never upload the workspace's older git history.

**Why:** the user asked for this explicitly (Dec 2026); GitHub history was rewritten earlier.

**How to apply:**
- Find the shared base: a workspace commit whose tree hash equals a GitHub commit's tree (`git log --format='%h %T'`). In Dec 2026 that was the commit "Add documentation for GitHub push workflow scope".
- Work in a throwaway clone (`git clone --shared --no-checkout` into /tmp) so the workspace `.git` is untouched. Check out GitHub's head, `git apply --3way --index` the diff base..workspace, and commit.
- Untracked files: append `git diff --no-index /dev/null <file>` to the patch (never `git add -N` in the workspace).
- GitHub's dependencies differ (zod v4), so copy node_modules, `npm install --ignore-scripts`, then run tsc, focused tests and the build in the clone before pushing.
- Push with `DANGEROUSLY_ALLOW_GIT=1 git push https://github.replit.internal/<repo> <branch>:refs/heads/main` (a fast-forward).
- The workspace itself still lacks GitHub's own edits until someone pulls them in.
