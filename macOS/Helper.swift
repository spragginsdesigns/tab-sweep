import AppKit
import ApplicationServices
import Foundation

// Chrome native messaging uses length-prefixed UTF-8 JSON on stdin/stdout.
typealias Message = [String: Any]
struct Failure: LocalizedError {
    let message: String
    init(_ message: String) { self.message = message }
    var errorDescription: String? { message }
}
func receiveBytes(_ count: Int) throws -> Data {
    var data = Data()
    while data.count < count {
        let next = FileHandle.standardInput.readData(ofLength: count - data.count)
        if next.isEmpty { throw Failure("Disconnected") }
        data.append(next)
    }
    return data
}
func receive() throws -> Message {
    let size = try receiveBytes(4).withUnsafeBytes { $0.loadUnaligned(as: UInt32.self).littleEndian }
    guard size > 0 && size < 65536 else { throw Failure("Invalid request") }
    let object = try JSONSerialization.jsonObject(with: receiveBytes(Int(size)))
    guard let request = object as? Message else { throw Failure("Invalid request") }
    return request
}
func send(_ message: Message) throws {
    let bytes = try JSONSerialization.data(withJSONObject: message)
    guard bytes.count < 1_048_576 else { throw Failure("This list exceeds Chrome’s message size limit.") }
    var length = UInt32(bytes.count).littleEndian
    var frame = withUnsafeBytes(of: &length) { Data($0) }
    frame.append(bytes)
    try FileHandle.standardOutput.write(contentsOf: frame)
}

typealias Element = AXUIElement
func value(_ element: Element, _ name: String) -> CFTypeRef? {
    var result: CFTypeRef?
    guard AXUIElementCopyAttributeValue(element, name as CFString, &result) == .success else { return nil }
    return result
}
func field(_ e: Element, _ name: String) -> String { value(e,name) as? String ?? "" }
func role(_ e: Element) -> String { field(e, "AXRole") }
func title(_ e: Element) -> String { field(e, "AXTitle") }
func children(_ e: Element) -> [Element] { value(e, "AXChildren") as? [Element] ?? [] }
func first(_ root: Element, depth: Int = 16, _ test: (Element) -> Bool) -> Element? {
    let r = role(root)
    // Page contents and the global menu bar are outside the helper's scope.
    if ["AXWebArea","AXMenuBar"].contains(r) { return nil }
    if test(root) { return root }
    if depth > 0 {
        for child in children(root) {
            if let found = first(child, depth: depth - 1, test) { return found }
        }
    }
    return nil
}
func until<T>(_ seconds: Double = 2.5, _ block: () throws -> T?) rethrows -> T? {
    let deadline = ProcessInfo.processInfo.systemUptime + seconds
    repeat {
        if let result = try block() { return result }
        Thread.sleep(forTimeInterval: 0.045)
    } while ProcessInfo.processInfo.systemUptime < deadline
    return nil
}
func press(_ element: Element) throws {
    let result = AXUIElementPerformAction(element, kAXPressAction as CFString)
    guard result == .success else { throw Failure("Chrome dismissed a menu. Refresh the list and try again.") }
}
func equal(_ a: String, _ b: String) -> Bool { a.caseInsensitiveCompare(b) == .orderedSame }
func namesMatch(_ a: [String], _ b: [String]) -> Bool { a.sorted() == b.sorted() }

final class ChromeMenu {
    let app: Element
    let pid: pid_t
    let marker: String
    let window: Element
    var ownsMenu = false
    init(token: String) throws {
        guard UUID(uuidString: token) != nil else { throw Failure("Invalid review window.") }
        guard AXIsProcessTrusted() else { throw Failure("accessibility") }
        // The messaging host is launched by the requesting Chrome process.
        // Chrome may insert its own launcher between the browser and this host.
        var parent = getppid()
        var chrome: NSRunningApplication?
        for _ in 0..<8 where parent > 1 {
            if let app = NSRunningApplication(processIdentifier: parent),
               ["com.google.chrome","com.google.chrome.for.testing"].contains(app.bundleIdentifier?.lowercased() ?? "") {
                chrome = app
                break
            }
            var info = proc_bsdinfo()
            let size = Int32(MemoryLayout<proc_bsdinfo>.size)
            guard proc_pidinfo(parent, PROC_PIDTBSDINFO, 0, &info, size) == size else { break }
            parent = pid_t(info.pbi_ppid)
        }
        guard let chrome else { throw Failure("Open Tab Sweep from the Google Chrome toolbar.") }
        self.pid = chrome.processIdentifier
        self.app = AXUIElementCreateApplication(chrome.processIdentifier)
        AXUIElementSetMessagingTimeout(self.app, 1.2)
        self.marker = "Tab Sweep · " + token
        let name = self.marker
        let app = self.app
        guard let win: Element = until(2, {
            guard let front = value(app, "AXMainWindow"), CFGetTypeID(front) == AXUIElementGetTypeID() else { return nil }
            let el = front as! Element
            return title(el).hasPrefix(name) ? el : nil
        }) else { throw Failure("Bring the Tab Sweep tab to the front, then refresh.") }
        window = win
    }

