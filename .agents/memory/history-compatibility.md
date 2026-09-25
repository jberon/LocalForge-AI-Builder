---
name: History compatibility
description: Why checkpoint safety uses application serialization rather than retroactive constraints or history rewrites.
---
Preserve existing duplicate version numbers and legacy file-only snapshot records. Do not retrofit uniqueness by deleting or renumbering historical records, or pretend missing historical context was captured.

**Why:** Historical IDs and labels can be user references. Legacy diffs never recorded messages, plans, or file metadata, so reconstructing that information would fabricate history. The safety work was explicitly constrained to avoid production/schema mutations without migration review.

**How to apply:** Any future database constraint needs an independently reviewed, non-destructive migration strategy. All concurrently deployed history writers must follow the same project serialization protocol; mixed old/new writers or direct SQL can bypass application-level guarantees. Keep restore fidelity explicit to users.