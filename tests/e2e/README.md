# Tab Sweep end-to-end tests

Run from the repo root (one-time `npm install --prefix tests/e2e` first):

```sh
node tests/e2e/run.mjs [--headed] [--only S3[,S5]] [--keep]
```

What it does: each scenario launches headless Chrome for Testing with a fresh temp profile and a temp copy of `extension/` (every `optional_permissions` entry moved into `permissions`, plus a blank `e2e-driver.html` used only to wake a stopped service worker). It drives setup through the extension's own service worker over CDP, drives `sweep.html` as a normal tab, and asserts on Chrome's saved tab group store (`<profile>/Default/Sync Data/LevelDB`, read from a copy). It prints one PASS/FAIL line per scenario, plus the failing assertion, a store dump, and the page and worker state on failure. It exits non-zero on any failure. `extension/` itself is never modified.

Chrome: `TAB_SWEEP_CHROME=<path to the Chrome for Testing executable>`. Otherwise the runner uses `tests/e2e/.browsers/`, which it fills on first run with `npx @puppeteer/browsers install chrome@stable`. Temp profiles go under `$TAB_SWEEP_E2E_TMP` or the OS temp dir. A passing scenario's profile is deleted; a failing one is kept, and its path is printed.

The reader for Chrome’s saved-group files has its own test against LevelDB, on random data: `node --test tests/e2e/saved-groups.test.mjs`.

Scenarios:

| Id | Checks |
| --- | --- |
| P0 | Harness plumbing only: worker found, a group is saved, still saved after its window closes and after a full restart, and the worker is woken after a stop |
| S1 | Delete 3 open groups with select-all: they leave the store, their tabs close, and the sweep tab stays open |
| S2 | Ungroup-only delete (`#closeTabs` off): the group leaves the store, and its tabs stay open with `groupId -1` |
| S3 | A group closed with its window is listed in `#closed` (after `#refresh`) and deleted, with no extra window and no `closed:` keys left |
| S4 | Every tab is removed from a window that holds only the group. Chrome keeps the group but won't reopen it from one closed tab, so the page must report it as not deleted, leave no copy in the store and no extra window, and list it under `#unreachable` |
| S5 | `settings.auto = "match"` sweeps "Agent run" within 8 s and keeps "Keep me" |
| S6 | A group saved before a full restart is listed in `#closed` and deleted |
| S7 | With nothing ticked, `#primary` is disabled and the store is unchanged |
| S8 | A group whose tabs are closed in a window that stays open is deleted by Chrome itself; the page reports it as already gone and leaves no copy, tab or `closed:` key behind |
| S9 | Two closed groups share a name, a color and a page. Deleting the older one removes that group from the store and leaves the newer one saved, remembered and still deletable |
| S10 | A group is saved in Chrome but unknown to Tab Sweep, as when it synced from another computer. The page must not claim there are no groups and must link to the review of every saved group |
| S11 | With file access, two groups Tab Sweep never saw are listed, unticked. The ticked one is deleted from the store as it opens. The unticked one, and an open look-alike with other pages, are left alone |
| S12 | A complete, empty list says there are no groups. **Stop** ends the wait and deletes nothing |
| S13 | A saved group with a new tab page, whose other pages redirect as it opens, is still matched and deleted |
| S14 | With **Allow access to file URLs** off, as in a Web Store install, the page shows the setup and opens the setting. Turned on, it asks to show every saved group |
| S15 | Two identical saved groups are deleted one at a time as each opens, and both are reported |
| S16 | A closed group starts ticked. With the **Open now** filter on it is hidden, so it is neither counted nor deleted |

S11, S13 and S15 open the saved group by restoring its closed window, which runs the same Chrome code as clicking it. The click itself is Chrome’s own interface and needs a check by hand.
