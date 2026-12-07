import XCTest

/// Real iPhone gestures against the installed Flow app, signed in as the test account
/// (fake tasks from e2e/seed.mjs). Screenshots go to $SHOTS_DIR for review.
final class FlowGestureTests: XCTestCase {
    let app = XCUIApplication(bundleIdentifier: "com.mcoceanflow.flow-personal")

    override func setUp() {
        continueAfterFailure = true
        app.launch()
        signInIfNeeded()
        XCTAssertTrue(text("Alpha").waitForExistence(timeout: 20), "Day list didn't load")
        // Let the app finish starting up before any gesture. Right after the list appears the
        // app is still busy, and a press-and-hold started then is taken by the list as a scroll
        // (seen Dec 7: the list's scroll bar showed and Alpha never lifted). The old 15 s wait
        // for a sign-in form that wasn't there used to hide this.
        waitUntilStill(text("Alpha"))
        sleep(5)
    }

    // MARK: helpers

    /// A row or label by its visible text. Tappable rows fold their text into one label, e.g.
    /// `Complete "Alpha", Alpha` or `Practice guitar: 0% done. Show steps, Practice guitar, ...`.
    func text(_ label: String) -> XCUIElement {
        let p = NSPredicate(
            format: "label == %@ OR label ENDSWITH %@ OR label CONTAINS %@",
            label, ", \(label)", ", \(label), ")
        return app.descendants(matching: .any).matching(p).firstMatch
    }

    func shot(_ name: String) {
        let png = XCUIScreen.main.screenshot().pngRepresentation
        if let dir = ProcessInfo.processInfo.environment["SHOTS_DIR"] {
            try? png.write(to: URL(fileURLWithPath: dir).appendingPathComponent("\(name).png"))
        }
        let attachment = XCTAttachment(data: png, uniformTypeIdentifier: "public.png")
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
    }

