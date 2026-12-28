"""Hold individual requests so the first paint and the music button can be checked deterministically."""
import sys
from pathlib import Path
from run import bind, game, out, until


def delayed_deal(browser, url):
    page = bind(browser.new_page(viewport={'width': 1280, 'height': 710}))
    entry, image, layer = [], [], []
    page.route('**/uno/bootstrap.js', lambda route: entry.append(route), times=1)
    page.route('**/uno/wild4.webp', lambda route: image.append(route), times=1)
    page.route('**/uno/wutong.wav', lambda route: layer.append(route), times=1)
    page.goto(url, wait_until='commit')
    page.locator('#startup').wait_for()
    page.locator('#startup img').evaluate('img => img.decode()')
    assert not page.locator('#app').is_visible()
    page.screenshot(path=out/'before-logic.png')
    assert entry
    entry[0].continue_()
    page.locator('#hand button').first.wait_for(state='attached')
    assert page.locator('#startup').is_visible() and not page.locator('#app').is_visible()
    page.keyboard.press('d')
    assert page.locator('#hand button').count() == 7
    assert image
    image[0].continue_()
    page.locator('#hand button').first.wait_for()
    assert not page.locator('#startup').is_visible()
    assert page.locator('#sound svg').is_visible()
    assert page.locator('#foes .avatar img').count() == 3
    assert page.evaluate("""[...document.querySelectorAll('#hand img,#topCard,#portrait,#deckBack,#foes .avatar img')]
        .every(img => img.complete && img.naturalWidth > 0)""")

    # Never start a loop after a user has cancelled a slow load.
    music = page.locator('#sound')
    assert music.get_attribute('data-state') == 'off'
    music.click()
    page.locator('#sound[data-state=loading]').wait_for()
    assert music.get_attribute('aria-pressed') == 'false'
    assert music.get_attribute('aria-busy') == 'true'
    page.mouse.move(1, 1)
    music.screenshot(path=out/'music-loading.png')
    assert layer
    music.click()
    layer[0].continue_()
    page.wait_for_timeout(550)
    assert music.get_attribute('data-state') == 'off'
    music.click()
    page.locator('#sound[data-state=playing]').wait_for()
    assert music.get_attribute('aria-pressed') == 'true'
    page.mouse.move(1, 1)
    assert page.locator('.music-meter').is_visible()
    music.screenshot(path=out/'music-playing.png')
    # After a reload, the first tap on the note must play, not toggle twice.
    page.reload()
    page.locator('#app:not([inert])').wait_for()
    assert music.get_attribute('aria-pressed') == 'false'
    music.click()
    page.locator('#sound[data-state=playing]').wait_for()
    music.click()
    assert music.get_attribute('data-state') == 'off'
    assert not page.errors, page.errors
    page.close()


def image_retry(browser, url):
    page = browser.new_page(viewport={'width': 390, 'height': 844}, has_touch=True,
                            is_mobile=True, reduced_motion='reduce')
    page.set_default_timeout(9000)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.route('**/uno/wild4.webp', lambda route: route.abort(), times=1)
    page.goto(url)
    page.locator('#startup[data-error=artwork] #startupRetry').wait_for()
    assert not page.locator('#app').is_visible()
    page.screenshot(path=out/'retry-hand.png')
    page.locator('#startupRetry').tap()
    page.locator('#hand button').first.wait_for()
    assert page.locator('#hand button').count() == 7
    page.locator('#sound').tap()
    until(page, "document.getElementById('sound').dataset.state === 'playing'")
    assert page.locator('.music-meter i').first.evaluate('e=>getComputedStyle(e).animationName') == 'none'
    page.locator('#sound').tap()
    page.locator('#mainMove').tap()
    until(page, "document.querySelectorAll('#hand button').length === 8")
    assert not errors, errors
    page.close()


if __name__ == '__main__':
    with game(folder=Path(sys.argv[1])) as (browser, url):
        delayed_deal(browser, url)
        image_retry(browser, url)
    print('Opening, retry, touch, cancelled BGM and first tap after reload passed')
