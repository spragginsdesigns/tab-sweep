![Tab Sweep. Clear tab groups left by AI agents. A black cat in front of a chartreuse moon knocks browser tabs off a ledge.](artwork/tab-sweep.webp)

# Tab Sweep

By [Austin Spraggins · Spraggins Designs](https://www.spragginsdesigns.xyz/#tab-sweep).

Claude and Codex kept leaving tab groups in my Chrome bookmarks bar. Closing the tabs still left the saved groups there, and I was deleting them one by one. I made Tab Sweep so you can see what they left behind, rename the groups you want to keep, and clear the whole list when you’re done.

**[Add Tab Sweep to Chrome](https://chromewebstore.google.com/detail/tab-sweep/akmhckjnngnifamllnccppgceofgamlk)** · **[Download Tab Sweep for Mac](https://github.com/spragginsdesigns/tab-sweep/releases/latest/download/Tab-Sweep-Mac.zip)** · **[Download Tab Sweep for Windows](https://github.com/spragginsdesigns/tab-sweep/releases/latest/download/Tab-Sweep-Windows.zip)** · [Release notes](https://github.com/spragginsdesigns/tab-sweep/releases/latest)

<a href="https://buymeacoffee.com/spragginsdesigns"><img src="extension/images/buy-me-a-coffee.png" width="143" height="40" alt="Buy me a coffee"></a>

Tab Sweep 2 deletes groups through Chrome’s own extension APIs. It doesn’t open menus, move your pointer, or need a helper app for everyday cleanup. It works in desktop Chrome on Windows, macOS, Linux and ChromeOS.

## Install

Add Tab Sweep from the [Chrome Web Store](https://chromewebstore.google.com/detail/tab-sweep/akmhckjnngnifamllnccppgceofgamlk), pin it from Chrome’s puzzle-piece menu, and click its toolbar icon. The first time, click **Allow tab group access**.

To install from GitHub instead, download a ZIP above, open `chrome://extensions`, enable **Developer mode**, click **Load unpacked** and select the **extension** folder containing `manifest.json`.

## Use it

- **Delete open groups.** Click Tab Sweep in the toolbar. Tick the groups you’re done with and click **Delete**. Use **Open now** and **Closed & saved** to show one list at a time. Groups you’ve filtered out are never deleted. Chrome removes each group and its saved copy at once. Untick **Close the tabs of open groups too** to keep the tabs and only drop the group.
- **Delete closed groups.** Chrome keeps a group saved after its window closes, which is how agents leave them behind. Click **Allow closed group cleanup** once. From then on Tab Sweep remembers each group that closes and lists it under **Closed, still saved in Chrome**, already ticked. Deleting one reopens it for an instant so Chrome can remove it.
- **See every saved group.** Chrome doesn’t tell extensions about a closed group that synced from another computer or that closed before Tab Sweep was watching. To list those too, click **Open the setting**, turn on **Allow access to file URLs** for Tab Sweep, click its toolbar icon again and then **Show every saved group**. Chrome won’t let an extension open these groups, so you do that part: tick them, click **Delete**, then click each one in Chrome’s bookmarks bar or **Tab groups** menu. Tab Sweep deletes it as it opens.
- **Let it run on its own.** Under **When a group closes**, choose **Delete it if its name contains…** and enter the names your agents use, such as `Claude, Codex`. Those groups are deleted about a second after they close. You can also delete every group as it closes. A group that closes along with the last Chrome window is deleted when you next open a window, and anything still waiting when Chrome quits stays in the list for you to decide.
- **Rename a group.** Click **Rename groups**, choose an open group, enter its new name and click **Save name**. To rename a closed group, open it from Chrome’s **Tab groups** menu first.

With tab-group sync enabled, a deletion also applies on your other devices, though another computer’s Chrome can sometimes bring a group back. Tab Sweep leaves shared groups alone, and it skips a group that was renamed or recolored after you reviewed it. [Chrome’s tab group guide](https://support.google.com/chrome/answer/2391819)

### What Chrome doesn’t allow

Chrome has no extension API for a group once it has closed ([the request is still open](https://github.com/w3c/webextensions/issues/715)). Tab Sweep reaches a closed group through Chrome’s **Recently closed** list, which holds 25 entries. It can’t open or delete four kinds of group by itself:

- groups that synced from another computer and were never open on this one
- groups that closed before you allowed closed group cleanup
- groups that fell off Recently closed before they were deleted
- groups whose tabs were closed one at a time until their window closed with them. Chrome keeps such a group saved, but brings back a single tab rather than the group

With **See every saved group** set up, Tab Sweep lists all four and deletes each one as you open it. Without it, only the last two kinds are listed, by name. Reopen one from Chrome’s **Tab groups** menu and it appears under **Open now**, where one click deletes it. To clear a large backlog in one pass, use the [desktop helper](#desktop-helper-for-an-old-backlog).

## Desktop helper for an old backlog

The helper is optional. It clears every saved group, including ones Tab Sweep never saw, by working Chrome’s **Tab groups → Delete group** menu for you. Menus open on their own while it runs, the review window has to stay in front, and on Windows the pointer moves. It needs desktop Chrome with **English menus** on Windows or macOS 13 and later. Open it from **Review every saved group** in Tab Sweep.

### Windows helper

[Download the Windows helper installer](https://github.com/spragginsdesigns/tab-sweep/releases/latest/download/Tab-Sweep-Helper.msi), run it under the Windows account you use for Chrome, then open the helper page in Tab Sweep and click **Check connection**. The installer registers the helper for your account. This release has no Windows publisher signature.

### Mac helper

**Using Windows?** The setup link in version 1.1.1 brings Windows users here too. Follow the [Windows helper instructions](#windows-helper).

1. [Download the Mac package](https://github.com/spragginsdesigns/tab-sweep/releases/latest/download/Tab-Sweep-Mac.zip), unzip it, and double-click **Install Mac Helper.command** inside the **Tab Sweep** folder. If you loaded the extension unpacked, run **Install Tab Sweep.command** instead and load the **extension** folder it reveals.
2. In the macOS privacy settings opened by the installer, switch on **Tab Sweep Helper**. Depending on your macOS version, the pane is called **Accessibility** or **Device Control and Data Access**. If the app is missing, click **+**, press **⌘⇧G**, and enter this path.

   ```text
   ~/Library/Application Support/Tab Sweep/Tab Sweep Helper.app
   ```

3. Return to the helper page in Tab Sweep and click **Check connection**.

LineCrush Inc signs the Mac helper for Austin Spraggins using Apple Developer ID, and the release includes Apple’s notarization ticket. You can also build the helper yourself using the source install below.

## Troubleshooting

| What you see | What to do |
| --- | --- |
| **A closed group isn’t listed** | It synced from another computer, closed before closed group cleanup was allowed, or has left Chrome’s Recently closed list. Set up **See every saved group** above to list it. |
| **Tab Sweep couldn’t find this Chrome profile’s folder** | Your profile isn’t in Chrome’s usual place. Open `chrome://version`, copy **Profile Path** and paste it into Tab Sweep. |
| **A saved group opened but wasn’t deleted** | It no longer matches the name, color and pages you ticked. Click **Stop**, check it under **Open now** and delete it there. |
| **A deleted group comes back** | With tab-group sync on, another computer’s Chrome can keep its own copy and upload it again the next time a group changes there. Tab Sweep isn’t told that it returned, but lists it again if **See every saved group** is set up. |
| **A window flashes when a closed group is deleted** | Chrome has to reopen a closed group before it can be removed. Tab Sweep closes it again straight away and returns you to the tab you were on. |
| **“This group changed after you reviewed it”** | A tab joined or left the group after the list was drawn, often an agent still working in it. Click **Refresh**, check the group, and delete it again. |
| **“Chrome reopened … with different pages”** | Another closed group had the same name and color. Tab Sweep left it open instead of guessing. Delete it under **Open now** if you’re done with it. |
| **“Already gone” after a delete** | Chrome deletes a group by itself when its tabs are closed in a window that stays open. Tab Sweep can’t tell until it tries, so the group is listed once and then cleared. |
| **Chrome asks to “Read your browsing history on all your signed-in devices”** | That is Chrome’s wording for the tabs and sessions access closed group cleanup needs. Tab Sweep compares page addresses with Recently closed on your device and sends nothing anywhere. |
| **Manifest file is missing** | Select the exact **extension** folder. The outer download folder holds the installer. |
| **Allow menu access** (helper) | Enable the installed helper in macOS privacy settings, return to Chrome, and click **Check again**. |
| **The switch is already on** after installing a different helper build | In the same privacy pane, select the old **Tab Sweep Helper** entry and remove it with **−**. Click **+** and add the installed helper path above. Approve the macOS prompt and click **Check again**. |
| **Finish Chrome’s confirmation, then refresh** (Windows helper) | Helpers installed before version 2.2.1 could press Chrome’s **Delete group** button too early. Click it yourself, then install the [latest helper](https://github.com/spragginsdesigns/tab-sweep/releases/latest/download/Tab-Sweep-Helper.msi) over the old one and click **Refresh** in Tab Sweep. |
| **Connect the Mac helper** | Run the installer under the same macOS account that runs Chrome. |
| **I installed an update** | Click **Reload** on Tab Sweep at `chrome://extensions`, then reopen it from the toolbar. |

## Source install

The extension runs straight from the `extension` folder. These steps build the optional helper.

On Windows, install the .NET Framework build tools and WiX Toolset 4, then run `.\scripts\package-windows.ps1` in PowerShell. The package is written to `dist\Tab-Sweep-Windows.zip`. People installing the released MSI do not need WiX.

On macOS:

Install the Xcode Command Line Tools with `xcode-select --install` if needed. In Terminal, run:

```sh
git clone https://github.com/spragginsdesigns/tab-sweep.git
cd tab-sweep
./Install\ Tab\ Sweep.command --from-source
```

Then enable the helper as in [Mac helper](#mac-helper), steps 2 and 3. To produce a release ZIP from a checkout:

```sh
./scripts/build-helper.sh
./scripts/package.sh
```

## How it works

Chrome deletes a saved group when the last tab leaves it. Tab Sweep ungroups a group’s tabs through `chrome.tabs.ungroup`, checks that Chrome no longer has the group, then closes the tabs. Closing the tabs first would leave the group saved, which is the mess Tab Sweep cleans up.

A closed group can’t be ungrouped, and Chrome’s tab groups API only covers groups in open windows. So the extension’s background worker keeps a note of each open group’s name, color and page addresses. When a group closes with its tabs, the note is how Tab Sweep finds one of those tabs in Recently closed. Restoring that one tab makes Chrome reopen the whole saved group, and Tab Sweep deletes it the same way as an open one. Agents reuse names and localhost, so two closed groups can look alike. Tab Sweep picks the closed tab that only this group had where it can, and confirms the name, color and pages before deleting. If Chrome brought back something else, that group is left open for you. It only touches a group that wasn’t open before the restore, and closes only the tab it restored. If Chrome brings back a single tab instead of the group, Tab Sweep closes that tab and tells you the group wasn’t deleted.

For the full list of saved groups, Tab Sweep reads the `Sync Data/LevelDB` files in your Chrome profile folder, where Chrome keeps them. Chrome allows an extension to read local files only after you turn on **Allow access to file URLs**. Tab Sweep finds the right profile by looking for its own storage in it, reads only those two folders, and writes nothing there. That file format is Chrome’s own and could change. If it does, the page says the list couldn’t be read. [Reader source](extension/saved-groups.mjs)

There’s no account, analytics, or backend. Notes about your groups stay in the extension’s storage on your device. Tab group access is requested the first time you open Tab Sweep. Closed group cleanup is optional and asks for Chrome’s tabs and sessions permissions. Native messaging is used only by the optional helper, which uses Windows UI Automation or macOS Accessibility, a broad permission. You can inspect it in the [Mac helper](macOS/Helper.swift) and [Windows helper](windows/Helper.cs). [Chrome’s tab groups API](https://developer.chrome.com/docs/extensions/reference/api/tabGroups) · [Chrome’s sessions API](https://developer.chrome.com/docs/extensions/reference/api/sessions) · [Chrome’s native messaging documentation](https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging)

## Testing

`node --test tests/*.test.mjs` runs the unit tests. `node --test tests/e2e/saved-groups.test.mjs` checks the saved-group reader against LevelDB itself. `tests/e2e` drives the real extension in Chrome for Testing and checks every deletion against Chrome’s saved-group store. [End-to-end tests](tests/e2e/README.md)

## What’s next

I’d like to delete old closed groups without you opening them and rename a saved group without reopening it. Both wait on Chrome adding saved groups to its extension API. If there’s something else you’d use, [open an issue](https://github.com/spragginsdesigns/tab-sweep/issues).

## Uninstall

Remove Tab Sweep from `chrome://extensions`. That is all there is to remove unless you installed the helper.

**Windows helper.** In Windows **Settings → Apps → Installed apps**, uninstall **Tab Sweep Helper**. This removes its executable and native-host registration. If you loaded the extension unpacked, you can delete its extracted folder afterward.

**Mac helper.** Turn off **Tab Sweep Helper** in macOS privacy settings. Then remove these two items in Finder:

- `~/Library/Application Support/Tab Sweep`
- `~/Library/Application Support/Google/Chrome/NativeMessagingHosts/com.tabsweep.helper.json`

[Privacy](https://www.spragginsdesigns.xyz/privacy/tab-sweep) · [MIT license](LICENSE). The bundled Manrope, Instrument Sans and Fira Code fonts are under the [SIL Open Font License](extension/fonts), and the icons are Google’s Material Symbols (Apache 2.0).
