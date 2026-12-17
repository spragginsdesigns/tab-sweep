# Tab Sweep artwork

## Extension icon

The toolbar and store icon (`extension/icons/16.png`, `32.png`, `48.png`, `128.png`) is the black cat from the store marquee, peeking over a chartreuse moon. It replaced a short-lived broom icon on 2026-12-17, the same day the cat marquee was chosen (see [store/ARTWORK.md](store/ARTWORK.md)). It uses no Claude, Codex or other company marks, so it doesn't suggest an affiliation the Chrome Web Store would reject. [icon.png](icon.png) is the 512 × 512 master.

The cat icon drawn alongside the marquee had a gloss smear across the face, and its whiskers turned to noise at 16 pixels, so a flat version was generated with GPT Image 2.6 Sunburst (1024 × 1024, quality xhigh, the corrected marquee attached as the reference; four variations, the second kept). The render had white corners outside the tile, so a rounded-rectangle alpha mask (radius 168 px at 1024) was applied, then each size was made with Lanczos. The 16, 32 and 48 pixel versions get a light unsharp mask.

Prompt: Square 1:1 Chrome extension app icon, in exactly the flat graphic style and palette of the reference banner: pure flat vector, no gradients, no gloss, no shine, no texture, no 3D. A near-black (#0A0A09) rounded-square tile fills the whole frame edge to edge. Centered on it, a big flat chartreuse (#D4F70F) full circle moon. In front of the moon, the same mischievous black cat head from the reference, seen from the front, peeking up: two tall pointed ears, two big narrow chartreuse eyes with thin black slit pupils, a small cream triangle nose, half-closed sly expression. The cat's head and shoulders are a solid black silhouette that merges into the bottom of the tile. Designed to read at 16 pixels: very bold simple shapes, the eyes large and bright, NO whiskers, no thin lines, no small details, no text, no letters, no logo, no border, no drop shadow. Generous but tight framing so the cat fills most of the tile.

## Repository banner

Since 2026-12-17 the [repository banner](tab-sweep.webp) is the Chrome Web Store marquee, saved as a 1400 × 560 WebP at quality 90. Its prompt and settings are in [store/ARTWORK.md](store/ARTWORK.md).

### Earlier banner

The first banner, a street sweeper poster made with OpenAI’s built-in ImageGen tool at 1774 × 887 pixels, was retired on 2026-12-17 to match the new icon. Its prompt:

Create a wide cinematic editorial illustration for the masthead of the open-source Chrome utility Tab Sweep, aspect ratio 2:1. The real premise is browser agents leave a pile of colored tab groups behind. A miniature mechanical desktop road sweeper with a single broad cylindrical brush is clearing a curling wave of tiny folder-tab silhouettes across a deep midnight indigo desktop. Think hand-painted, sharply art-directed 1980s Japanese industrial design poster, screenprinted grain, bold geometric masses, precise brushed enamel details, rim light, dynamic aerial three-quarter perspective. Make the machine distinctive, believable and collectible, with lavender chassis, muted coral brush and mint accents; a pleasing clean swath is visible behind it. Confine most illustrated action to the right two thirds; on the left, integrate the large, exact, beautifully typeset title 'Tab Sweep' in warm white, two lines of confident bespoke condensed lettering. Generous internal margins and balanced even when scaled small. Only those two words. No logos, company marks, UI screenshots, badges, taglines, other type, people, or borders.
