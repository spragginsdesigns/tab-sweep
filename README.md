![Tab Sweep. A lavender street sweeper clears a pile of colorful browser tabs.](artwork/tab-sweep.webp)

# Tab Sweep

By [Austin Spraggins · Spraggins Designs](https://www.spragginsdesigns.xyz/#tab-sweep).

Claude and Codex kept leaving tab groups in my Chrome bookmarks bar. Closing the tabs still left the saved groups there, and I was deleting them one by one. I made Tab Sweep so you can see what they left behind, rename the groups you want to keep, and clear the whole list when you’re done.

**[Add Tab Sweep to Chrome](https://chromewebstore.google.com/detail/tab-sweep/akmhckjnngnifamllnccppgceofgamlk)** · **[Download Tab Sweep for Mac](https://github.com/spragginsdesigns/tab-sweep/releases/latest/download/Tab-Sweep-Mac.zip)** · **[Download Tab Sweep for Windows](https://github.com/spragginsdesigns/tab-sweep/releases/latest/download/Tab-Sweep-Windows.zip)** · [Release notes](https://github.com/spragginsdesigns/tab-sweep/releases/latest)

Use desktop Google Chrome with **English menus** on Windows or macOS. The Mac helper supports macOS 13 and later on Apple silicon and Intel.

## Install

Tab Sweep uses one Chrome extension on both platforms. Add it from the [Chrome Web Store](https://chromewebstore.google.com/detail/tab-sweep/akmhckjnngnifamllnccppgceofgamlk), then install the [Windows helper](#windows-helper) or [Mac helper](#mac-helper) to review and delete saved groups. The ZIP downloads above also include the extension for a manual install.

### Windows helper

**Already have the extension?** [Download the Windows helper installer](https://github.com/spragginsdesigns/tab-sweep/releases/latest/download/Tab-Sweep-Helper.msi), run it under the Windows account you use for Chrome, then open Tab Sweep and click **Check connection**. The installer registers the helper for your account. This release has no Windows publisher signature.

**Installing from GitHub?**

1. Download the Windows ZIP above. In File Explorer, choose **Extract All** and keep the extracted folder somewhere permanent.
2. Double-click **Tab-Sweep-Helper.msi** in that folder.
3. Open `chrome://extensions`, enable **Developer mode**, click **Load unpacked** and select the extracted **extension** folder containing `manifest.json`.
4. Pin **Tab Sweep** from Chrome’s extensions menu and click its toolbar icon. Keep that Chrome window in front while it reads or deletes groups.

### Install on Mac

1. **Download and unzip** the Mac release above. Open the **Tab Sweep** folder and double-click **Install Tab Sweep.command**.
2. **Load the extension.** The installer opens Chrome’s **Extensions** page and reveals an **extension** folder in Finder. Switch on **Developer mode**, click **Load unpacked**, then select that **extension** folder. In the picker, you can also press **⌘⇧G**, paste the path below, and press **Return**.

   ```text
   ~/Library/Application Support/Tab Sweep/extension
   ```

3. **Enable the helper.** In the macOS privacy settings opened by the installer, switch on **Tab Sweep Helper**. Depending on your macOS version, the pane is called **Accessibility** or **Device Control and Data Access**. If the app is missing, click **+**, press **⌘⇧G**, and enter this path.

   ```text
   ~/Library/Application Support/Tab Sweep/Tab Sweep Helper.app
   ```

4. **Pin Tab Sweep.** In Chrome’s puzzle-piece menu, click the pin beside Tab Sweep. Click its toolbar icon to open your saved groups.

The extension loads unpacked. Starting with v1.1.1, LineCrush Inc signs the Mac helper for Austin Spraggins using Apple Developer ID. The release includes Apple’s notarization ticket. You can also build the helper yourself using the source install below.

### Mac helper

**Using Windows?** The setup link in version 1.1.1 brings Windows users here too. Follow the [Windows helper instructions](#windows-helper), then return to Tab Sweep and click **Check connection**.

Already have Tab Sweep in Chrome? [Download the Mac package](https://github.com/spragginsdesigns/tab-sweep/releases/latest/download/Tab-Sweep-Mac.zip), unzip it, and double-click **Install Mac Helper.command** inside the **Tab Sweep** folder. Enable **Tab Sweep Helper** in macOS privacy settings, return to the extension, and click **Check connection**. Mac helper v1.1.2 supports both the Chrome Web Store and unpacked extension IDs. For the store version, this is the only installer you need.

## Use it

- **See what’s saved.** Click Tab Sweep in the toolbar. It lists the saved groups in the current Chrome profile, including groups whose windows you’ve closed. Click **Refresh** to rescan.
- **Rename a group.** Click **Rename groups**, allow tab group access on first use, choose the group, enter its new name, and click **Save name**. The picker shows color, window, and tab position to distinguish duplicate names. To rename a closed group, open it from Chrome’s **Tab groups** menu first. Click **Back to saved groups** to see the updated list.
- **Delete all groups.** Review the list, then click **Delete all**. Keep the review window in front while it runs. Chrome closes the tabs belonging to these groups. With tab-group sync enabled, deletion also applies on your other devices. **Renaming a group does not exclude it from Delete all.**

Tab Sweep verifies each deletion against Chrome’s saved list. If the list changes or Chrome opens an unexpected confirmation, it stops and shows how many deletions it verified. Shared groups can require Chrome’s own collaboration dialog. [Chrome’s tab group guide](https://support.google.com/chrome/answer/2391819)

## Troubleshooting

| What you see | What to do |
| --- | --- |
| **Manifest file is missing** | Use the exact **extension** folder in step 2. The outer download folder holds the installer. |
| **Allow menu access** | Enable the installed helper in step 3, return to Chrome, and click **Check again**. |
| **The switch is already on** after installing a different helper build | In the same privacy pane, select the old **Tab Sweep Helper** entry and remove it with **−**. Click **+** and add the exact installed helper path in step 3. Approve the macOS prompt and click **Check again**. |
| **Connect the Mac helper** | Run the installer under the same macOS account that runs Chrome. |
| **A closed group isn’t in the rename picker** | Open it from Chrome’s Tab groups menu. When you return to the picker it refreshes. |
| **I installed an update** | Run the new installer, click **Reload** on Tab Sweep at `chrome://extensions`, then reopen it from the toolbar. |

## Source install

On Windows, install the .NET Framework build tools and WiX Toolset 4, then run `.\scripts\package-windows.ps1` in PowerShell. The package is written to `dist\Tab-Sweep-Windows.zip`. People installing the released MSI do not need WiX.

On macOS:

Install the Xcode Command Line Tools with `xcode-select --install` if needed. In Terminal, run:

```sh
git clone https://github.com/spragginsdesigns/tab-sweep.git
cd tab-sweep
./Install\ Tab\ Sweep.command --from-source
```

Then follow steps 2–4 above. To produce a release ZIP from a checkout:

```sh
./scripts/build-helper.sh
./scripts/package.sh
```

## How it works

The Chrome extension talks to a local helper through native messaging. Chrome’s public tab groups API exposes groups in open windows. For bulk deletion, the helper uses Windows UI Automation or macOS Accessibility to operate Chrome’s **Tab groups → Delete group** menu, which also contains saved, closed groups. The review is bound to its Chrome window and the helper registration accepts only Tab Sweep’s store and unpacked extension IDs. Renaming uses Chrome’s public group ID and reads the title back after saving.

There’s no account, analytics, or backend. The extension requests native messaging at install. The optional tab group permission is requested when you use renaming. Group names are held in memory. macOS Accessibility is a broad permission. You can inspect what the helper does in the [Mac helper](macOS/Helper.swift) and [Windows helper](windows/Helper.cs). [Chrome’s native messaging documentation](https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging) · [Chrome’s tab groups API](https://developer.chrome.com/docs/extensions/reference/api/tabGroups)

## What’s next

Two features I’d like to add are selecting individual groups for a sweep and renaming a saved group without reopening it. If there’s something else you’d use, [open an issue](https://github.com/spragginsdesigns/tab-sweep/issues).

## Uninstall

**Windows.** Remove Tab Sweep from `chrome://extensions`. In Windows **Settings → Apps → Installed apps**, uninstall **Tab Sweep Helper**. This removes its executable and native-host registration. If you loaded the extension unpacked, you can delete its extracted folder afterward.

**Mac.**

Remove Tab Sweep from `chrome://extensions` and turn off **Tab Sweep Helper** in macOS privacy settings. Then remove these two items in Finder:

- `~/Library/Application Support/Tab Sweep`
- `~/Library/Application Support/Google/Chrome/NativeMessagingHosts/com.tabsweep.helper.json`

[Privacy](https://www.spragginsdesigns.xyz/privacy/tab-sweep) · [MIT license](LICENSE).
