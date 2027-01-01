using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Automation;

namespace TabSweep {
    sealed class ReviewWindow : IDisposable {
        [StructLayout(LayoutKind.Sequential)] struct Point { public int X, Y; }
        [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
        [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr hwnd, uint flags);
        [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd, out int pid);
        [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(Point point);
        [DllImport("user32.dll")] static extern bool GetCursorPos(out Point point);
        [DllImport("user32.dll")] static extern bool SetCursorPos(int x, int y);
        [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetWindowText(IntPtr hwnd, StringBuilder text, int capacity);
        [DllImport("user32.dll")] static extern void keybd_event(byte key, byte scan, uint flags, UIntPtr extra);
        [DllImport("user32.dll")] static extern uint GetDoubleClickTime();
        [DllImport("user32.dll")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr context);

        readonly IntPtr window;
        public IntPtr Handle { get { return window; } }
        readonly AutomationElement root;
        readonly string marker;
        readonly int browserPid;
        readonly Point initialPointer;
        Point lastPointer;
        bool moved, ownsMenu;
        static readonly TreeWalker walker = TreeWalker.RawViewWalker;

        public ReviewWindow(string token, IntPtr chromeParent) {
            SetThreadDpiAwarenessContext(new IntPtr(-4));
            marker = "Tab Sweep · " + token;
            window = GetAncestor(GetForegroundWindow(), 3); // GA_ROOTOWNER
            if (window == IntPtr.Zero || (chromeParent != IntPtr.Zero && GetAncestor(chromeParent, 3) != window))
                throw new InvalidOperationException("Bring the Tab Sweep review window to the front and refresh.");
            GetWindowThreadProcessId(window, out browserPid);
            using (var browser = Process.GetProcessById(browserPid))
                if (!string.Equals(browser.ProcessName, "chrome", StringComparison.OrdinalIgnoreCase))
                    throw new InvalidOperationException("Open Tab Sweep from the Google Chrome toolbar.");
            Wait(() => IsCurrent() ? "ready" : null, "Bring the Tab Sweep review tab to the front and refresh.");
            root = AutomationElement.FromHandle(window);
            GetCursorPos(out initialPointer);
        }

        bool IsCurrent() {
            var caption = new StringBuilder(1024);
            GetWindowText(window, caption, caption.Capacity);
            return GetAncestor(GetForegroundWindow(), 3) == window &&
                   caption.ToString().StartsWith(marker, StringComparison.Ordinal);
        }
        void CheckWindow() {
            if (!IsCurrent()) throw new InvalidOperationException("The active window changed. Return to Tab Sweep and refresh.");
        }
        static T Wait<T>(Func<T> read, string failure, int timeout = 6000) where T : class {
            var result = Poll(read, timeout);
            if (result == null) throw new InvalidOperationException(failure);
            return result;
        }
        static T Poll<T>(Func<T> read, int timeout) where T : class {
            var clock = Stopwatch.StartNew();
            do {
                try { var result = read(); if (result != null) return result; }
                catch (ElementNotAvailableException) { } // Chrome rebuilds the menu between actions.
                Thread.Sleep(50);
            } while (clock.ElapsedMilliseconds < timeout);
            return null;
        }
        static IEnumerable<AutomationElement> Children(AutomationElement el) {
            for (var c = walker.GetFirstChild(el); c != null; c = walker.GetNextSibling(c)) yield return c;
        }
        // Traverse Chrome's native widgets only. Never inspect tab documents or renderer descendants.
        static IEnumerable<AutomationElement> NativeTree(AutomationElement el, int depth) {
            if (depth == 0 || el.Current.ControlType == ControlType.Document ||
                el.Current.ClassName == "Chrome_RenderWidgetHostHWND") yield break;
            yield return el;
            if (el.Current.ControlType == ControlType.Menu) yield break;
            foreach (var c in Children(el))
                foreach (var child in NativeTree(c, depth - 1)) yield return child;
        }
        IEnumerable<AutomationElement> Menus() {
            return NativeTree(root, 18).Where(e => e.Current.ControlType == ControlType.Menu && e.Current.ClassName == "SubmenuView");
        }
        static bool Named(AutomationElement el, ControlType type, string name) {
            return el.Current.ControlType == type && string.Equals(el.Current.Name, name, StringComparison.Ordinal);
        }
        void Hover(AutomationElement item) {
            CheckWindow();
            var rect = item.Current.BoundingRectangle;
            if (rect.IsEmpty) throw new InvalidOperationException("The requested Chrome menu item is not visible.");
            var point = new Point { X = (int)(rect.Left + rect.Width / 2), Y = (int)(rect.Top + rect.Height / 2) };
            int pid;
            GetWindowThreadProcessId(WindowFromPoint(point), out pid);
            if (pid != browserPid || !SetCursorPos(point.X, point.Y))
                throw new InvalidOperationException("Keep the Chrome menu visible while Tab Sweep is running.");
            moved = true;
            lastPointer = point;
        }
        public List<AutomationElement> OpenList() {
            CheckWindow();
            if (Menus().Any()) throw new InvalidOperationException("Close the open Chrome menu and refresh.");
            var menu = OpenGroupMenu();
            var items = Children(menu).ToList();
            if (items.Count == 0 || !IsCreate(items[0])) throw new InvalidOperationException("Chrome's saved group menu changed. Refresh to try again.");
            var rows = new List<AutomationElement>();
            foreach (var item in items.Skip(1)) {
                if (item.Current.ControlType == ControlType.Separator) continue;
                object pattern;
                if (item.Current.ControlType != ControlType.MenuItem || !item.TryGetCurrentPattern(ExpandCollapsePattern.Pattern, out pattern))
                    throw new InvalidOperationException("Chrome returned an unfamiliar saved group. Refresh to review the list.");
                rows.Add(item);
            }
            return rows;
        }
        AutomationElement OpenGroupMenu() {
            // Closing a group can rebuild the toolbar and dismiss a menu during its opening animation.
            // Retry only navigation. A delete command is never replayed.
            for (int attempt = 0; attempt < 3; attempt++) {
                CheckWindow();
                var button = NativeTree(root, 17).FirstOrDefault(e => e.Current.ClassName == "BrowserAppMenuButton");
                if (button == null) throw new InvalidOperationException("Chrome's toolbar menu is unavailable.");
                Hover(button);
                ((ExpandCollapsePattern)button.GetCurrentPattern(ExpandCollapsePattern.Pattern)).Expand();
                ownsMenu = true;
                var entry = Poll(() => Menus().SelectMany(Children).FirstOrDefault(e => Named(e, ControlType.MenuItem, "Tab groups")), 1800);
                if (entry != null) {
                    Hover(entry);
                    var menu = Poll(() => Menus().FirstOrDefault(e => Named(e, ControlType.Menu, "Tab groups") &&
                        Children(e).Any(IsCreate)), 1800);
                    if (menu != null) return menu;
                }
                DismissMenu();
            }
            throw new InvalidOperationException("Could not read Chrome's Tab groups menu. Use English menus and keep the review window in front.");
        }
        static bool IsCreate(AutomationElement e) {
            return e.Current.ControlType == ControlType.MenuItem && e.Current.Name.StartsWith("Create new tab group", StringComparison.Ordinal);
        }
        AutomationElement DeleteCommand(string name) {
            foreach (var menu in Menus().Where(e => Named(e, ControlType.Menu, name))) {
                var items = Children(menu).ToList();
                int split = items.FindIndex(e => e.Current.ControlType == ControlType.Separator);
                if (split < 0 || !items.Skip(split + 1).Any(e => Named(e, ControlType.MenuItem, "Tabs in group"))) continue;
                return items.Take(split).SingleOrDefault(e => Named(e, ControlType.MenuItem, "Delete group"));
            }
            return null;
        }
        void Invoke(AutomationElement item) {
            CheckWindow();
            ((InvokePattern)item.GetCurrentPattern(InvokePattern.Pattern)).Invoke();
        }
        public void Remove(AutomationElement row) {
            string name = row.Current.Name;
            Hover(row);
            var command = Wait(() => DeleteCommand(name), "Chrome did not offer Delete group for this group. Check its sharing options.");
            Invoke(command);
            Wait(() => !Menus().Any() ? "closed" : null, "Chrome's menu stayed open. Refresh before trying again.");
            ownsMenu = false;
            // Only accept Chrome's native single-group delete confirmation in the reviewed window.
            var dialog = Poll(FindDeleteDialog, 750);
            if (dialog != null) Confirm();
        }
        void Confirm() {
            // Chrome silently drops a press on a dialog that appeared less than one double-click interval ago
            // (InputEventActivationProtector), and can restart that interval when another window moves or closes.
            // Wait it out, and press again only if the same dialog is still open well after the last press.
            int guard = (int)GetDoubleClickTime() + 150;
            for (int attempt = 0; attempt < 3; attempt++) {
                Thread.Sleep(guard);
                var dialog = Poll(FindDeleteDialog, 200);
                if (dialog == null) return; // Already answered. The caller checks what was deleted.
                var confirm = NativeTree(dialog, 10).SingleOrDefault(e => Named(e, ControlType.Button, "Delete group"));
                if (confirm == null) break;
                Wait(() => confirm.Current.IsEnabled ? confirm : null, "Chrome's confirmation is waiting for input.");
                Invoke(confirm);
                if (Poll(() => FindDeleteDialog() == null ? "closed" : null, 2000) != null) return;
            }
            throw new InvalidOperationException("Finish Chrome's confirmation, then refresh.");
        }
        AutomationElement FindDeleteDialog() {
            return NativeTree(root, 12).FirstOrDefault(e => e.Current.ClassName == "RootView" && e.Current.Name == "Delete tab group?" &&
                (e.Current.ControlType == ControlType.Window || e.Current.ControlType == ControlType.Pane || e.Current.ControlType == ControlType.Group));
        }
        void DismissMenu() {
            if (!ownsMenu || !IsCurrent()) return;
            for (int i = 0; i < 4 && Menus().Any(); i++) {
                CheckWindow();
                // Chrome runs a native menu loop. Deliver Escape through the keyboard queue.
                keybd_event(0x1B, 0, 0, UIntPtr.Zero);
                keybd_event(0x1B, 0, 2, UIntPtr.Zero);
                Thread.Sleep(100);
            }
            if (Menus().Any()) throw new InvalidOperationException("Close Chrome's menu and refresh to review the groups.");
            ownsMenu = false;
        }
        public void Dispose() {
            try { DismissMenu(); }
            catch (ElementNotAvailableException) { }
            Point current;
            if (moved && GetCursorPos(out current) && current.X == lastPointer.X && current.Y == lastPointer.Y)
                SetCursorPos(initialPointer.X, initialPointer.Y);
        }
    }

    static class Program {
        static readonly JavaScriptSerializer json = new JavaScriptSerializer();
        const string StoreOrigin = "chrome-extension://akmhckjnngnifamllnccppgceofgamlk/";
        const string UnpackedOrigin = "chrome-extension://kekjkidofljffdgdlgcandjlidbhhoog/";
        static string ReadString(Dictionary<string, object> message, string key) {
            object value;
            return message.TryGetValue(key, out value) ? value as string : null;
        }
        static void Send(BinaryWriter output, object message) {
            byte[] bytes = Encoding.UTF8.GetBytes(json.Serialize(message));
            if (bytes.Length >= 1048576) throw new InvalidOperationException("This list exceeds Chrome's message size limit.");
            output.Write(bytes.Length); output.Write(bytes); output.Flush();
        }
        static List<string> Names(List<AutomationElement> rows) { return rows.Select(e => e.Current.Name).ToList(); }
        static bool Match(List<string> a, List<string> b) {
            return a.OrderBy(s => s, StringComparer.Ordinal).SequenceEqual(b.OrderBy(s => s, StringComparer.Ordinal), StringComparer.Ordinal);
        }

        [MTAThread] static void Main(string[] args) {
            if (args.Length < 1 || (args[0] != StoreOrigin && args[0] != UnpackedOrigin)) return;
            var parent = IntPtr.Zero;
            const string arg = "--parent-window=";
            foreach (string value in args.Skip(1)) {
                if (!value.StartsWith(arg, StringComparison.Ordinal)) continue;
                long hwnd;
                if (!long.TryParse(value.Substring(arg.Length), out hwnd)) return;
                parent = new IntPtr(hwnd);
            }
            List<string> preview = null;
            string previewToken = null;
            IntPtr previewWindow = IntPtr.Zero;
            using (var input = new BinaryReader(Console.OpenStandardInput()))
            using (var output = new BinaryWriter(Console.OpenStandardOutput())) {
                while (true) {
                    int verified = 0;
                    try {
                        int size = input.ReadInt32();
                        if (size <= 0 || size >= 65536) return;
                        var bytes = input.ReadBytes(size);
                        if (bytes.Length != size) return;
                        var request = json.Deserialize<Dictionary<string, object>>(Encoding.UTF8.GetString(bytes));
                        var token = ReadString(request, "token");
                        Guid id;
                        if (!Guid.TryParseExact(token, "D", out id)) throw new InvalidOperationException("Missing review window.");
                        var action = ReadString(request, "action");
                        if (action != "scan" && action != "deleteAll") throw new InvalidOperationException("Unknown action.");
                        if (action == "deleteAll" && (preview == null || previewToken != token))
                            throw new InvalidOperationException("Refresh the list before deleting groups.");
                        var expected = preview;
                        preview = null; previewToken = null;
                        using (var browser = new ReviewWindow(token, parent)) {
                            if (action == "deleteAll" && previewWindow != browser.Handle)
                                throw new InvalidOperationException("The review window changed. Refresh before deleting groups.");
                            var rows = browser.OpenList();
                            var names = Names(rows);
                            if (action == "scan") {
                                preview = names; previewToken = token; previewWindow = browser.Handle;
                            } else {
                                if (!Match(names, expected)) throw new InvalidOperationException("Your groups changed. Refresh and review the new list.");
                                while (rows.Count > 0) {
                                    string name = rows[0].Current.Name;
                                    browser.Remove(rows[0]);
                                    expected.Remove(name);
                                    rows = browser.OpenList();
                                    if (!Match(Names(rows), expected)) throw new InvalidOperationException("Chrome's list changed. Refresh to review what remains.");
                                    Send(output, new { type = "progress", count = ++verified });
                                }
                            }
                        }
                        if (action == "scan") Send(output, new { type = "list", groups = preview });
                        else Send(output, new { type = "done", count = verified });
                    } catch (EndOfStreamException) { return; }
                    catch (IOException) { return; }
                    catch (Exception error) {
                        preview = null; previewToken = null;
                        Send(output, new { type = "error", message = error.Message, verified = verified });
                    }
                }
            }
        }
    }
}
