"""Drive only the disposable CI emulator. Use accessibility labels and actual screen bounds."""
import json
import os
from pathlib import Path
import re
import secrets
import subprocess
import time
import urllib.request
import xml.etree.ElementTree as ET

APP = 'ng.finsight.mobile'
OUT = Path('evidence')
OUT.mkdir(exist_ok=True)
assert os.environ.get('GITHUB_ACTIONS') == 'true'


def adb(*args):
    return subprocess.check_output(['adb', '-e', *map(str, args)], timeout=25)


def shell(*args):
    return adb('shell', *args).decode()


def launch(clear=True):
    if clear:
        assert 'Success' in shell('pm', 'clear', APP)
    shell('am', 'force-stop', APP)
    shell('am', 'start', '-W', '-n', APP + '/.MainActivity')
    time.sleep(2)


def screen():
    for _ in range(5):
        if 'dumped' in shell('uiautomator', 'dump', '/data/local/tmp/ui.xml'):
            return list(ET.fromstring(adb('exec-out', 'cat', '/data/local/tmp/ui.xml')).iter('node'))
        time.sleep(.5)
    raise AssertionError('No Android accessibility tree')


def label(n):
    return n.get('content-desc') or n.get('text') or ''


def shot(name):
    (OUT / (name + '.png')).write_bytes(adb('exec-out', 'screencap', '-p'))
    print('Verified', name, flush=True)


def find(pattern, click=False, scroll=False, checkable=False):
    for attempt in range(7):
        nodes = screen()
        for n in nodes:
            if n.get('package') != APP or not re.search(pattern, label(n), re.I):
                continue
            if checkable and n.get('checkable') != 'true':
                continue
            if click and (n.get('enabled') != 'true' or n.get('clickable') != 'true'):
                continue
            x, y, right, bottom = map(int, re.findall(r'\d+', n.get('bounds')))
            if bottom - y < 12 or right <= x:
                continue
            if click:
                shell('input', 'tap', (x+right)//2, (y+bottom)//2)
                time.sleep(.45)
            return n
        if scroll and attempt > 0:
            shell('input', 'swipe', 500, 1450, 500, 680, 350)
        time.sleep(.45)
    print('Visible labels:', [label(n)[:70] for n in nodes if label(n)
                              and n.get('class') != 'android.widget.EditText'
                              and n.get('password') != 'true'][:35])
    raise AssertionError('Unavailable: ' + pattern)


def tap(pattern):
    return find(pattern, True, True)


def fill(pattern, value):
    tap(pattern)
    shell('input', 'text', value.replace(' ', '%s'))
    if 'mInputShown=true' in shell('dumpsys', 'input_method'):
        shell('input', 'keyevent', 4)
    time.sleep(.4)


def keypad(value):
    for digit in value:
        tap('^Digit ' + digit + r'\b')


def transfer(internal=False):
    tap('^Send money')
    if internal:
        tap('^FinSight,')
        tap('^Continue')
        fill('^10-digit Nigerian', recipient)
        find('Bola Test', scroll=True)
    else:
        tap('^Send to Amina')
    tap('^Continue')
    keypad('2000')
    tap('^Review transfer')
    total = '000' if internal else '010'
    find('Confirm .*2,' + total, scroll=True)
    shot('internal-review' if internal else 'external-review')
    tap('^Confirm .*2,' + total)
    keypad(pin if internal else '1234')
    tap('^Authorise transfer')
    find('126,450' if internal else '126,440', scroll=True)
    tap('^View receipt')
    find('Bola Test' if internal else 'FS-DEMO-101', scroll=True)
    shot('internal-receipt' if internal else 'external-receipt')


def demo():
    launch()
    find('^Accessibility options')
    find('^Create an account')
    shot('welcome')
    tap('^Accessibility options')
    for mode in ['Low-vision', 'Voice-first', 'Standard']:
        tap('^' + mode)
        assert find('^' + mode).get('checked') == 'true', mode
        shot(mode)
        if mode == 'Voice-first':
            tap('^Back')
            find('^Guide me by voice')
            shot('guided-welcome')
            tap('^Accessibility options')
    before = find('^High-contrast mode', checkable=True).get('checked')
    tap('^High-contrast mode')
    expected = find('^High-contrast mode', checkable=True).get('checked')
    assert expected != before, 'Contrast switch did not toggle'
    shot('contrast-changed')
    launch(False)
    tap('^Accessibility options')
    assert find('^High-contrast mode', checkable=True).get('checked') == expected, 'Contrast lost on relaunch'
    shot('contrast-restored')
    tap('^Back')
    tap('^Sign in')
    find('^Password')
    find('^Forgot password', scroll=True)
    shot('sign-in')


def external():
    launch()
    tap('^Explore demo')
    transfer()


def mail_code():
    for _ in range(30):
        with urllib.request.urlopen('http://127.0.0.1:54324/api/v1/messages', timeout=5) as res:
            for msg in json.load(res)['messages']:
                if msg['Subject'] == 'CI verification':
                    match = re.search(r'\b\d{6}\b', msg['Snippet'])
                    if match:
                        return match[0]
        time.sleep(1)
    raise AssertionError('Missing local verification message')


def registration(connected):
    launch()
    tap('^Create an account')
    find('^Guide me by voice')
    tap('^Continue manually')
    fill('^Full name input', 'Ada Test')
    tap('^Continue')
    fill('^Email address input', 'ada@example.com')
    tap('^Continue')
    find('Step 3 of 4')
    shot('registration-review')
    tap('^Confirm & set password')
    find('^Confirm password', scroll=True)
    assert not any('Guide me by voice' in label(n) for n in screen())
    password = secrets.token_hex(10) + 'Aa7'
    fill('^Create password', password)
    fill('^Confirm password', password)
    tap('^Create account')
    if not connected:
        find('Registration is unavailable', scroll=True)
        return
    find('^Email verification code')
    fill('^Email verification code', mail_code())
    tap('^Verify and continue')
    keypad(pin)
    tap('^Continue')
    keypad(pin)
    tap('^Save PIN')
    tap('^Finish setup')
    find('^Send money', scroll=True)
    launch(False)
    find('^Send money', scroll=True)
    print('Verified authenticated restart')
    tap('^Profile tab')
    tap('^Log out')
    tap('^Sign in')
    fill('^Email address', 'ada@example.com')
    fill('^Password', password)
    tap('^Sign in')
    find('^Send money', scroll=True)
    print('Verified sign out and fresh sign in')
    transfer(True)


if __name__ == '__main__':
    recipient = os.getenv('CI_RECIPIENT')
    pin = '5742'
    failures = []
    for case in [demo, external, lambda: registration(bool(recipient))]:
        try:
            case()
        except Exception as error:
            # Do not include input command arguments in CI logs.
            if not isinstance(error, AssertionError):
                error = RuntimeError(type(error).__name__)
            print('Journey error:', error)
            failures.append(str(error))
    if failures:
        raise SystemExit('Failed journeys: ' + str(failures))
