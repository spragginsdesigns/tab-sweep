# Publishing Tab Sweep

Austin Spraggins publishes Tab Sweep as Spraggins Designs. The existing Chrome Web Store item is `akmhckjnngnifamllnccppgceofgamlk`. Use the existing item for updates.

## Chrome Web Store

Run `python3 scripts/package-web-store.py` to build the extension-only ZIP in `dist/`. The Chrome Web Store assigns its own ID and signs the extension it distributes. The unpacked install keeps its original ID. The Mac helper checks both against its signed `Info.plist`. The installer uses that same list for Chrome’s native host registration.

The [store listing copy](artwork/store/LISTING.md) includes the description, disclosures, distribution settings and reviewer instructions. The [artwork notes](artwork/store/ARTWORK.md) document the promotional tile and marquee. Upload the [extension icon](extension/icons/128.png), the three numbered JPEGs and both PNG promo tiles listed in the store copy. After a change to the pages or the icon, run `node scripts/store-gallery.mjs` and then `node scripts/render-promos.mjs` to rebuild the three JPEGs.

Run the unit tests with `node --test tests/*.test.mjs`, then the browser tests with `npm install --prefix tests/e2e` and `node tests/e2e/run.mjs`. The browser tests load the real extension in headless Chrome for Testing and check every deletion against Chrome’s saved-group store. They grant the optional permissions through a temporary copy of the manifest, so also click through **Allow tab group access** and **Allow closed group cleanup** once by hand in a fresh profile before a release. Run `python3 tests/native-origins.py '/path/to/Tab Sweep Helper.app'` on macOS to verify the released helper and registration agree on both extension IDs.

Version 2.0 adds two optional permissions, `tabs` and `sessions` (`tabGroups` was already optional), and one required permission, `storage`, which has no install warning. Existing installs update without being disabled. The package script only includes files tracked by git, so commit before running it.

### Submissions

| Date | Version | Package | Status |
|---|---|---|---|
| 2026-12-17, 2:41 PM PT | 2.0.0 | `Tab-Sweep-Web-Store-2.0.0.zip` built from `99425ee`, SHA-256 `b96f3a9a3ed045243ac2a284d6842c13bfb08343b69f9fd43e36c6cb2b4dc8c7` | Published, live by 2026-12-18 |
| 2026-12-31, about 12:20 PM PT | 2.1.0 | `Tab-Sweep-Web-Store-2.1.0.zip` built from `d51890d`, SHA-256 `8930da69748f57ff0dccdb107ce4dfb91fbed5c5c8145785c04580fe967244a6` | Published the same day |
| 2027-01-01, about 8:49 AM PT | 2.2.0 | `Tab-Sweep-Web-Store-2.2.0.zip` built from `f269b47`, SHA-256 `4b52cec630970947a812a4038e3f773bb6acfaa1de872629f3df2bb270557dec` | Published the same day |

The 2.0.0 submission carried the black cat icon and store art (`99425ee`, `c1bf351`) and the 2.0 privacy justifications from [LISTING.md](artwork/store/LISTING.md). Austin entered the dashboard fields himself. The store description he submitted is his own rewrite ("Keep your Chrome tab groups under control.", with Key features and How it works sections), not the description in LISTING.md. The GitHub v2.0.0 release bundle still has the earlier folder-stack icon.

Checked 2026-12-30: the store installs a 2.0.0 with the folder-stack icon and the pre-cat `review.css`, so the live package is not the one built from `99425ee`, although the listing shows the cat. The scripts and pages are identical. 2.1.0 is the first installed build with the cat. Checked 2026-12-31: the package the store serves matches the 2.1.0 ZIP file for file, apart from the `update_url` and signature Google adds.

2.0.1 stops the page from saying there are no tab groups when it only knows of none. It was never submitted, and 2.1.0 replaces it.

2.1.0 lists every saved group, including ones synced from another computer, by reading Chrome’s own saved-group files. It adds `file:///*` as an optional host permission. Chrome reports the same install warnings for this manifest as for 2.0.1, so existing installs should update without being disabled. The permission does nothing until the person turns on **Allow access to file URLs** and clicks **Show every saved group**. Before uploading, enter the new host permission justification and test instructions from [LISTING.md](artwork/store/LISTING.md).

