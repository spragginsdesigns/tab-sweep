# Store artwork

## Screenshots

The three 1280 × 800 screenshots are ad layouts that ChatGPT drew for Austin on 2026-12-17: a cat illustration and headline on black, with the real extension page on a chartreuse moon. Their sources are in [promo-source](promo-source) (SVG, with the Inter fonts under the OFL). Each SVG embeds a full gallery capture and shows only its screen area through a clip.

They're built in two steps, and both run again after any change to the pages or the icon:

1. `node scripts/store-gallery.mjs` opens the shipped extension pages in Chrome for Testing with a throwaway profile and fictional group names, and writes framed captures to `captures/`. The layouts crop the sides and top of a capture, so the script adds padding there. It also scrolls the first and third captures to the part of the page their headline describes.
2. `node scripts/render-promos.mjs` swaps those captures, the current 128 px icon and the name "Tab Sweep" into each layout and writes `01-review.jpg`, `02-rename.jpg` and `03-sweep.jpg`. ChatGPT's set said "Tab Sweeper" and showed the old icons, which is why these are swapped at render time. JPEG keeps the files free of the alpha channel the store rejects.

ChatGPT's fourth layout, "Clear all your saved groups", shows the 1.x page that 2.0 replaced, so it isn't used.

The screenshots were last rebuilt on 2027-01-01 for the 2.2.0 dashboard. The pages have been dark only since that version.

## Promotional images (2026-12-17)

On 2026-12-17 Austin replaced the street-sweeper posters, asking for art that looks "really professional". He had another assistant draw three banner directions (a cat knocking tabs off a ledge, blue glass tabs, an orange backspace key) and picked the cat. That banner read "Tab Sweeper", so the trailing "er" was covered with a patch of the banner's own background to match the extension's name, Tab Sweep. A glass-broom marquee made earlier that day with GPT Image 2.6 Sunburst was dropped in favor of the cat.

- **Marquee · 1400 × 560 · `marquee.png`.** The corrected 1855 × 848 banner, padded left and right with its background color (rgb 9, 9, 8) to 2120 × 848 so nothing is cropped, then reduced with Lanczos.
- **Small tile · 440 × 280 · `promo-v2.png`.** At this size the tagline can't be read and collided with the ledge, so the tile is recomposed from two crops of the corrected banner: the cat, moon and ledge at 115 percent pinned to the top right so the moon still bleeds off the top, and the "Tab Sweep" headline with its sparkle on the left, blended with lighten so its dark background doesn't cover the moon. Composed at 1855 × 1180, then reduced with Lanczos.

Both are 24-bit PNG with no alpha channel, as the store requires. The README banner (`artwork/tab-sweep.webp`) is the marquee at WebP quality 90.

## Earlier artwork

The 2.0.0 launch used a lavender street-sweeper poster for both images, generated with the built-in OpenAI ImageGen tool. Its prompts are in this file's history before 2026-12-17.
