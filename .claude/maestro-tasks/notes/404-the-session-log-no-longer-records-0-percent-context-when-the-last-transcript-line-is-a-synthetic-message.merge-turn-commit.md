# 404: merge turn, commit approval

Branch task-404 is at 7a8cc7b43589c08e61ce0662032a8f51d8e7de0d ("fix(session-log): skip synthetic transcript lines when stamping context usage (404)"), the commit already reported in r321. Its parent is the handed base 6ea94f4ff03a8a67675b059d3b62e181bf95c255, so the merge of that base should change nothing ("Already up to date").

## Verified
- session-usage.test.ts 14/14, parity.test.ts 44/44, typecheck, Prettier and ESLint clean
- full verification left to the landing (the tested run, next)
