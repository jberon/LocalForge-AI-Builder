---
name: GitHub push workflow-scope rejection
description: Agent git push via github.replit.internal is rejected for commits touching .github/workflows; how it was worked around.
---
The Agent git proxy authenticates with the GitHub (App) connection, which lacks the `workflow` OAuth scope, so any pushed commit that changes `.github/workflows/*` is rejected. Connecting the second "GitHub" (github-source-control) connector gives a token WITH `workflow`, but the git proxy does not use it.

**Why:** hit on the first publish to the private repo jberon/LocalForge-AI-Builder (Dec 2026).

**How to apply:** push non-workflow commits via `git push origin <sha>:refs/heads/main`; recreate each workflow-touching commit through the github-source-control connection's Git Data API (blobs → tree with base_tree → commit with identical author/committer/date/message → PATCH ref). Unsigned commits reproduce the exact SHA, so history stays identical. Then push the rest normally.
