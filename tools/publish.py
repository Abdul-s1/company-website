"""Puts the website on Xneelo. GitHub runs this (see .github/workflows/publish.yml).

    python tools/publish.py check     compare only: lists what is new or changed
    python tools/publish.py upload    upload those files, and nothing else

It compares every website file with the copy on the server and uploads only
the ones that are different. IT NEVER DELETES ANYTHING FROM THE WEBSITE: files
that are on the server but not in this project are left alone.

The FTP username and password come from GitHub's private "Secrets".
Never write them in this file: the project is public.
"""
import base64
import concurrent.futures
import hashlib
import io
import os
import pathlib
import subprocess
import sys
import time
import urllib.request

import paramiko                 # SFTP, the only kind of FTP login Xneelo accepts

HOST = 'nssmart.co.za'
PORT = 22
SERVER_FINGERPRINT = '7XDxgc/zRrXLl/ovwqbII5lh1GsczTYSRvObA4r5ndY'   # Xneelo's server, seen 28 Dec 2026
FOLDER = 'public_html'
BACKUP = pathlib.Path('replaced-files')    # the old copy of every replaced file

# The browser settings file. A mistake in it could stop the whole site opening, so
# it goes last, the site is tested straight after, and it is undone if that fails.
SETTINGS = '.htaccess'
OURS = b'# NS SMART website settings'       # a settings file without this first line is never touched
SITE = 'https://nssmart.co.za/'

# Only these (and the settings file) can ever be uploaded. README, tools and other hidden files can't.
TOP_LEVEL = {'.html', '.xml', '.txt', '.png', '.pdf', '.ico', '.svg'}
IN_ASSETS = {'.css', '.js', '.webp', '.png', '.jpg', '.jpeg', '.svg', '.woff2', '.txt', '.pdf'}
TEXT = {'.html', '.css', '.js', '.xml', '.txt', '.svg'}


class CheckXneelo(paramiko.MissingHostKeyPolicy):
    """Refuses to log in unless the server proves it is Xneelo's."""

    def missing_host_key(self, client, hostname, key):
        found = base64.b64encode(hashlib.sha256(key.asbytes()).digest()).decode().rstrip('=')
        if found != SERVER_FINGERPRINT:
            raise SystemExit(f'Stopped: the server is not the one we know (fingerprint {found}). Nothing was sent or changed.')


def connect():
    client = paramiko.SSHClient()
    client.set_missing_host_key_policy(CheckXneelo())
    try:                                       # ignore spaces pasted by accident
        client.connect(HOST, PORT, os.environ['XNEELO_FTP_USER'].strip(), os.environ['XNEELO_FTP_PASSWORD'].strip(),
                       allow_agent=False, look_for_keys=False, timeout=60)
    except paramiko.AuthenticationException:
        raise SystemExit('Stopped: Xneelo refused the login. Check both secrets on GitHub. Nothing was changed.')
    server = client.open_sftp()
    server.client = client                     # keep the connection open while it is used
    # Some FTP users start inside public_html already
    server.chdir(FOLDER if FOLDER in server.listdir('.') else '.')
    home = read(server, 'index.html')
    if home is None or b'NS Smart' not in home:
        raise SystemExit('Stopped: this does not look like the NS Smart website folder. Nothing was changed.')
    return server


def disconnect(server):
    server.close()
    server.client.close()


def read(server, path):
    """The server's copy of a file, or None if it isn't there."""
    data = io.BytesIO()
    try:
        server.getfo(path, data)
    except FileNotFoundError:
        return None
    return data.getvalue()


def website_files():
    names = subprocess.check_output(['git', 'ls-files', '-z']).decode().split('\0')
    for name in filter(None, names):
        path = pathlib.PurePosixPath(name)
        if name == SETTINGS:
            yield name
            continue
        allowed = TOP_LEVEL if len(path.parts) == 1 else IN_ASSETS if path.parts[0] == 'assets' else set()
        if path.suffix.lower() in allowed and not any(part.startswith('.') for part in path.parts):
            yield name


def same(name, ours, theirs):
    if name == SETTINGS or pathlib.PurePosixPath(name).suffix.lower() in TEXT:   # ignore Windows/Linux line endings
        ours, theirs = ours.replace(b'\r\n', b'\n'), theirs.replace(b'\r\n', b'\n')
    return ours == theirs


