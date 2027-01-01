"""Exercise the optional helper page (review.html) on Windows with a fresh, signed-out Chrome for Testing profile.
The everyday sweep needs no helper and is covered by tests/e2e.
Run with the MSI installed, Python + selenium>=4.54, and matching Chrome/ChromeDriver binaries.
"""
import argparse
import atexit
import ctypes
from ctypes import wintypes
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from selenium import webdriver
from selenium.webdriver.chrome.service import Service
from selenium.webdriver.support.ui import WebDriverWait
from selenium.webdriver.common.by import By

parser = argparse.ArgumentParser()
parser.add_argument("--chrome", required=True)
parser.add_argument("--driver", required=True)
parser.add_argument("--extension", required=True)
parser.add_argument("--rename", action="store_true", help="Exercise renaming too. Approve the test browser’s optional group permission when prompted.")
parser.add_argument("--expected-id", default="kekjkidofljffdgdlgcandjlidbhhoog", choices=["kekjkidofljffdgdlgcandjlidbhhoog", "akmhckjnngnifamllnccppgceofgamlk"])
parser.add_argument("--double-click-ms", type=int, help="Set the Windows double-click time for this run. Chrome ignores presses on a new dialog for that long, so a high value exposes a helper that confirms too early.")
args = parser.parse_args()
if args.double_click_ms:
    atexit.register(ctypes.windll.user32.SetDoubleClickTime, ctypes.windll.user32.GetDoubleClickTime())
    assert ctypes.windll.user32.SetDoubleClickTime(args.double_click_ms), "Could not set the double-click time"
    print("Double-click time:", ctypes.windll.user32.GetDoubleClickTime(), "ms", flush=True)
fixture_id = "Tab Sweep test fixture"
with TemporaryDirectory(ignore_cleanup_errors=True) as temp:
    base = Path(temp)
    fixture = base / "fixture"
    fixture.mkdir()
    (fixture / "manifest.json").write_text(json.dumps({"manifest_version": 3, "name": fixture_id, "version": "1", "permissions": ["tabGroups"]}))
    (fixture / "setup.html").write_text("<title>Tab Sweep disposable fixture</title>")
    options = webdriver.ChromeOptions()
    options.binary_location = str(Path(args.chrome).resolve())
    options.enable_bidi = True
    options.enable_webextensions = True
    options.add_experimental_option("enableExtensionTargets", True)
    for flag in ["--user-data-dir=" + str(base / "profile"), "--disable-sync", "--no-first-run", "--lang=en-US"]:
        options.add_argument(flag)
    with webdriver.Chrome(service=Service(str(Path(args.driver).resolve())), options=options) as browser:
        wait = WebDriverWait(browser, 35)
        app = browser.install_web_extension(str(Path(args.extension).resolve())).id
        assert app == args.expected_id, app
        setup = browser.install_web_extension(str(fixture)).id
        browser.get("chrome-extension://" + setup + "/setup.html")
        fixture_window = browser.current_window_handle
        result = browser.execute_async_script("""
            const done = arguments[0];
            (async () => {
              const here = await chrome.windows.getCurrent();
              const tab = await chrome.tabs.create({windowId:here.id, url:'about:blank', active:false});
              const open = await chrome.tabs.group({tabIds:[tab.id]});
              await chrome.tabGroups.update(open,{title:'QA group open'});
              const other = await chrome.windows.create({url:'about:blank', focused:false});
              const closed = await chrome.tabs.group({tabIds:[other.tabs[0].id],createProperties:{windowId:other.id}});
              await chrome.tabGroups.update(closed,{title:'QA group closed'});
              await chrome.windows.remove(other.id);
              await chrome.windows.update(here.id,{focused:true});
              return 'ready';
            })().then(done,e=>done(String(e)));
        """)
        assert result == "ready", result
        browser.switch_to.new_window("tab")
        # A WebDriver tab can be active in its own window while a different app owns the desktop.
        user32 = ctypes.windll.user32
        chrome_pid = browser.capabilities["goog:processID"]
        def focus_test_window():
            proc = wintypes.DWORD()
            test_windows = []
            @ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)
            def collect(hwnd, data):
                user32.GetWindowThreadProcessId(hwnd, ctypes.byref(proc))
                if proc.value == chrome_pid and user32.IsWindowVisible(hwnd) and user32.GetWindowTextLengthW(hwnd) > 0:
                    title = ctypes.create_unicode_buffer(256)
                    user32.GetWindowTextW(hwnd, title, 256)
                    if "Chrome for Testing" in title.value:
                        test_windows.append(hwnd)
                return True
            user32.EnumWindows(collect, 0)
            if len(test_windows) == 1:
                foreground_thread = user32.GetWindowThreadProcessId(user32.GetForegroundWindow(), None)
                test_thread = ctypes.windll.kernel32.GetCurrentThreadId()
                attached = user32.AttachThreadInput(test_thread, foreground_thread, True)
                try:
                    user32.BringWindowToTop(test_windows[0])
                    user32.SetForegroundWindow(test_windows[0])
                finally:
                    if attached:
                        user32.AttachThreadInput(test_thread, foreground_thread, False)
            user32.GetWindowThreadProcessId(user32.GetForegroundWindow(), ctypes.byref(proc))
            return proc.value == chrome_pid
        wait.until(lambda _: focus_test_window(), "The disposable test browser could not become the foreground window")
        browser.get("chrome-extension://" + app + "/review.html")
        def phase(driver):
            return driver.find_element(By.ID,"primary").is_enabled()
        def report():
            return browser.find_element(By.TAG_NAME,"body").text
        wait.until(phase)
        print(report(),flush=True)
        names = [row.text for row in browser.find_elements(By.CSS_SELECTOR,"#groups li")]
        assert sorted(names) == ["QA group closed", "QA group open"], names
        if args.rename:
            browser.find_element(By.ID, "renameLink").click()
            browser.find_element(By.ID, "allow").click()
            print("Waiting for permission in disposable Chrome PID", chrome_pid, flush=True)
            field = wait.until(lambda d: d.find_element(By.ID, "name") if d.find_element(By.ID, "name").is_displayed() else False)
            assert field.get_attribute("value") == "QA group open"
            field.clear()
            field.send_keys("QA group renamed")
            browser.find_element(By.ID, "save").click()
            wait.until(lambda d: "Renamed to" in d.find_element(By.ID, "status").text)
            browser.get("chrome-extension://" + app + "/review.html")
            wait.until(phase)
            names = [row.text for row in browser.find_elements(By.CSS_SELECTOR, "#groups li")]
            assert sorted(names) == ["QA group closed", "QA group renamed"], report()
            print("PASS: Chrome returned the new name in the saved group list.", flush=True)
        button = browser.find_element(By.ID,"primary")
        assert button.text == "Delete all 2 groups"
        button.click()
        wait.until(phase)
        print(report(),flush=True)
        assert browser.find_element(By.ID,"heading").text == "All groups deleted"
        browser.find_element(By.ID,"refresh").click()
        wait.until(phase)
        assert browser.find_element(By.ID,"heading").text == "No saved groups", report()
        assert fixture_window in browser.window_handles
        print("PASS: open and closed groups removed, refresh empty, ungrouped fixture tab preserved.")
