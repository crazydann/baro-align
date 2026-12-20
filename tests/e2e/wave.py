"""Check the mobile Baro Align journey with the real SDK and an isolated HTTP receiver."""

from pathlib import Path
from shutil import which
import sys

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "product-standards"))
from capture import ConsentForm, MEMBER, ORIGIN, PRIVATE, REPLAY_ID, RETURN, SCOPE, Receiver, until


def journey(page, receiver):
    visitor = "guest" if receiver.guest else "member"
    page.goto(ORIGIN + SCOPE)
    page.evaluate("document.fonts.ready")
    if not receiver.guest:
        # Receiver supplies an in-memory consent service for this synthetic account.
        page.evaluate("uid => { window.__member = uid; __client.activate() }", MEMBER)
    form = ConsentForm(page)
    form.check_unselected()
    form.prepare()
    assert not receiver.calls, "Traffic before confirmation"
    form.finish("accept")

    def matching(event, **filters):
        return [e for e in receiver.events if e["event_type"] == event and
                all(e["event_properties"].get(k) == v for k, v in filters.items())]

    def expect(event, count=1, **filters):
        description = f"{visitor} {event} {filters}"
        until(page, lambda: len(matching(event, **filters)) >= count, "Missing " + description)
        found = matching(event, **filters)
        assert len(found) == count, "Duplicate " + description
        return found[-1]

    opened = expect("service_opened")
    assert opened["event_properties"].get("entry_context") == "pilot_start"
    assert opened["event_properties"]["visitor_type"] == visitor
    expect("session_started")
    expect("performance_measured", metric_id="first_screen")
    replay = expect("replay_started")["event_properties"][REPLAY_ID]
    accepted = expect("replay_snapshot_sent")["event_properties"]
    assert accepted[REPLAY_ID] == replay
    until(page, lambda: (replay, 2) in receiver.frames, "No matching Replay snapshot")
    assert not matching("control_activated"), "Consent must stay outside the funnel"
    start = dict(screen_id="home", action_id="data:start", surface="home_primary", control_state="enabled")
    seen = expect("control_viewed", **start)
    expect("control_viewed", screen_id="home", action_id="route:exercises", surface="navigation")
    expect("content_viewed", screen_id="home", section_id="today")
    assert not matching("content_viewed", section_id="weekly_overview")
    page.locator(".week").scroll_into_view_if_needed()
    expect("content_viewed", screen_id="home", section_id="weekly_overview")
    page.evaluate("window.scrollTo(0, document.documentElement.scrollHeight)")
    for depth in (25, 50, 75, 100):
        expect("scroll_depth_reached", screen_id="home", depth_pct=depth)
    page.evaluate("window.scrollTo(0, 0)")
    page.tap("#view [data-routine]")
    expect("routine_previewed", screen_id="sheet")
    expect("control_viewed", screen_id="sheet", action_id="data:close", surface="dialog")
    assert not matching("control_viewed", screen_id="sheet", surface="navigation")
    assert len(matching("control_viewed", **start)) == 1, "Scrolling doubled the exposure"
    page.tap("#sheetBody [data-close]")
    expect("screen_viewed", 2, screen_id="home")
    assert len(matching("control_viewed", **start)) == 1

    page.tap('#tabs [data-r="exercises"]')
    expect("content_viewed", screen_id="exercises", section_id="exercise_library")
    search = dict(screen_id="exercises", action_id="id:exerciseQuery")
    expect("control_viewed", **search)
    # Receiver rejects this marker anywhere in Analytics or Replay, including URLs.
    query = page.locator("#exerciseQuery")
    query.fill(PRIVATE)
    query.blur()
    expect("control_activated", **search)
    expect("library_discovery_used", screen_id="exercises")
    page.tap('#tabs [data-r="home"]')
    expect("screen_viewed", 3, screen_id="home")
    page.tap("#view [data-start]")
    tap = expect("control_activated", **start)
    outcome = expect("workout_started", screen_id="workout")
    assert opened["event_id"] < seen["event_id"] < tap["event_id"] < outcome["event_id"]
    assert (opened["device_id"], opened["session_id"]) == (outcome["device_id"], outcome["session_id"])
    assert all(e["event_properties"][REPLAY_ID] == replay for e in (tap, outcome))
    # The first view can precede the SDK becoming ready.
    assert seen["event_properties"].get(REPLAY_ID, replay) == replay
    pause = dict(screen_id="workout", action_id="id:pause", surface="screen")
    expect("control_viewed", **pause)
    page.tap("#pause")
    expect("control_activated", **pause)
    expect("workout_pause_changed", screen_id="workout")
    page.tap("#quit")
    assert not matching("workout_exit_selected"), "Opening a confirmation is not an exit"
    page.tap("#quit")
    expect("workout_exit_selected", screen_id="workout")
    expect("screen_exited", screen_id="workout")
    assert not matching("workout_completed")

    page.evaluate(RETURN)
    expect("session_backgrounded", screen_id="home", replay_state="ready")
    expect("page_exited", screen_id="home", page_state="hidden", replay_state="ready")
    expect("session_resumed", screen_id="home")
    cached = not receiver.guest
    page.evaluate("persisted => window.dispatchEvent(new PageTransitionEvent('pagehide', {persisted}))", cached)
    expect("page_exited", screen_id="home", page_state="cached" if cached else "unloaded", replay_state="ready")
    if cached:
        page.evaluate("window.dispatchEvent(new PageTransitionEvent('pageshow', {persisted: true}))")
        expect("session_resumed", 2, screen_id="home")
    assert matching("control_viewed", **start) == [seen]
    assert all(e["event_properties"]["visitor_type"] == visitor for e in receiver.events)
    assert len({(e["device_id"], e["session_id"]) for e in receiver.events}) == 1
    assert len({e["event_id"] for e in receiver.events}) == len(receiver.events)
    if receiver.heatmaps:
        for view in ("routine", "workout_controls", "exercises", "home"):
            url = ORIGIN + SCOPE + ("" if view == "home" else view)
            for kind in ("click", "scroll"):
                until(page, lambda: any(item["type"] == kind and item["pageUrl"] == url
                                        for item in receiver.interactions), "Missing " + view + " " + kind)
    assert not receiver.errors, receiver.errors
    print("Verified Baro Align Wave exposures, search, workout, Replay and page lifecycle", visitor)


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=which("google-chrome") or which("chromium"),
                                     args=["--host-resolver-rules=MAP * ~NOTFOUND"])
        try:
            for guest in (True, False):
                with browser.new_context(service_workers="block", viewport={"width": 390, "height": 700},
                                         has_touch=True, is_mobile=True, reduced_motion="reduce") as context:
                    receiver = Receiver(guest=guest, capture_guest=True, heatmaps=True)
                    context.route("**/*", receiver.intercept)
                    context.route_web_socket("**/*", lambda socket: socket.close())
                    page = context.new_page()
                    page.on("pageerror", lambda error: receiver.errors.append(str(error)))
                    journey(page, receiver)
        finally:
            browser.close()
