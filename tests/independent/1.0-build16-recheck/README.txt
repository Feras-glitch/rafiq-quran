Private independent review of Feras-glitch/rafiq-quran at 47c8623, compared with 0a7528c.
Open review.html. The three previous reproductions now pass; one new P2 historical-retention instability was found.
New tool: 4 checks, 3 pass and 1 failing assertion under both explicit TZs. F01 alone passes the build-15 regression comparison; that does not imply build-15 absolute scores were correct.
The four old tools remain unchanged and pass 5/5, 6/6, 15/15, 18/18 in both TZs. General local suite: 671/673; two large-source checks blocked by unavailable files, not classified as repository defects.
Copy the new test into a local checkout of 47c8623. No production code or human audio is included. No remote repository writes or public sharing were performed.

TZ=UTC node --test tests/independent/build16-recheck.cjs
TZ=Africa/Cairo node --test tests/independent/build16-recheck.cjs

# Regression comparison: selects a local build-15 checkout.
RAFIQ_REVIEW_ROOT=/path/to/build15 TZ=UTC node --test --test-name-pattern=F01 tests/independent/build16-recheck.cjs
