import XCTest

/// App Review walkthrough for ProBook, recorded by record-review-video.sh (Simulator: simctl recordVideo).
/// Flow (matches the App Review notes): home screen → launch → cookie banner → browse as a guest → a salon's reviews:
///       Report one, Block a reviewer → book as a guest (no account, just name + phone) at the test salon
///       → My Bookings → cancel it → sign in with the demo client account → sign out → create an account
///       → Profile → Delete account → back to the logged-out app.
/// Booking uses "ProBook Test Salon (App Review)" (release/probook-test-salon.env); sample listings refuse bookings.
final class ReviewRecordingTests: XCTestCase {
    let env = ProcessInfo.processInfo.environment
    lazy var bundleId = env["APP_BUNDLE_ID"] ?? "app.probooking.mobile"
    lazy var appName = env["APP_NAME"] ?? "ProBook"
    lazy var app = XCUIApplication(bundleIdentifier: bundleId)
    let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")
    let testSalon = "ProBook Test Salon"
    let sampleSalon = "Velvet Nail Lounge"   // sample listing with sample reviews

    override func setUpWithError() throws {
        continueAfterFailure = true // a missed tap should not stop the recording
    }

    // MARK: - helpers
    func pause(_ s: Double = 1.0) { RunLoop.current.run(until: Date().addingTimeInterval(s)) }
    var t0 = Date()
    func log(_ s: String) { XCTContext.runActivity(named: "\(Int(Date().timeIntervalSince(t0)))s \(s)") { _ in } }
    /// Screenshot + accessibility tree in the result bundle, so a failed run shows where the flow diverged.
    func checkpoint(_ name: String, tree: Bool = false) {
        XCTContext.runActivity(named: "checkpoint: \(name)") { activity in
            let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
            shot.name = name; shot.lifetime = .keepAlways; activity.add(shot)
            if tree {
                let dump = XCTAttachment(string: app.debugDescription)
                dump.name = "\(name).tree.txt"; dump.lifetime = .keepAlways; activity.add(dump)
            }
        }
    }
    func fail(_ what: String) { checkpoint("missing \(what)", tree: true); XCTFail("expected \(what)") }

