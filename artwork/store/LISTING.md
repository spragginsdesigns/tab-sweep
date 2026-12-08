# Chrome Web Store listing

Publisher: Austin Spraggins · Spraggins Designs. Package: Tab Sweep 1.1.1. Mac helper: 1.1.2.

## Store listing

### Description

Review, rename, and clear the saved Chrome tab groups left behind after a coding session on your Mac.

Claude Code, Codex, and OpenCode can open a Chrome group to test a checkout, reproduce a bug, or check a layout. The work ends, but the group can stay in your bookmarks bar even after you close its tabs. Tab Sweep puts those saved groups in one list.

Open Tab Sweep from the toolbar to see every saved group in the current Chrome profile, including closed groups and groups you created yourself. If you’re keeping your groups, choose Rename groups to give an open group a useful name. To rename a closed group, reopen it from Chrome’s Tab groups menu first.

When you’re ready to clear the entire list, choose Delete all and keep the review window in front. Tab Sweep checks each deletion against Chrome. The sweep includes every group shown, including groups you’ve renamed. Chrome closes their open tabs and can sync the deletions to your other devices.

Setup on Mac
1. Install the extension and open it from the Chrome toolbar.
2. Follow Get the Mac helper. Unzip the download and double-click Install Mac Helper.command.
3. Enable Tab Sweep Helper in macOS Accessibility settings, return to Chrome, and click Check connection.

Requires macOS 13 or later and desktop Chrome 116 or later with English menus. The Mac helper supports Apple silicon and Intel. Group names stay on your Mac. Tab Sweep is free, open source, and works without an account.

Built by Austin Spraggins at Spraggins Designs.

### Category

Functionality & UI

### Language

English

### Homepage URL

https://www.spragginsdesigns.xyz/#tab-sweep

### Support URL

https://github.com/spragginsdesigns/tab-sweep/issues

### Official URL

Select spragginsdesigns.xyz if Google lists it as a verified property. Otherwise use the homepage URL above and leave this optional dropdown empty.

### Mature content

Off

### Promotional video

Optional. This field accepts a YouTube URL. The gallery also works on its own.

## Privacy

### Single purpose

Help people manage the saved Chrome tab groups in their current profile on macOS by reviewing the list, renaming an open group, or clearing all reviewed groups on request.

### nativeMessaging justification

The extension connects to the locally installed com.tabsweep.helper native host. Chrome’s tabGroups API exposes open groups. The Mac helper uses Accessibility to read Chrome’s English Tab groups menu, including closed saved groups, and operates Delete group only after the user clicks Delete all. It verifies each deletion against the reviewed list. Group titles and progress travel locally between the extension and helper.

### tabGroups justification (optional permission)

Requested when the user chooses to rename a group. The extension lists open groups, shows their color and position to distinguish duplicate names, updates the selected group by ID, and reads back its new name. The sweep works without this optional permission.

### Remote code

No, I am not using remote code.

### Remote code explanation, if requested

All extension JavaScript ships in the uploaded package. The separately installed, signed Mac helper runs locally. The extension sends it fixed native-messaging actions. It never downloads executable instructions.

### Data collection categories

Leave all collection categories unchecked. Tab Sweep processes group names and group metadata locally in memory. Spraggins Designs receives no group data, browsing history, page content, or telemetry.

### Data use certifications

Select the three Limited Use statements covering sale or transfer, purposes outside the single purpose, and creditworthiness or lending. Tab Sweep has no developer data collection, sale, or transfer.

### Privacy policy URL

https://www.spragginsdesigns.xyz/privacy/tab-sweep

## Distribution

### Visibility

Public

### Distribution

All regions

### Pricing, if shown

Free of charge. No in-app purchases.

## Test instructions

### Test account

No sign-in is required. Leave the username and password fields empty.

### Additional instructions

Mac 13+, Chrome 116+, English menus. Use a fresh signed-out profile. Get the signed helper at https://github.com/spragginsdesigns/tab-sweep/releases/latest. Unzip, run Install Mac Helper.command and enable Tab Sweep Helper in Accessibility. Create two disposable saved groups and close one. Open Tab Sweep and verify both appear. Rename the open group and return. Click Delete all 2 groups. Keep the review window in front. Expect All groups deleted. Refresh to verify the empty list. No login.

## Store images

- Store icon (128 × 128) [store-icon.png](../../extension/icons/128.png)
- Screenshot 1 · Review (1280 × 800) [01-review.jpg](01-review.jpg)
- Screenshot 2 · Rename (1280 × 800) [02-rename.jpg](02-rename.jpg)
- Screenshot 3 · Sweep (1280 × 800) [03-sweep.jpg](03-sweep.jpg)
- Small promo tile (440 × 280) [promo-v2.png](promo-v2.png)
- Marquee promo tile (1400 × 560) [marquee.png](marquee.png)

## Full reviewer walkthrough

Use a fresh, signed-out Chrome profile with English menus on macOS 13+ and Chrome 116+. Only use disposable groups in this profile. No account or payment is required.

1. Install the supplied extension. Download https://github.com/spragginsdesigns/tab-sweep/releases/download/v1.1.2/Tab-Sweep-Mac.zip and unzip it. In the Tab Sweep folder, run Install Mac Helper.command. Enable Tab Sweep Helper under System Settings > Privacy & Security > Accessibility (Device Control and Data Access on some macOS versions).
2. Create two named saved tab groups. Close one group using Chrome’s Close group action. Keep the other open. Click the extension’s toolbar icon, then Check connection or Refresh. Both groups should appear.
3. Click Rename groups, allow optional tab group access, select the open group, and save a new name. Return to the saved list and verify the new name.
4. Ensure only your two test groups are listed. Click Delete all 2 groups. Keep the review window in front. Expect All groups deleted and an empty Chrome Tab groups menu. Refresh to verify the empty state. Both groups are included even if one was renamed. An unrelated, ungrouped tab stays open.

Source and support: https://github.com/spragginsdesigns/tab-sweep