def compare(names):
    """Returns [(name, the server's copy or None)] for files that are new or different."""
    def one_share(share):
        server = connect()
        found = []
        for name in share:
            theirs = read(server, name)
            if name == SETTINGS and theirs is not None and not theirs.startswith(OURS):
                print(f'Note: the server already has its own {SETTINGS}, so ours was left out.', flush=True)
                continue
            if theirs is None or not same(name, pathlib.Path(name).read_bytes(), theirs):
                found.append((name, theirs))
        disconnect(server)
        return found
    with concurrent.futures.ThreadPoolExecutor(3) as pool:
        results = list(pool.map(one_share, [names[i::3] for i in range(3)]))
    # Photos, styles and scripts first, pages after them, then the sitemap and the settings file
    order = {'.html': 1, '.xml': 2}
    return sorted(sum(results, []), key=lambda item: (3 if item[0] == SETTINGS else order.get(pathlib.PurePosixPath(item[0]).suffix, 0), item[0]))


def site_opens():
    """True if the live home page and a stylesheet open normally."""
    for attempt in range(3):
        try:
            for page in ('', 'assets/css/base.css'):
                with urllib.request.urlopen(SITE + page, timeout=20) as answer:
                    answer.read()
            return True
        except OSError:                        # includes "500 server error" answers
            time.sleep(3)
    return False


def upload(changes):
    server = connect()
    for name, theirs in changes:
        if name == SETTINGS and not site_opens():
            raise SystemExit(f'Stopped before {SETTINGS}: the live site could not be tested. Everything else was uploaded.')
        if theirs is not None:
            copy = BACKUP / name
            copy.parent.mkdir(parents=True, exist_ok=True)
            copy.write_bytes(theirs)
        parents = list(pathlib.PurePosixPath(name).parents)[:-1]
        for folder in reversed(parents):
            try:
                server.stat(str(folder))
            except FileNotFoundError:
                server.mkdir(str(folder))
        # Upload, then read it back to be sure it arrived whole
        ours = pathlib.Path(name).read_bytes()
        for attempt in range(3):
            server.putfo(io.BytesIO(ours), name)
            if read(server, name) == ours:
                break
        else:
            raise SystemExit(f'Stopped: {name} did not arrive whole after 3 tries. Run this again straight away.')
        if name == SETTINGS and not site_opens():
            server.putfo(io.BytesIO(theirs if theirs is not None else OURS + b' (switched off)\n'), name)
            raise SystemExit(f'Stopped: the site did not open with the new {SETTINGS}, so it was switched off again. Everything else was uploaded.')
        print('Uploaded', name, flush=True)
    disconnect(server)


def report(title, changes):
    lines = [f'## {title}', '']
    for heading, group in (('New', [n for n, old in changes if old is None]), ('Replaced', [n for n, old in changes if old is not None])):
        if group:
            lines += [f'**{heading} ({len(group)})**', ''] + [f'- `{name}`' for name in group] + ['']
    if not changes:
        lines.append('The live site is already up to date.')
    lines.append('Nothing is ever deleted.')
    text = '\n'.join(lines)
    print(text, flush=True)
    if os.environ.get('GITHUB_STEP_SUMMARY'):
        with open(os.environ['GITHUB_STEP_SUMMARY'], 'a', encoding='utf-8') as page:
            page.write(text + '\n')


def main(action):
    if not os.environ.get('XNEELO_FTP_USER') or not os.environ.get('XNEELO_FTP_PASSWORD'):
        raise SystemExit('Stopped: add XNEELO_FTP_USER and XNEELO_FTP_PASSWORD in GitHub first (Settings > Secrets and variables > Actions).')
    disconnect(connect())        # try the login once before opening several connections
    changes = compare(list(website_files()))
    if action == 'check':
        report('What will change on nssmart.co.za', changes)
        if os.environ.get('GITHUB_OUTPUT'):
            with open(os.environ['GITHUB_OUTPUT'], 'a', encoding='utf-8') as out:
                out.write(f'count={len(changes)}\n')
    else:
        upload(changes)
        report('Now live on nssmart.co.za', changes)


if __name__ == '__main__':
    if len(sys.argv) != 2 or sys.argv[1] not in ('check', 'upload'):
        raise SystemExit(__doc__)
    main(sys.argv[1])
