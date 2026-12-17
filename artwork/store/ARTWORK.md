# Store artwork

The three gallery images are captured from the shipped extension pages by `node scripts/store-gallery.mjs`, which runs them in Chrome for Testing with a throwaway profile and fictional group names, then sets each capture beside its headline in the black, cream and chartreuse frame. Run it again after any change to the pages or the icon.

## Promotional images (2026-12-17)

On 2026-12-17 Austin replaced the street-sweeper posters, asking for art that looks "really professional". He had another assistant draw three banner directions (a cat knocking tabs off a ledge, blue glass tabs, an orange backspace key) and picked the cat. That banner read "Tab Sweeper", so the trailing "er" was covered with a patch of the banner's own background to match the extension's name, Tab Sweep. A glass-broom marquee made earlier that day with GPT Image 2.6 Sunburst was dropped in favor of the cat.

- **Marquee · 1400 × 560 · `marquee.png`.** The corrected 1855 × 848 banner, padded left and right with its background color (rgb 9, 9, 8) to 2120 × 848 so nothing is cropped, then reduced with Lanczos.
- **Small tile · 440 × 280 · `promo-v2.png`.** At this size the tagline can't be read and collided with the ledge, so the tile is recomposed from two crops of the corrected banner: the cat, moon and ledge at 115 percent pinned to the top right so the moon still bleeds off the top, and the "Tab Sweep" headline with its sparkle on the left, blended with lighten so its dark background doesn't cover the moon. Composed at 1855 × 1180, then reduced with Lanczos.

Both are 24-bit PNG with no alpha channel, as the store requires. The README banner (`artwork/tab-sweep.webp`) is the marquee at WebP quality 90.

## Earlier artwork

The 2.0.0 launch used a lavender street-sweeper poster for both images, generated with the built-in OpenAI ImageGen tool. Its prompts are in this file's history before 2026-12-17.
