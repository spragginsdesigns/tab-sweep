# Publishing Tab Sweep

Austin Spraggins publishes Tab Sweep as Spraggins Designs. The current GitHub download instructions are in the [README](README.md#install).

## Chrome Web Store

1. Run `python3 scripts/package-web-store.py` from a checkout. It writes an extension-only ZIP to `dist/`. The unpacked version keeps its existing extension ID.
2. In the [developer dashboard](https://chrome.google.com/webstore/devconsole), select the Spraggins Designs publisher and upload the ZIP as a new draft. Record the item ID Google assigns.
3. Add the exact store origin alongside the existing unpacked origin in the Swift helper and in the installer's native messaging host registration. Rebuild and distribute the matching Mac package. Direct store users to **Install Mac Helper.command** in that download. Test the store ID against that helper with disposable saved groups and test the existing unpacked ID as well.
4. Set the homepage to [the project page](https://www.spragginsdesigns.xyz/#tab-sweep) and use [the Tab Sweep privacy policy](https://www.spragginsdesigns.xyz/privacy/tab-sweep). The macOS helper uses native messaging to list and delete saved groups. Optional tab group access lets users rename an open group.
5. Once the store build and the released helper work together, submit the listing for review. Google signs the extension it distributes.

## Mac helper

Austin Spraggins is the author. LineCrush Inc provides the Developer ID Application signature for the distributed Mac helper. Use the matching team’s notarytool Keychain profile. Set `TAB_SWEEP_SIGNING_IDENTITY` to the certificate’s full name and `TAB_SWEEP_NOTARY_PROFILE` to the profile name. Then run:

```sh
./scripts/package-notarized.sh
```

The script uses hardened runtime and a secure timestamp, waits for Apple to accept the binary, and staples the ticket. It extracts the final ZIP and verifies its code signature, stapled ticket, and Gatekeeper assessment before replacing the distribution ZIP and checksum in `dist/`. Local source builds use an ad-hoc signature by default.

The [1280 × 800 screenshot](artwork/store/saved-groups.jpg) shows the review page using example group names. The [440 × 280 promotional tile](artwork/store/promo.png) uses the project artwork. The [128 × 128 extension icon](extension/icons/128.png) is also ready for the listing.