    func checkWindow() throws {
        guard title(window).hasPrefix(marker),
              let main = value(app, "AXMainWindow"), CFEqual(main, window),
              NSWorkspace.shared.frontmostApplication?.processIdentifier == pid else {
            throw Failure("The active window changed. Return to Tab Sweep and refresh.")
        }
    }
    // Chrome's Views menus are separate AX windows. Only read their root menu.
    func menus() -> [Element] {
        let windows = value(app, "AXWindows") as? [Element] ?? []
        return windows.filter { field($0, "AXSubrole") == "AXUnknown" }
            .compactMap { first($0, depth: 4) { role($0) == "AXMenu" } }
    }
    func escape() {
        for down in [true, false] {
            CGEvent(keyboardEventSource: nil, virtualKey: 53, keyDown: down)?.postToPid(pid)
        }
    }
    func dismiss() {
        guard ownsMenu, (try? checkWindow()) != nil else { return }
        for _ in 0..<4 {
            if menus().isEmpty { break }
            escape()
            Thread.sleep(forTimeInterval: 0.22)
        }
        if menus().isEmpty { Thread.sleep(forTimeInterval: 0.18) }
        ownsMenu = false
    }
    func groupMenu() throws -> Element {
        try checkWindow()
        guard first(window, depth: 3, {role($0) == "AXSheet"}) == nil else {
            throw Failure("Finish the open Chrome dialog, then refresh Tab Sweep.")
        }
        guard menus().isEmpty else { throw Failure("Close the open Chrome menu, then refresh.") }
        guard let toolbar = first(window, depth: 11, { role($0) == "AXToolbar" }),
              let button = children(toolbar).last(where: { e in
                  guard role(e) == "AXPopUpButton" else { return false }
                  let label = (title(e) + " " + field(e,"AXHelp")).lowercased()
                  return label.contains("chrome") || label.contains("chromium")
              }) else { throw Failure("Chrome’s toolbar menu is unavailable. Open Tab Sweep in a regular Chrome window.") }
        try press(button)
        ownsMenu = true
        guard let entry: Element = until(2, {
            for menu in menus() {
                if let tabGroups = children(menu).first(where: {role($0) == "AXMenuItem" && equal(title($0),"Tab groups")}) { return tabGroups }
            }
            return nil
        }) else { throw Failure("Couldn’t find Tab groups in Chrome’s menu. This version supports Chrome’s English menus.") }
        try checkWindow()
        try press(entry)
        guard let list: Element = until(2, {
            menus().first { menu in
                equal(title(menu), "Tab groups") && children(menu).contains {
                    title($0).lowercased().hasPrefix("create new tab group")
                }
            }
        }) else { throw Failure("Chrome’s saved group list didn’t open. Refresh to try again.") }
        return list
    }
    func rows(in menu: Element) throws -> [(String, Element)] {
        // The create command is first. Every saved group has its own submenu,
        // even for duplicate group names and names that look like menu commands.
        let items = children(menu)
        guard let header = items.first, title(header).lowercased().hasPrefix("create new tab group") else {
            throw Failure("Chrome’s saved group menu changed. Refresh to reload it.")
        }
        var result: [(String, Element)] = []
        for item in items.dropFirst() {
            let name = title(item)
            if name.isEmpty && children(item).isEmpty { continue } // separator
            guard role(item) == "AXMenuItem", children(item).contains(where: {role($0) == "AXMenu"}) else {
                throw Failure("Chrome returned an unfamiliar group menu. No further groups were deleted.")
            }
            result.append((name,item))
        }
        return result
    }
    func remove(_ row: (String,Element)) throws {
        try checkWindow()
        try press(row.1)
        guard let command: Element = until(2, {
            for menu in menus() where title(menu) == row.0 {
                let items = children(menu)
                guard let separator = items.firstIndex(where: {title($0).isEmpty}),
                      items.dropFirst(separator).contains(where: {equal(title($0),"Tabs in group")}) else { continue }
                return items.prefix(separator).first {role($0) == "AXMenuItem" && equal(title($0),"Delete group")}
            }
            return nil
        }) else { throw Failure("Chrome didn’t offer Delete group for “" + row.0 + "”. Check its sharing options in Chrome.") }
        try checkWindow()
        try press(command)
        guard until(3, {menus().isEmpty ? true : nil}) == true else { throw Failure("Chrome’s menu stayed open. Refresh to check which groups remain.") }
        ownsMenu = false
        // Accept only the single-group deletion sheet attached to this window.
        // Leave before-unload, collaboration, and other dialogs to their owner.
        let dialog: Element? = until(0.65) {
            first(window, depth: 3) { e in
                let r = role(e)
                return (r == "AXSheet" || field(e,"AXSubrole") == "AXApplicationAlertDialog") &&
                       equal(title(e),"Delete tab group?")
            }
        }
        if let dialog {
            guard let confirm = first(dialog, { role($0) == "AXButton" && equal(title($0),"Delete group") }) else {
                throw Failure("Finish Chrome’s confirmation, then refresh the list.")
            }
            Thread.sleep(forTimeInterval: 0.7) // Let Chrome finish presenting the sheet.
            try checkWindow()
            try press(confirm)
            guard until(4, {first(window, depth: 3, {equal(title($0), "Delete tab group?")}) == nil ? true : nil}) == true else {
                throw Failure("Chrome is waiting for confirmation. Finish the dialog and refresh.")
            }
        }
    }
}

