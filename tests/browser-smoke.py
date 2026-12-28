"""Optional offline checks against local builds. See REGRESSION_TEST_REPORT.md."""
from functools import partial
from hashlib import file_digest
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import os
from pathlib import Path
from threading import Thread

from playwright.sync_api import sync_playwright, expect


class Preview(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_GET(self):
        if not Path(self.translate_path(self.path)).exists():
            self.path = '/index.html'
        super().do_GET()


def serve(path):
    assert (path / 'index.html').exists(), f'Build {path} first'
    server = ThreadingHTTPServer(('127.0.0.1', 0), partial(Preview, directory=str(path)))
    Thread(target=server.serve_forever, daemon=True).start()
    return f'http://127.0.0.1:{server.server_port}'


def button(page, name):
    return page.get_by_role('button', name=name, exact=True)


def scan(page, label):
    # Bundle axe locally. No uploads, production sign-in or third-party scan.
    if not page.evaluate('typeof axe !== "undefined"'):
        page.add_script_tag(path=os.environ['AXE_JS'])
    page.evaluate('document.fonts.ready')
    results = page.evaluate("""async () => (await axe.run({runOnly: {
        type: "tag", values: ["wcag2a","wcag2aa","wcag21a","wcag21aa","wcag22aa"]
    }})).violations.map(v => [v.id, v.nodes.map(n => n.target)])""")
    print(label, results, flush=True)
    assert not results, label


def check_website(page):
    page.goto(serve(Path('apps/website/dist')))
    button(page, 'Open menu').click()
    expect(page.get_by_role('navigation', name='Mobile menu')).to_be_visible()
    scan(page, 'Website menu')
    assert page.locator('a[href^="#"]').evaluate_all(
        'links => links.every(a => document.getElementById(a.hash.substring(1)))')
    page.keyboard.press('Escape')
    expect(button(page, 'Open menu')).to_be_focused()
    scan(page, 'Website mobile')
    page.locator('.install-link').click()
    page.locator('.release-details summary').click()
    links = page.locator('a[download]')
    expect(links).to_have_count(2)
    version = page.locator('.hero .eyebrow').inner_text().split(' · v')[1]
    filename = f'Finsight-{version}.apk'
    releases = 'https://github.com/Techgiant0/FinSight/releases'
    for link in links.all():
        expect(link).to_have_attribute('download', filename)
        expect(link).to_have_attribute('href', f'{releases}/download/v{version}/{filename}')
    expect(page.locator('.release-dl a')).to_have_attribute('href', f'{releases}/tag/v{version}')
    size = int(page.locator('.release-dl dd').filter(has_text='bytes').inner_text().split()[0].replace(',', ''))
    for selector in ['#hero-apk', '#apk-meta']:
        expect(page.locator(selector)).to_contain_text(f'{size / 1_000_000:.1f} MB')
    if apk := os.getenv('PREVIEW_APK'):
        assert Path(apk).stat().st_size == size
        with open(apk, 'rb') as binary:
            expect(page.locator('.sha-val')).to_have_text(file_digest(binary, 'sha256').hexdigest())
    page.locator('.more-screens-box summary').click()
    page.evaluate("""async () => Promise.all([...document.images].map(img => {
        img.loading = "eager"; return img.decode();
    }))""")
    page.set_viewport_size({'width': 320, 'height': 740})
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    scan(page, 'Website download details and gallery')
    page.set_viewport_size({'width': 1440, 'height': 960})
    scan(page, 'Website desktop')


def check_mobile(page, url):
    page.set_viewport_size({'width': 390, 'height': 844})
    page.goto(url)
    expect(button(page, 'Explore demo')).to_be_visible()
    scan(page, 'Welcome')
    button(page, 'Create an account').click()
    button(page, 'Continue manually').click()
    page.get_by_label('Full name input').fill('Ada Test')
    button(page, 'Continue').click()
    page.get_by_label('Email address input').fill('ada@example.invalid')
    button(page, 'Continue').click()
    expect(page.get_by_text('Step 3 of 4', exact=True)).to_be_visible()
    scan(page, 'Review')
    button(page, 'Confirm & set password').click()
    expect(page.get_by_label('Confirm password', exact=True)).to_be_visible()
    expect(button(page, 'Guide me by voice')).to_have_count(0)
    scan(page, 'Password')

    page.goto(url)
    button(page, 'Explore demo').click()
    button(page, 'Send money').click()
    page.wait_for_url('**/transfer/banks')
    page.get_by_role('button', name='Amina').filter(has_text='GTBank').click()
    page.wait_for_url('**/transfer/recipient')
    button(page, 'Continue').click()
    page.wait_for_url('**/transfer/amount')
    for digit in '2000':
        button(page, 'Digit ' + digit).click()
    button(page, 'Review transfer').click()
    page.wait_for_url('**/transfer/review')
    expect(page.get_by_text('₦10.00', exact=True).filter(visible=True)).to_be_visible()
    scan(page, 'External review')
    page.get_by_role('button', name='Confirm ₦').click()
    page.wait_for_url('**/transfer/pin')
    for digit in '1234':
        button(page, 'Digit ' + digit).click()
    button(page, 'Authorise transfer').click()
    expect(page.get_by_text('₦126,440.00', exact=True).filter(visible=True)).to_be_visible()
    button(page, 'View receipt').click()
    page.wait_for_url('**/transaction-detail')
    expect(page.get_by_text('FS-DEMO-101', exact=True).filter(visible=True)).to_be_visible()
    scan(page, 'External receipt')

    page.goto(url)
    button(page, 'Explore demo').click()
    button(page, 'Ask FinSight voice assistant').click()
    page.wait_for_url('**/assistant')
    expect(button(page, 'Close assistant')).to_be_visible()
    if button(page, 'Switch to text').count():
        button(page, 'Switch to text').click()
    for phrase in ['How much I get for my account?', 'Abeg send five thousand give David.',
                   'No be five thousand, na two thousand.', 'David Okafor.']:
        page.get_by_label('Type request to FinSight').fill(phrase)
        button(page, 'Send typed message').click()
        expect(page.get_by_text(phrase, exact=True)).to_be_visible()
    expect(page.get_by_text('₦2,000.00 (+ ₦10.00 fee)')).to_be_visible()
    expect(button(page, 'Review transfer & authenticate')).to_be_visible()
    scan(page, 'Typed correction')

    page.goto(url)
    button(page, 'Explore demo').click()
    button(page, 'Receive money').click()
    button(page, 'Simulate incoming transfer (+₦15,000.00)').click()
    expect(page.get_by_text('Simulated incoming transfer of')).to_be_visible()
    scan(page, 'Offline receipt of funds')
    button(page, 'Back').click()
    expect(page.get_by_text('₦143,450.00', exact=True)).to_be_visible()
    button(page, 'Notifications, 3 unread').click()
    page.wait_for_url('**/notifications')
    page.get_by_role('button', name='Unread Incoming transfer received').filter(has_text='Bola Ogunleye').click()
    page.wait_for_url('**/transaction-detail')
    expect(page.get_by_text('Bola Ogunleye', exact=True).filter(visible=True)).to_be_visible()
    expect(page.get_by_text('FS-IN-101', exact=True)).to_be_visible()
    scan(page, 'Linked credit')
    button(page, 'Back').click()
    page.wait_for_url('**/notifications')
    button(page, 'Back').click()
    page.wait_for_url(url + '/')
    expect(button(page, 'Notifications, 2 unread')).to_be_visible()
    button(page, 'Buy Airtime & Data').click()
    page.get_by_role('radio', name='Airtel', exact=True).click()
    page.get_by_role('radio', name='Data: 1.5GB').click()
    page.get_by_label('Nigerian phone number').fill('0800 000 0000')
    page.get_by_label('4-digit transaction PIN').fill('1234')  # Published simulator fixture only.
    button(page, 'Authorise purchase').click()
    expect(page.get_by_text('Airtel data payment of')).to_be_visible()
    scan(page, 'Data')
    button(page, 'Back').click()
    expect(page.get_by_text('₦142,450.00', exact=True)).to_be_visible()
    button(page, 'Electricity Bills').click()
    page.get_by_role('radio', name='IKEDC Prepaid', exact=True).click()
    page.get_by_label('Electricity meter number').fill('0000000000')
    page.get_by_label('Amount in Naira').fill('500')
    page.get_by_label('4-digit transaction PIN').fill('1234')
    button(page, 'Pay electricity bill').click()
    expect(page.get_by_text('IKEDC Prepaid electricity payment of')).to_be_visible()
    scan(page, 'Electricity')
    button(page, 'Back').click()
    expect(page.get_by_text('₦141,950.00', exact=True)).to_be_visible()

    for mode in ['Low-vision', 'Voice-first']:
        page.goto(url)
        button(page, 'Accessibility options').click()
        control = page.get_by_role('radio', name=mode, exact=True)
        control.click()
        expect(control).to_be_checked()
        scan(page, mode + ' preferences')
        button(page, 'Back').click()
        button(page, 'Explore demo').click()
        expect(button(page, 'Send money')).to_be_visible()
        scan(page, mode + ' home')


if __name__ == '__main__':
    with sync_playwright() as api:
        browser = api.chromium.launch(executable_path=os.getenv('CHROMIUM_BIN'))
        tab = browser.new_page(viewport={'width': 390, 'height': 844}, has_touch=True)
        tab.route('**/*', lambda route: route.continue_() if route.request.url.startswith(
            'http://127.0.0.1:') else route.abort())
        tab.set_default_timeout(10000)
        check_website(tab)
        check_mobile(tab, serve(Path(os.environ['MOBILE_WEB'])))
        browser.close()