    /// Type into a field and check it took; the simulator can drop keys when busy.
    func type(_ value: String, into field: XCUIElement, secure: Bool = false) {
        for _ in 0..<3 {
            field.tap()
            if let current = field.value as? String, !current.isEmpty, current != field.placeholderValue {
                field.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: current.count + 2))
            }
            for chunk in value.chunked(into: 6) {
                field.typeText(chunk)
                usleep(150_000)
            }
            if secure { return } // can't read back a password field
            if (field.value as? String) == value { return }
        }
    }

    /// Waits until `element` stays in the same place for a second (the list has finished loading).
    func waitUntilStill(_ element: XCUIElement, timeout: TimeInterval = 10) {
        let deadline = Date().addingTimeInterval(timeout)
        var last = element.frame
        var stillSince = Date()
        while Date() < deadline {
            usleep(250_000)
            let now = element.frame
            if now != last { last = now; stillSince = Date() }
            else if Date().timeIntervalSince(stillSince) >= 1 { return }
        }
        print("\(element) kept moving for \(Int(timeout))s")
    }

    /// The scrolling day list (the scroll view holding `row`).
    func list(holding row: String) -> XCUIElement {
        app.scrollViews.containing(NSPredicate(format: "label CONTAINS %@", row)).firstMatch
    }

    func signInIfNeeded() {
        let email = app.textFields.matching(NSPredicate(format: "placeholderValue == 'Email'")).firstMatch
        // Whichever shows first: the day list (already signed in) or the sign-in form.
        let deadline = Date().addingTimeInterval(20)
        while Date() < deadline && !email.exists && !text("Alpha").exists { usleep(250_000) }
        guard email.exists else { return } // already signed in
        let env = ProcessInfo.processInfo.environment
        let password = app.secureTextFields.matching(NSPredicate(format: "placeholderValue == 'Password'")).firstMatch
        for attempt in 1...3 {
            type(env["TEST_USER_EMAIL"] ?? "", into: email)
            type(env["TEST_USER_PASSWORD"] ?? "", into: password, secure: true)
            // "Sign in" can be any kind of element; the Return key submits the form too.
            let signIn = app.descendants(matching: .any).matching(NSPredicate(format: "label == 'Sign in'")).firstMatch
            if signIn.waitForExistence(timeout: 3) && signIn.isHittable { signIn.tap() } else { password.typeText("\n") }
            // Signing in takes a few seconds; then the first load can take over 20 s on a slow
            // runner (Dec 7), so wait for the form to go, then patiently for the list.
            let formGone = Date().addingTimeInterval(15)
            while Date() < formGone && email.exists && !text("Alpha").exists { usleep(500_000) }
            if !email.exists && text("Alpha").waitForExistence(timeout: 60) { return }
            if text("Alpha").exists { return }
            print("Sign-in attempt \(attempt) didn't reach the day list")
            shot("0-sign-in-attempt-\(attempt)")
            if !email.exists { break } // signed in but the list never came: retyping won't help
        }
        print("SCREEN AFTER SIGN-IN:\n\(app.debugDescription)")
    }

    /// Press and hold `element` for `hold` seconds, then drag slowly to `target` and hold there.
    func drag(_ element: XCUIElement, to target: XCUICoordinate, hold: TimeInterval = 0.8, holdAtEnd: TimeInterval = 0.4) {
        let start = element.coordinate(withNormalizedOffset: CGVector(dx: 0.3, dy: 0.5))
        start.press(forDuration: hold, thenDragTo: target, withVelocity: .slow, thenHoldForDuration: holdAtEnd)
    }

    func point(of element: XCUIElement, dy: CGFloat = 0.5) -> XCUICoordinate {
        element.coordinate(withNormalizedOffset: CGVector(dx: 0.3, dy: dy))
    }

    // MARK: tests

    /// Day list: hold a task and drag it down past two others.
    func test1_DragTaskOnDayList() {
        shot("1a-day-list")
        drag(text("Alpha"), to: point(of: text("Charlie"), dy: 0.9))
        sleep(1)
        shot("1b-after-dragging-alpha")
        XCTAssertGreaterThan(text("Alpha").frame.minY, text("Bravo").frame.minY, "Alpha should now be below Bravo")
    }

    /// Steps under an opened parent on the day list.
    func test2_DragStepOnDayList() {
        text("Practice guitar").tap()
        XCTAssertTrue(text("Scales").waitForExistence(timeout: 5))
        shot("2a-steps-open")
        drag(text("Scales"), to: point(of: text("Warm-up"), dy: 0.9))
        sleep(1)
        shot("2b-after-dragging-step")
        XCTAssertGreaterThan(text("Scales").frame.minY, text("Equinox").frame.minY, "Scales should now be below Equinox")
        text("Practice guitar").tap() // close again
    }

    /// Steps on the task sheet: dragging down must move the step, not pull the sheet closed.
    func test3_DragStepOnTaskSheet() {
        text("Practice guitar").tap()
        text("Edit task & steps").tap()
        let removes = app.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH 'Remove'"))
        let removeFirst = removes.element(boundBy: 0)
        XCTAssertTrue(removeFirst.waitForExistence(timeout: 5), "Task sheet didn't open")
        shot("3a-task-sheet")
        let first = removes.element(boundBy: 0)
        let last = removes.element(boundBy: removes.count - 1)
        let firstLabel = first.label
        let firstY = first.frame.midY
        // Hold the step's title (left of its remove button) and drag it onto the last step.
        let start = app.coordinate(withNormalizedOffset: .zero)
            .withOffset(CGVector(dx: app.frame.width * 0.4, dy: first.frame.midY))
        let end = app.coordinate(withNormalizedOffset: .zero)
            .withOffset(CGVector(dx: app.frame.width * 0.4, dy: last.frame.midY + 10))
        start.press(forDuration: 0.8, thenDragTo: end, withVelocity: .slow, thenHoldForDuration: 0.4)
        sleep(1)
        shot("3b-after-dragging-step-on-sheet")
        XCTAssertTrue(text("Done").exists, "The sheet closed instead of moving the step")
        let moved = app.descendants(matching: .any).matching(NSPredicate(format: "label == %@", firstLabel)).firstMatch
        XCTAssertGreaterThan(moved.frame.midY, firstY + 5, "The step didn't move down")
        XCTAssertNotEqual(removes.element(boundBy: 0).label, firstLabel, "The first step is still first")
    }

    /// Holding a task near the bottom edge scrolls the list.
    func test4_AutoScrollAtEdge() {
        let delta = text("Delta")
        let filler = text("Filler 06")
        let days = list(holding: "Delta")
        XCTAssertTrue(days.exists, "Couldn't find the day list")
        waitUntilStill(delta)
        shot("4a-before-auto-scroll")
        // Aim inside the list's own bottom edge zone (80 pt), wherever the list ends on this
        // simulator, so the finger is never on the "Add a task" bar below it.
        let edge = days.frame.maxY - 30
        let nearBottom = app.coordinate(withNormalizedOffset: .zero)
            .withOffset(CGVector(dx: days.frame.midX, dy: edge))
        let fillerBefore = filler.frame.minY
        print("List \(days.frame), Delta at \(delta.frame.minY), Filler 06 at \(fillerBefore), finger to \(edge)")
        drag(delta, to: nearBottom, holdAtEnd: 3)
        sleep(1)
        shot("4b-after-auto-scroll")
        XCTAssertLessThan(filler.frame.minY, fillerBefore - 100, "The list didn't scroll while holding at the bottom edge")
        XCTAssertGreaterThan(delta.frame.minY, filler.frame.minY, "Delta should have travelled down the list")
    }
}

extension String {
    func chunked(into size: Int) -> [String] {
        stride(from: 0, to: count, by: size).map { i in
            let start = index(startIndex, offsetBy: i)
            return String(self[start..<(index(start, offsetBy: size, limitedBy: endIndex) ?? endIndex)])
        }
    }
}
