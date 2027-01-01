# Chrome Web Store listing

Publisher: Austin Spraggins · Spraggins Designs. Package: Tab Sweep 2.2.0. The optional helpers are unchanged: Windows 1.2.0, Mac 1.1.2.

## Store listing

### Description

The 2.0.0 submission on 2026-12-17 used Austin's own rewrite of this description, entered in the dashboard (see the submissions table in [PUBLISHING.md](../../PUBLISHING.md)). The 2.2.0 submission on 2027-01-01 kept it. The text below is the earlier draft.

For the next submission, Austin wants a Buy Me a Coffee link in his description. It goes after the privacy policy link and before "Built by Austin Spraggins":

```text
Support Tab Sweep
If it saves you some time, you can buy me a coffee.
https://buymeacoffee.com/spragginsdesigns
```

Delete the saved Chrome tab groups left behind after a coding session, by hand or automatically, and rename the ones you keep.

Claude Code, Codex, and OpenCode can open a Chrome group to test a checkout, reproduce a bug, or check a layout. The work ends, but Chrome keeps the group saved in your bookmarks bar even after its window closes. Tab Sweep cleans them up.

Open Tab Sweep from the toolbar to see your tab groups. Tick the ones you’re done with and click Delete. Tab Sweep removes each group through Chrome itself. It doesn’t open menus or use your pointer, and it needs no helper app.

Chrome keeps a group saved after its window closes. Allow closed group cleanup and Tab Sweep remembers each group that closes, lists it for you, and deletes it on request. Chrome reopens the group for an instant so it can be removed.

To stop the pile from forming, choose the names your agents use, such as Claude or Codex. Tab Sweep then deletes those groups about a second after they close. You can also delete every group as it closes.

If you’re keeping a group, choose Rename groups to give an open group a useful name.

Good to know
• With tab group sync on, a deletion also applies on your other devices.
• Shared groups are left alone.
• Chrome only lets extensions reach its 25 most recently closed tabs. To also see groups that synced from another computer or closed before Tab Sweep was watching, turn on “Allow access to file URLs” for it. Click one of those groups in Chrome and Tab Sweep deletes it as it opens. The optional desktop helper for Windows and Mac clears them in bulk.

Group names and page addresses are processed on your device. Tab Sweep is free, open source, and works without an account.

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

Help people clean up the Chrome tab groups in their current profile by reviewing open and saved groups, deleting the ones they choose or name in a rule, and renaming an open group.

The optional host permission file:///* serves the same purpose. Chrome has no API that lists closed saved tab groups, including those synced from another computer. If the person turns on "Allow access to file URLs" and clicks Show every saved group, the extension reads the saved tab group records in the current Chrome profile's Sync Data/LevelDB folder so it can list them. To find that profile it lists the usual Chrome profile folders and looks for its own storage in them. It opens no other files, writes nothing to them, requests no websites, and sends nothing off the device.

### storage justification

Stores the person's automatic-deletion rule and a local note of each open group (name, color and page addresses), so a group can be matched after it closes. If the person uses Show every saved group, it also stores the location of their Chrome profile folder and a random marker used to recognize that profile. Nothing is synced or transmitted.

### tabGroups justification (optional permission)

Requested the first time the person opens Tab Sweep. The extension lists open groups, removes the groups the person selects by ungrouping their tabs, and renames a selected group by ID.

### tabs justification (optional permission)

Requested when the person turns on closed group cleanup. Chrome has no API for a closed tab group. The extension reads the page addresses of grouped tabs so it can find a closed group’s tab in Chrome’s Recently closed list. Addresses are compared on the device and never transmitted.

### sessions justification (optional permission)

Requested together with tabs. The extension reads Recently closed and restores one tab of a closed group, which makes Chrome reopen that saved group so the extension can delete it. It checks the reopened group’s pages against its note and deletes only an exact match.

### Host permission justification (optional, file:///*)

The dashboard shows no field for an optional host permission (checked 2026-12-31), so this explanation is entered under Single purpose. Use this text if a field appears.

