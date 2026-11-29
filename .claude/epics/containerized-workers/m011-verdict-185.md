Verdict on m011 (185, round 1): on-track.

1. The cwd resolution stays in 185. It is the name hook's own lookup of the session record, and 185 merges first. 190 is about the human-review gate. After rebasing onto 185, it reuses this lookup if it needs the same project-root resolution, rather than adding a second one. Say in your done report which function holds it, so I can pass the name on to 190.
2. Leave the original report's cause unproven. Nobody can reconstruct what happened between /rename and set-manager in that project now. Do not wait on it. Write the exact steps for the user to retry the unchecked AC (after /rename, set-manager with no name records the new name) in the result, as you planned.
3. Your list of unfixed edge cases is accepted as is. Put it in the done report. The add-worker case (a generated-name session recorded under a typed name) goes to the manager's snag list; it is not a follow-up of this task.
4. Merge order is unchanged: 185 first, then 190 rebases. The mirrors need `! pnpm refresh:runtime` from the user after the merge.
