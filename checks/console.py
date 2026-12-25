"""Browser smoke tests for the offline console. Requires Playwright and Chromium."""
import os
from pathlib import Path

from playwright.sync_api import sync_playwright


def check(page):
    errors = []
    page.on("console", lambda msg: errors.append(msg.text) if msg.type == "error" else None)
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("request", lambda request: errors.append(request.url)
            if not request.url.startswith("file:") else None)
    page.goto((Path(__file__).resolve().parents[1] / "prototype/index.html").as_uri())
    assert page.locator(".value").all_text_contents() == ["6.300", "6.256", "%99,2", "$1,131"]
    assert page.locator(".bar").first.bounding_box()["height"] > 0
    page.locator('[data-day="0"]').click()
    assert "15 Ara" in page.locator("#dayDetail").inner_text()
    page.locator('[data-app="0"]').click()
    assert page.locator("#app").input_value() == "0"
    assert page.locator("tbody tr").count() == 1
    page.locator('[data-go="review"]').click()
    assert page.locator("tbody tr").count() == 2
    page.select_option("#app", "3")
    assert "açık inceleme yok" in page.locator("#view").inner_text()
    page.select_option("#app", "all")
    count = 0
    for width in (320, 390, 650, 820, 1280):
        page.set_viewport_size({"width": width, "height": 820})
        for days in (1, 7, 30):
            page.select_option("#days", str(days))
            for view in ("apps", "routes", "review", "summary"):
                page.locator(f'[data-page="{view}"]').click()
                assert page.evaluate("document.documentElement.scrollWidth") <= width, (width, days, view)
                if view == "summary":
                    assert page.locator("[data-day]").count() == days
                count += 1
    assert not errors, errors
    print(f"{count} layouts, app selection, empty state, daily breakdown, totals and offline check passed")


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
    try:
        check(browser.new_page(viewport={"width": 1120, "height": 970}))
    finally:
        browser.close()