Chrome has no API that lists closed saved tab groups, including those synced from another computer. If the person turns on “Allow access to file URLs” and clicks Show every saved group, the extension reads the saved tab group records in the current Chrome profile’s Sync Data/LevelDB folder so it can list them. To find that profile it lists the usual Chrome profile folders and looks for its own storage in them. It opens no other files, writes nothing, requests no websites, and sends nothing off the device.

### nativeMessaging justification

Used only by the optional helper page. It connects to the locally installed com.tabsweep.helper native host, which uses Windows UI Automation or macOS Accessibility to operate Chrome’s English Tab groups menu and delete saved groups that closed before the extension could see them. It runs only after the person opens that page and clicks Delete all. Group titles and progress travel locally between the extension and helper. Everyday use never contacts the helper.

### Remote code

No, I am not using remote code.

### Remote code explanation, if requested

All extension JavaScript ships in the uploaded package. Both native helpers are separately installed and run locally. The extension sends it fixed native-messaging actions. It never downloads executable instructions.

### Data collection categories

Leave all collection categories unchecked. Tab Sweep processes group names, colors and the page addresses of grouped tabs locally and keeps its notes in the extension’s storage on the device. Spraggins Designs receives no group data, browsing history, page content, or telemetry.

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

No login or helper needed. Use a fresh profile. Open Tab Sweep, click Allow tab group access, then Allow closed group cleanup. Make two named groups and close one group’s window. Click Select all, then Delete 2 groups. Both leave Chrome’s Tab groups menu. To list groups it never saw close: click Open the setting, turn on Allow access to file URLs, click the Tab Sweep icon, then Show every saved group. Tick one, click Delete, then click it in the bookmarks bar. It’s deleted as it opens.

## Store images

- Store icon (128 × 128) [store-icon.png](../../extension/icons/128.png)

- Screenshot 1 · Review (1280 × 800) [01-review.jpg](01-review.jpg)
- Screenshot 2 · Rename (1280 × 800) [02-rename.jpg](02-rename.jpg)
- Screenshot 3 · Automatic cleanup (1280 × 800) [03-sweep.jpg](03-sweep.jpg)
- Small promo tile (440 × 280) [promo-v2.png](promo-v2.png)
- Marquee promo tile (1400 × 560) [marquee.png](marquee.png)

## Full reviewer walkthrough

Use a fresh Chrome profile on any desktop platform. Only use disposable groups in this profile. No account, payment or helper is required.

1. Install the supplied extension and click its toolbar icon. Click Allow tab group access and approve Chrome’s prompt. Click Allow closed group cleanup and approve Chrome’s prompt.
2. Create two named tab groups, QA open and QA closed. Drag QA closed into its own window and close that window. Chrome’s Tab groups menu still lists both.
3. Return to Tab Sweep and click Refresh. QA open appears under Open now, unticked. QA closed appears under Closed, still saved in Chrome, ticked.
4. Click Rename groups, select QA open, and save a new name. Click Back to Tab Sweep and verify the new name.
5. Click Select all, then Delete 2 groups. A window opens and closes at once while Chrome removes the closed group. Expect “2 groups deleted” and an empty Tab groups menu. An unrelated, ungrouped tab stays open.
6. Automatic deletion: under When a group closes, choose Delete it if its name contains… and enter QA. Create a group named QA auto in its own window and close the window. Within a few seconds it is gone from Chrome’s Tab groups menu.
7. Optional full list: click Open the setting, turn on Allow access to file URLs, and click the Tab Sweep icon again. Click Show every saved group. Saved groups that Tab Sweep never saw close, for example ones synced from another computer, now appear unticked under Closed, still saved in Chrome. Tick one, click Delete 1 group, then click that group in Chrome’s bookmarks bar. It opens and is deleted at once.
8. Optional helper: Review every saved group, under Desktop helper, opens the helper page, which needs the helper from https://github.com/spragginsdesigns/tab-sweep/releases/latest. It is unchanged from version 1.2.0.

Source and support: https://github.com/spragginsdesigns/tab-sweep