    enum Match { case exact, prefix, contains }
    struct Hit { let label: String; let frame: CGRect; let type: XCUIElement.ElementType }
    /// Web elements from ONE accessibility snapshot (fast; per-element queries are slow in WKWebView).
    func webElements(_ types: Set<XCUIElement.ElementType> = [.button, .link]) -> [Hit] {
        guard let root = try? app.webViews.firstMatch.snapshot() else { return [] }
        let screen = app.frame
        var out: [Hit] = []
        func walk(_ e: XCUIElementSnapshot) {
            if types.contains(e.elementType), !e.label.isEmpty, screen.contains(CGPoint(x: e.frame.midX, y: e.frame.midY)) {
                out.append(Hit(label: e.label, frame: e.frame, type: e.elementType))
            }
            e.children.forEach(walk)
        }
        walk(root)
        return out
    }
    func find(_ label: String, _ match: Match = .exact, types: Set<XCUIElement.ElementType> = [.button, .link],
              bottomMost: Bool = false) -> Hit? {
        let l = label.lowercased()
        let hits = webElements(types).filter {
            let x = $0.label.lowercased()
            switch match { case .exact: return x == l; case .prefix: return x.hasPrefix(l); case .contains: return x.contains(l) }
        }
        return bottomMost ? hits.max { $0.frame.minY < $1.frame.minY } : hits.first
    }
    func tap(_ frame: CGRect) { app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: frame.midX, dy: frame.midY)).tap() }
    /// Waits for an on-screen element with that label, scrolling down up to `scrolls` times, then taps it.
    @discardableResult func tapLabel(_ label: String, _ match: Match = .exact, types: Set<XCUIElement.ElementType> = [.button, .link],
                                     bottomMost: Bool = false, timeout: Double = 8, scrolls: Int = 0, required: Bool = true) -> Bool {
        let deadline = Date().addingTimeInterval(timeout)
        var swiped = 0
        repeat {
            if label != "Accept All", let banner = find("Accept All") {   // the cookie banner can appear late, over the page
                tap(banner.frame); pause(1); log("accepted cookies")
            }
            if let h = find(label, match, types: types, bottomMost: bottomMost) {
                tap(h.frame); pause(); log("tapped \(h.label)"); return true
            }
            if swiped < scrolls { app.swipeUp(); swiped += 1; pause(0.8) } else { pause(0.5) }
        } while Date() < deadline || swiped < scrolls
        if required { fail("“\(label)”") }
        return false
    }
    func exists(_ label: String, _ match: Match = .exact, types: Set<XCUIElement.ElementType> = [.button, .link]) -> Bool {
        find(label, match, types: types) != nil
    }
    func waitFor(_ label: String, _ match: Match = .exact, types: Set<XCUIElement.ElementType> = [.button, .link, .staticText],
                 timeout: Double = 10) -> Bool {
        let deadline = Date().addingTimeInterval(timeout)
        repeat { if exists(label, match, types: types) { return true }; pause(0.5) } while Date() < deadline
        return false
    }
    /// Bottom tab bar: the lowest button with that name ("Search"/"Profile" also appear elsewhere on screen).
    func tab(_ name: String) { tapLabel(name, bottomMost: true); pause(1.5) }

    /// Text field found by its placeholder (form labels are not linked to inputs in this app) — from ONE snapshot;
    /// XCUIElement `value`/`placeholderValue` queries re-resolve this heavy web view and cost 10–40 s per field.
    func fieldHit(_ placeholder: String, secure: Bool = false) -> (frame: CGRect, value: String)? {
        guard let root = try? app.webViews.firstMatch.snapshot() else { return nil }
        let type: XCUIElement.ElementType = secure ? .secureTextField : .textField
        var hit: (frame: CGRect, value: String)?
        func walk(_ e: XCUIElementSnapshot) {
            if hit != nil { return }
            if e.elementType == type, e.placeholderValue == placeholder { hit = (e.frame, (e.value as? String) ?? ""); return }
            e.children.forEach(walk)
        }
        walk(root)
        return hit
    }
    func waitField(_ placeholder: String, secure: Bool = false, timeout: Double = 6) -> (frame: CGRect, value: String)? {
        let deadline = Date().addingTimeInterval(timeout)
        repeat { if let h = fieldHit(placeholder, secure: secure) { return h }; pause(0.4) } while Date() < deadline
        return nil
    }
    func type(_ placeholder: String, _ value: String, secure: Bool = false) {
        guard let hit = waitField(placeholder, secure: secure) else { fail("field “\(placeholder)”"); return }
        func focus() { tap(hit.frame); pause(0.6) }
        focus()
        if secure {   // iOS offers strong passwords / saving — decline
            let prompt = app.buttons.matching(NSPredicate(format: "label IN %@",
                ["Choose My Own Password", "Not Now", "Use My Own Password"])).firstMatch
            if prompt.waitForExistence(timeout: 1) { prompt.tap(); pause(0.5); focus() }
        }
        var tries = 0
        while app.keyboards.count == 0 && tries < 3 { focus(); tries += 1 }
        guard app.keyboards.count > 0 else {
            XCTContext.runActivity(named: "no keyboard for \(placeholder) — is 'Connect Hardware Keyboard' off in the Simulator?") { _ in }
            return
        }
        let clear = { (n: Int) in if n > 0 { self.app.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: n + 2)); self.pause(0.3) } }
        clear(hit.value == placeholder ? 0 : hit.value.count)   // fields can be prefilled (saved guest profile)
        app.typeText(value); pause(0.4)
        func landed() -> Bool {
            for _ in 0..<4 {   // React may still be applying the input — give it a moment before retyping
                let v = fieldHit(placeholder, secure: secure)?.value ?? ""
                if secure ? v.count == value.count : v == value { return true }
                pause(0.4)
            }
            return false
        }
        if !landed() {
            clear((fieldHit(placeholder, secure: secure)?.value ?? "").count)
            for ch in value { app.typeText(String(ch)); pause(0.08) }
            pause(0.5)
            XCTContext.runActivity(named: "retyped \(placeholder) slowly — ok: \(landed())") { _ in }
        }
    }
    func dismissKeyboard() {
        let done = app.toolbars.buttons["Done"].firstMatch
        if done.exists { done.tap() } else if app.keyboards.count > 0 { app.swipeDown() }
        pause(0.5)
    }
    func scrollToTop() { for _ in 0..<3 { app.swipeDown(); pause(0.3) } }

    // MARK: - the walkthrough
    func testReviewWalkthrough() throws {
        let demoUser = env["DEMO_USER"] ?? "", demoPass = env["DEMO_PASS"] ?? ""
        XCTAssertFalse(demoUser.isEmpty, "DEMO_USER / DEMO_PASS not passed (TEST_RUNNER_DEMO_USER)")
        let stamp = Int(Date().timeIntervalSince1970) % 1_000_000
        let newEmail = "review+\(stamp)@probook-review.sample", newPass = "Review-\(stamp)-Pass!"
        let guestPhone = String(format: "+447700900%03d", stamp % 1000)
        let newPhone = String(format: "+447700901%03d", stamp % 1000)

        // 0. Begin on the home screen and launch from the icon.
        // the runner may still be installing the app (its icon shows "Installing…") — launch once so that is
        // finished before the video starts
        app.launch(); _ = app.wait(for: .runningForeground, timeout: 180); app.terminate()
        XCUIDevice.shared.press(.home); pause(1)
        let icon = springboard.icons[appName]
        _ = icon.waitForExistence(timeout: 10)
        pause(2)
        if let dir = env["MARKER_DIR"] {   // record-review-video.sh starts the video here
            try? "\(Date().timeIntervalSince1970)".write(toFile: dir + "/home", atomically: true, encoding: .utf8)
        }
        pause(1.5)
        if icon.waitForExistence(timeout: 3) && !icon.isHittable { springboard.swipeLeft(); pause(1.5) }
        if icon.exists && icon.isHittable { icon.tap() } else { app.launch() }
        _ = app.wait(for: .runningForeground, timeout: 15)
        t0 = Date()

        // 1. Cookie banner, then browse as a guest.
        if waitFor("Accept All", timeout: 15) { pause(1.5); tapLabel("Accept All") }
        guard waitFor("Find any service nearby", .prefix, timeout: 20) else { fail("discovery page"); return }
        pause(2); checkpoint("discovery")
        app.swipeUp(); pause(1.5); scrollToTop()

        // 2. A salon's reviews: Report one, Block a reviewer (user-generated content, guideline 1.2).
        let search = "Search by name or address…"
        type(search, "Velvet"); dismissKeyboard(); pause(2)
        if tapLabel(sampleSalon, .contains, types: [.staticText, .image], timeout: 10) {
            pause(2.5); 
            if tapLabel("Report", scrolls: 6) {
                pause(1.5); checkpoint("report reasons")
                tapLabel("Offensive or abusive"); pause(2.5)
                
            }
            if tapLabel("Block", timeout: 4, scrolls: 2) {
                pause(1.5); 
                tapLabel("Block", bottomMost: true); pause(2.5)   // the confirm button sits below the review's link
                
            }
            scrollToTop(); tapLabel("Go back"); pause(1.5)
        }

        // 3. Book as a guest at the test salon: service → professional → date → time → name + phone.
        if waitField(search) != nil {
            tapLabel("Clear search", timeout: 2, required: false)
            type(search, "ProBook Test"); dismissKeyboard(); pause(2)
        }
        guard tapLabel(testSalon, .contains, types: [.staticText, .image], timeout: 10) else { return }
        pause(2.5); checkpoint("test salon")
        tapLabel("Book Appointment", scrolls: 2); pause(2)
        tapLabel("Gel Manicure", .contains); pause(1.5)                 // step 1: service
        if exists("Any") { pause(1); tapLabel("Any") }                  // step 2: any professional
        pause(1.5); 
        // step 3: first bookable day (tomorrow or later); move to next month when needed
        let cal = Calendar.current
        var day = cal.date(byAdding: .day, value: 1, to: Date())!
        if cal.component(.month, from: day) != cal.component(.month, from: Date()) { tapLabel("›"); pause(1) }
        var picked = false
        for _ in 0..<10 where !picked {
            let n = String(cal.component(.day, from: day))
            if let h = webElements([.button]).first(where: { $0.label == n }) {
                tap(h.frame); pause(1.5)
                picked = waitFor("Select a Time", timeout: 4)
            }
            day = cal.date(byAdding: .day, value: 1, to: day)!
        }
        if !picked { fail("a bookable date") }
        
        // step 4: first time slot ("10:00 …")
        if let slot = webElements([.button]).first(where: { $0.label.range(of: #"^\d{2}:\d{2}"#, options: .regularExpression) != nil }) {
            pause(1); tap(slot.frame); pause(2)
        } else { fail("time slot") }
        // step 5: guest details
        type("+44 7911 123456", guestPhone)
        type("Jane Smith", "Review Guest")
        dismissKeyboard(); pause(1)
        checkpoint("guest details")
        tapLabel("Confirm Booking", scrolls: 2)
        if !waitFor("My Bookings", .prefix, timeout: 20) { fail("profile after booking") }
        pause(3); checkpoint("booked")

        // 4. My Bookings → cancel the booking (keeps the test salon's calendar free).
        tapLabel("My Bookings", .prefix); pause(2.5)
        
        if tapLabel("Cancel booking", scrolls: 2) {
            pause(1.5); tapLabel("Yes, cancel"); pause(2.5)
            
        }
        tapLabel("Go back", required: false); pause(1.5)

        // 5. Sign in with the demo client account, look around, sign out.
        if !exists("Sign In") { tab("Profile") }
        tapLabel("Sign In", .exact); pause(2)
        type("you@example.com or +1 555 000", demoUser)
        type("••••••••", demoPass, secure: true)
        dismissKeyboard()
        tapLabel("Sign in", bottomMost: true)                            // the submit button (also a tab + title)
        if !waitFor("Sign Out", timeout: 20) && !waitFor("My Bookings", .prefix, timeout: 5) { fail("signed-in profile") }
        pause(3); checkpoint("demo signed in")
        app.swipeUp(); pause(2)
        tapLabel("Sign Out", scrolls: 3); pause(2.5)
        

        // 6. Create an account, then delete it (Profile → Delete account). Sign Out lands on the login page.
        if exists("Continue without account") { tapLabel("Continue without account"); pause(1.5) }
        tab("Profile")
        tapLabel("Create account", scrolls: 2); pause(2)
        type("+1 (555) 000-0000", newPhone)
        type("Jane Smith", "Review Tester")
        type("you@example.com", newEmail)
        type("At least 6 characters", newPass, secure: true)
        dismissKeyboard(); pause(1)
        checkpoint("create account")
        tapLabel("Create account", bottomMost: true)
        if !waitFor("Sign Out", timeout: 20) { fail("new account profile") }
        pause(3); 
        tapLabel("Delete account", scrolls: 4); pause(2)
        
        tapLabel("Yes, delete my account"); pause(4)
        if !waitFor("Find any service nearby", .prefix, timeout: 20) { fail("logged-out app after deleting the account") }
        tab("Profile"); pause(3)
        XCTAssertTrue(waitFor("Sign In", timeout: 10), "expected to be signed out after deleting the account")
        checkpoint("account deleted")
    }
}
