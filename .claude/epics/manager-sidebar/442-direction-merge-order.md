# Direction for 442: merge order with 445 and 444

- Parallel OK with 445 (Approve button fix). Shared: managers-rail skill, manager-page sub-concept, manager page tests
  (445 may change approval fixtures in `manager-page-269.test.ts` and `managers-435.test.ts`).
- Merge order: 445, then 442. If 442 is ready first, 442 merges first and 445 merges main.
- "Tests pass unmodified" in 442 means: unmodified by 442. Changes 445 merged into them stand.
- Leave `core/manager-menu.ts` and the menu recognition rules to 445.
- Parallel OK with 444 (epic token-saving, skill text): whoever merges second takes main in and keeps both changes.
