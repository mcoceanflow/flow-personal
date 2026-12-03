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

    func signInIfNeeded() {
        let email = app.textFields.matching(NSPredicate(format: "placeholderValue == 'Email'")).firstMatch
        guard email.waitForExistence(timeout: 15) else { return } // already signed in
        let env = ProcessInfo.processInfo.environment
        email.tap()
        email.typeText(env["TEST_USER_EMAIL"] ?? "")
        let password = app.secureTextFields.matching(NSPredicate(format: "placeholderValue == 'Password'")).firstMatch
        password.tap()
        password.typeText(env["TEST_USER_PASSWORD"] ?? "")
        // Find "Sign in" whatever kind of element iOS reports it as; if it's hidden behind the
        // keyboard or not found, the Return key submits the form too.
        let signIn = app.descendants(matching: .any).matching(NSPredicate(format: "label == 'Sign in'")).firstMatch
        if signIn.waitForExistence(timeout: 3) && signIn.isHittable {
            signIn.tap()
        } else {
            password.typeText("\n")
        }
        if !text("Alpha").waitForExistence(timeout: 20) {
            print("SCREEN AFTER SIGN-IN:\n\(app.debugDescription)")
            shot("0-sign-in-failed")
        }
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
        let removeFirst = app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Remove'")).element(boundBy: 0)
        XCTAssertTrue(removeFirst.waitForExistence(timeout: 5), "Task sheet didn't open")
        shot("3a-task-sheet")
        let removes = app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Remove'"))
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
        let moved = app.buttons.matching(NSPredicate(format: "label == %@", firstLabel)).firstMatch
        XCTAssertGreaterThan(moved.frame.midY, firstY + 5, "The step didn't move down")
        XCTAssertNotEqual(removes.element(boundBy: 0).label, firstLabel, "The first step is still first")
    }

    /// Holding a task near the bottom edge scrolls the list.
    func test4_AutoScrollAtEdge() {
        let window = app.windows.firstMatch.frame
        let nearBottom = app.coordinate(withNormalizedOffset: .zero)
            .withOffset(CGVector(dx: window.width * 0.4, dy: window.height - 150))
        drag(text("Delta"), to: nearBottom, holdAtEnd: 3)
        sleep(1)
        shot("4-after-auto-scroll")
        XCTAssertGreaterThan(text("Delta").frame.minY, text("Filler 06").frame.minY, "Delta should have travelled down the list")
    }
}