func run() throws {
    let caller = CommandLine.arguments.dropFirst().first
    guard let caller, let origins = Bundle.main.object(forInfoDictionaryKey: "TabSweepAllowedOrigins") as? [String],
          origins.contains(caller) else {
        if caller == "--permission" {
            let options = ["AXTrustedCheckOptionPrompt": true] as CFDictionary
            print(AXIsProcessTrustedWithOptions(options) ? "Accessibility is enabled." : "Enable Tab Sweep Helper in System Settings → Privacy & Security → Accessibility.")
        }
        return
    }
    var preview: [String]?
    var previewToken: String?
    while true {
        let request = try receive()
        var verified = 0
        do {
            guard let token = request["token"] as? String else { throw Failure("Missing review window.") }
            let browser = try ChromeMenu(token: token)
            defer { browser.dismiss() }
            switch request["action"] as? String {
            case "scan":
                preview = nil
                let list = try browser.rows(in: browser.groupMenu()).map(\.0)
                preview = list
                previewToken = token
                browser.dismiss()
                try send(["type":"list", "groups":list])
            case "deleteAll":
                guard let original = preview, previewToken == token else { throw Failure("Refresh the list before deleting groups.") }
                preview = nil // one confirmation consumes exactly one preview
                var expected = original
                var menu = try browser.groupMenu()
                var rows = try browser.rows(in: menu)
                guard namesMatch(rows.map(\.0), expected) else { throw Failure("Your groups changed. Refresh and review the new list.") }
                while let next = rows.first {
                    try browser.remove(next)
                    expected.remove(at: expected.firstIndex(of: next.0)!)
                    // Reopen the saved list to verify the exact one-entry change.
                    menu = try browser.groupMenu()
                    rows = try browser.rows(in: menu)
                    guard namesMatch(rows.map(\.0), expected) else { throw Failure("Chrome’s list changed during deletion. Refresh to review what remains.") }
                    verified += 1
                    try send(["type":"progress","count":verified])
                }
                browser.dismiss()
                try send(["type":"done","count":verified])
            default: throw Failure("Unknown action.")
            }
        } catch {
            preview = nil
            try send(["type":"error","message":error.localizedDescription,"verified":verified])
        }
    }
}
do { try run() } catch { exit(0) }
