# 394: merge-turn commit approval (commit c44418059d27ee0e8f88198b5afd1b86ec9e5a07)

The commit approved in r311 (on base 75ff9c1a) is now committed as c44418059d27ee0e8f88198b5afd1b86ec9e5a07 on task-394. Nothing else changed. The merge turn needs a commit-stop record for this HEAD before it runs exactly:

    git -C /Users/samueldaigle/Documents/gits/maestro-task-394 merge 0375fbbf7ad545f327f1d72f9aafc194ee2077f5

That is followed by `tested --base 0375fbbf`. Same content and message as review-2. Full verification left to the landing.
