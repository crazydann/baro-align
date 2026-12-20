"""Mobile content and list impressions with the real UI and an isolated receiver."""

from pathlib import Path
from shutil import which
import sys

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "product-standards"))
from capture import ConsentForm, MEMBER, ORIGIN, SCOPE, Receiver, until


def check(page, receiver):
    def count(section):
        return sum(p.get("section_id") == section for p in receiver.properties("content_viewed"))

    def seen(section, minimum=1):
        until(page, lambda: count(section) >= minimum, "Missing content " + section)

    def shown(action, state="enabled", screen="exercises"):
        return sum(p.get("action_id") == action and p.get("control_state") == state and
                   p.get("screen_id") == screen for p in receiver.properties("control_viewed"))

    page.goto(ORIGIN + SCOPE)
    page.evaluate("document.fonts.ready")
    if not receiver.guest:
        page.evaluate("uid => { window.__member = uid; __client.activate() }", MEMBER)
    form = ConsentForm(page)
    form.prepare()
    assert not receiver.calls
    form.finish("accept")
    seen("routine_summary")
    seen("preview_tile", 2)
    assert count("routine_details") == 0
    page.tap("#view [data-routine]")
    seen("routine_details")
    seen("routine_step", 2)
    page.locator(".steplist button").first.tap()
    seen("exercise_demo")
    page.tap("#sheet .back")
    seen("routine_details", 2)
    page.tap("#sheet [data-close]")
    page.tap("#view [data-learn]")
    seen("exercise_demo", 2)
    page.tap("#sheet .go2 .btn.big[data-learn]")
    seen("exercise_demo", 3)
    page.tap("#sheet [data-close]")

    page.tap('#tabs [data-r="exercises"]')
    seen("library_tile", 2)
    until(page, lambda: shown("data:ex") == 1, "Missing first exercise button")
    # List content still counts each slot. Buttons with one action share
    # the first visible state on this screen for the entire session.
    page.locator(".exercise-tile [data-ex]").first.evaluate("el => el.disabled = true")
    page.wait_for_timeout(150)
    before = (count("library_tile"), shown("data:ex"), shown("data:favorite"))
    total = page.locator(".exercise-tile").count()
    assert 1 < before[0] < total, "Counted off-screen items"
    page.evaluate("""() => {
        const grid = document.querySelector('#exerciseTiles')
        grid.replaceChildren(...Array.from(grid.children, item => item.cloneNode(true)))
        window.dispatchEvent(new Event('resize'))
    }""")
    page.wait_for_timeout(250)
    assert (count("library_tile"), shown("data:ex"), shown("data:favorite")) == before
    assert shown("data:ex", "disabled") == 0
    page.locator(".exercise-tile").last.scroll_into_view_if_needed()
    seen("library_tile", before[0] + 1)
    assert shown("data:ex") == 1
    page.locator(".exercise-filter").scroll_into_view_if_needed()
    page.wait_for_timeout(250)
    before = count("library_tile")
    page.locator(".exercise-filter [data-goal]").nth(1).tap()
    seen("library_tile", before + 1)
    # The item names, search input, local slots and record values are absent.
    for props in receiver.properties("content_viewed"):
        assert set(props) <= {"service", "schema_version", "display_mode", "entry_type", "screen_id",
                              "visitor_type", "identity_scope", "[Amplitude] Session Replay ID", "section_id"}

    page.tap('#tabs [data-r="stats"]')
    seen("progress_chart")
    for key in ("trend", "period", "log-date"):
        buttons = page.locator("[data-" + key + "]")
        buttons.first.evaluate("el => el.scrollIntoView({block: 'center'})")
        assert buttons.count() > 1
        until(page, lambda: shown("data:" + key, screen="stats") == 1, "Missing or repeated " + key + " buttons")
    seen("training_calendar")
    page.tap("#settingsLink")
    seen("settings_header")
    seen("audio_options")
    page.tap("#settingsPanel [data-plan]")
    seen("schedule")
    page.tap("#sheet .close")
    page.tap('#tabs [data-r="tour"]')
    seen("golfer_selection")
    page.locator('#golf [data-g="gender"]').first.tap()
    seen("tour_course")
    page.locator("#golf .gme").scroll_into_view_if_needed()
    seen("tour_profile")
    page.tap('#golf [data-g="closet"]')
    seen("outfit_preview")
    page.tap('#golf [data-g="home"]')
    page.tap('#golf [data-g="new"]')
    seen("swing_preview")
    seen("swing_gauge")
    seen("course_map")
    starts = receiver.properties("baro_tour_play_started")
    taps = [p for p in receiver.properties("control_activated") if p.get("action_id") == "tour:new"]
    assert [p.get("screen_id") for p in taps] == ["tour"]
    assert [p.get("screen_id") for p in starts] == ["round"]
    page.tap('#golf .gbar [data-g="home"]')
    page.wait_for_timeout(550)
    page.tap('#golf [data-g="close"]')
    page.tap('#tabs [data-r="home"]')
    page.tap("#view [data-start]")
    seen("workout_header")
    seen("workout_timer")
    keys = [(p["screen_id"], p["action_id"]) for p in receiver.properties("control_viewed")]
    assert len(keys) == len(set(keys)), "Repeated action on one screen in the same session"
    assert not receiver.errors, receiver.errors
    print("PASS Baro Align impressions", "guest" if receiver.guest else "member")


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=which("google-chrome") or which("chromium"),
                                     args=["--host-resolver-rules=MAP * ~NOTFOUND"])
        try:
            for guest in (True, False):
                with browser.new_context(service_workers="block", viewport={"width": 390, "height": 760},
                                         has_touch=True, is_mobile=True, reduced_motion="reduce") as context:
                    receiver = Receiver(guest=guest, capture_guest=True)
                    context.route("**/*", receiver.intercept)
                    context.route_web_socket("**/*", lambda socket: socket.close())
                    page = context.new_page()
                    page.set_default_timeout(12000)
                    page.on("pageerror", lambda error: receiver.errors.append(str(error)))
                    check(page, receiver)
        finally:
            browser.close()