Hand check of the 2.1.0 ZIP on 2026-12-31, in a fresh Chrome for Testing profile on Windows: both permission prompts were accepted in Chrome’s own dialogs, **Show every saved group** needed no further prompt, and a left click on a closed group in the bookmarks bar opened it and Tab Sweep deleted it. The unticked group stayed saved. The [privacy policy](https://www.spragginsdesigns.xyz/privacy/tab-sweep) has covered the saved-group files since the same day.

2.1.1 points the manifest’s `homepage_url` at the Chrome Web Store listing, so **Open extension website** on Chrome’s extension details page opens the store instead of the portfolio. Nothing else in the extension changes, and it asks for no new permissions. The listing’s own Homepage URL field still points to the portfolio. It was never submitted, and 2.2.0 replaces it.

2.2.0 redesigns the three extension pages as a dark dashboard, from Austin’s Stitch design “Tab Sweep Dashboard”. The main page gains counts, a filter for open and closed groups, and a selected count. **Delete** only acts on groups the filter shows. The footer has a Buy Me a Coffee button that links to https://buymeacoffee.com/spragginsdesigns. The fonts and the button image ship in the package, so opening a page still contacts no one. It includes the 2.1.1 link fix and asks for no new permissions. Austin submitted it with the three rebuilt screenshots from [artwork/store](artwork/store) and left the store description as it was.

Checked before the 2.2.0 submission on 2027-01-01: 46 unit tests and 17 browser scenarios passed on Windows, including S16, which covers the new filter. The ZIP loaded in Chrome for Testing without manifest errors. The permission prompts weren’t clicked through by hand again, and the helper page was checked for appearance only, without a helper connected. The code behind both is unchanged since 2.1.0.

### Reviews

Reviews and developer replies are public on the [store’s reviews page](https://chromewebstore.google.com/detail/tab-sweep/akmhckjnngnifamllnccppgceofgamlk/reviews). Austin posts the replies as the developer.

| Review | Rating | Reply |
|---|---|---|
| Karthik P, 2027-01-01, on 2.1.0 | 5 stars | Posted 2027-01-01, 7:54 AM PT, edited 8:02 AM PT |

Karthik used Tab Sweep to clear groups that Claude in Chrome left in the bookmarks bar, and the Windows helper for the old closed ones. The review warns that the helper takes over the mouse while it runs. The reply thanks them and points to the full list added in 2.1.0. The edit adds the step the first version left out, turning on **Allow access to file URLs**.

The reply tells people to find the setup at the bottom of the Tab Sweep list and click **Show every saved group**. Both still hold in 2.2.0. If a later version moves that setup or renames the button, edit the reply too.

## GitHub release

When only the extension changed, download the last release’s files into an empty folder and run `python scripts/repack-release.py <that tag> <folder>` from a commit holding the new version. It reuses the notarized Mac helper and the Windows installer byte for byte, writes the new ZIPs and `SHA256SUMS` to `dist/`, and stops if the helper source changed since that tag. Publish the files as a prerelease, run the Windows release smoke test below, then make the release the latest.

2.2.0 was published this way on 2027-01-01 from `df1a54a`, with the helpers from v2.0.0. Its Mac ZIP was extracted on macOS 27.3, where the helper passed `codesign`, `stapler` and Gatekeeper, and both extension IDs were accepted.

When the Windows helper changed too, build it first as described under [Windows helper](#windows-helper), then pass the new `Tab-Sweep-Helper.msi` as a third argument.

2.2.1 was published this way on 2027-01-01 to fix the Windows helper. Its installer is unsigned. The extension differs from 2.2.0 only in its version number, and 2.2.1 was not submitted to the Chrome Web Store because store users would get nothing new: the fix is in the helper, which they download from GitHub. Before it became the latest release, the smoke test passed in 6 of 6 runs, one of them with the store ID and the 2.2.0 extension. Upgrading from the 1.2.0 installer left only 2.2.1 installed on 4 machines, and 16 of 16 browser tests passed after it. The Mac helper is the same notarized build and passed `codesign`, `stapler` and Gatekeeper again.

## Mac helper

Austin Spraggins is the author. LineCrush Inc signs the distributed helper using Apple Developer ID. Set `TAB_SWEEP_SIGNING_IDENTITY` to the full signing identity and `TAB_SWEEP_NOTARY_PROFILE` to its notarytool Keychain profile, then run `./scripts/package-notarized.sh`.

The script uses hardened runtime and a secure timestamp, waits for Apple to accept the binary, and staples the ticket. It extracts the final ZIP and verifies its signature, stapled ticket and Gatekeeper assessment before writing the release ZIP and checksum. Chrome Web Store users only need **Install Mac Helper.command** from the Mac download. [Install and troubleshooting](README.md#mac-helper)

## Windows helper

Build on Windows with `.\scripts\package-windows.ps1 -Wix path\to\wix.exe` (WiX Toolset 4). Publish `Tab-Sweep-Helper.msi` and `Tab-Sweep-Windows.zip` alongside the Mac ZIP. The MSI installs per user and registers both extension IDs in HKCU. Document the Authenticode status of the actual MSI in each release.

With the MSI installed, run `python tests/windows-browser.py --chrome path/to/chrome.exe --driver path/to/chromedriver.exe --extension extension` on an interactive desktop. Use matching Chrome for Testing and ChromeDriver binaries and an environment with Selenium 4.54 or newer. The test creates its own signed-out profile and disposable groups.

**Why the helper waits before confirming.** Chrome ignores presses on a dialog’s buttons for one Windows double-click interval after the dialog appears, and a UI Automation press counts as a mouse click ([InputEventActivationProtector](https://chromium.googlesource.com/chromium/src/+/refs/tags/159.0.8154.112/ui/views/input_event_activation_protector.cc)). The press is dropped without an error. Helpers before 2.2.1 pressed as soon as they found the dialog, so they sometimes stopped with “Finish Chrome’s confirmation, then refresh.” The Mac helper already waited 0.7 seconds, and Chrome’s interval there is fixed at 0.5. Pass `--double-click-ms 3000` to the browser test to force the problem. On 2027-01-01 with Chrome for Testing 159.0.8154.112, the old helper failed 12 of 12 runs that way and the fixed one passed 12 of 12. The smoke test includes this check.

The manual **Windows release smoke test** workflow downloads the public release, checks its SHA-256, installs the MSI and exercises the bundled extension on a clean Windows desktop. Set `store_ref` to the tag or commit for an additional run using the Chrome Web Store identity.
