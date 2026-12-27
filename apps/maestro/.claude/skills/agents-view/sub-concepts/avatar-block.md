# The avatar block

`agent-avatar-block.tsx` is the [`/agents`](../SKILL.md) card's avatar frame in view mode and its
**tabs-and-arrows** editor in edit mode: seven category buttons (sex, eyes, hair, torso, legs, feet, hat),
two arrows that cycle the active category's options, and a dice that randomises all seven.

- "Sex" drives both the body and head silhouette layers (`SEX_LAYER_URLS` in `manifest.ts`), since the
  upstream pack ships them as a matched pair.
- Optional categories include `null` ("none") in the cycle; the four required ones (sex, eyes, torso,
  legs) do not.
- `AvatarCanvas` takes `fill` here rather than a pixel `size`, because the layout decides the frame's width
  (max 232px in view, 168px in edit: the arrows need the room).
- `defaultAvatarLayers()` is what most rows show. It returns the first option of every category except
  `hat`; returning only the required ones would leave an uncustomised agent half-dressed.

## Recoloring eyes and hair

`eyes` and `hair` carry a `ColorControl` (`avatar-picker.tsx` has its own copy, sized for its layout),
writing a freeform hex to `AvatarLayers.eyesColor` / `hairColor`. These two sit outside the
`Record<AvatarCategory, string | null>` shape because neither is a choice among options.

- **Eyes** show it only for the shapes in `EYE_RECOLOR_SHAPES` (`contracts.ts`: "Brows", "Thin Brows").
  The Cyclops shapes are an eye, not an eyebrow: they ignore the color and hide the control. **Hair**
  shows it for every hairstyle (`HAIR_RECOLOR_SHAPES`).
- `avatar-canvas.tsx` recolors the sprite live through `recolorImage()` (`utils/recolor.ts`): replace hue
  and saturation, keep lightness so the shading survives. One algorithm covers both categories, because
  every hair sprite uses the same flat-ink-over-shading pattern as the eyebrows.
- **The swatch previews `color ?? native`, never an unrelated placeholder.** `nativeEyesColor(id)` /
  `nativeHairColor(id)` (`utils/avatar.ts`) hold a per-shape hex sampled offline from the shipped PNG (the
  weighted average RGB of its opaque pixels). `avatar-parity.test.ts` checks those tables against the
  shape lists, so a new recolorable shape needs a sampled entry.
- **Reset is a `×` badge inside the swatch**, shown only when `color !== null`, so the layout doesn't shift
  as a color is set or cleared. The picker opens from the "Select color" button (`useRef` + `.click()` on
  the hidden input), not from a `<label>` around the swatch: a nested Reset couldn't take its own clicks
  without re-opening the picker.

## Why not `avatar-picker.tsx`

This supersedes that component's swatch rows **on this page only**; `/create-subagent` still renders it, so
don't delete it. Swatch rows grow with the number of options and made the card 914px tall instead of 637px,
pushing the details below the fold.
