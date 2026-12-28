"""Puts the website on Xneelo. GitHub runs this (see .github/workflows/publish.yml).

    python tools/publish.py check     compare only: lists what is new or changed
    python tools/publish.py upload    upload those files, and nothing else

It compares every website file with the copy on the server and uploads only
the ones that are different. IT NEVER DELETES ANYTHING FROM THE WEBSITE: files
that are on the server but not in this project are left alone.

The FTP username and password come from GitHub's private "Secrets".
Never write them in this file: the project is public.
"""
import concurrent.futures
import ftplib
import io
import os
import pathlib
import ssl
import subprocess
import sys

HOST = 'nssmart.co.za'
CERTIFICATE_NAME = 'www.cpt4.host-h.net'   # the name on Xneelo's own certificate
PORT = 21
FOLDER = 'public_html'
BACKUP = pathlib.Path('replaced-files')    # the old copy of every replaced file

# Only these can ever be uploaded. README, tools and hidden files can't.
TOP_LEVEL = {'.html', '.xml', '.txt', '.png', '.pdf', '.ico', '.svg'}
IN_ASSETS = {'.css', '.js', '.webp', '.png', '.jpg', '.jpeg', '.svg', '.woff2', '.txt', '.pdf'}
TEXT = {'.html', '.css', '.js', '.xml', '.txt', '.svg'}


class Server(ftplib.FTP_TLS):
    """Encrypted FTP that also checks it is really talking to Xneelo."""

    def ntransfercmd(self, cmd, rest=None):
        # Xneelo's server may insist that file transfers reuse the login's encryption
        conn, size = ftplib.FTP.ntransfercmd(self, cmd, rest)
        if self._prot_p:
            conn = self.context.wrap_socket(conn, server_hostname=self.host, session=self.sock.session)
        return conn, size


def connect():
    context = ssl.create_default_context()
    context.maximum_version = ssl.TLSVersion.TLSv1_2
    server = Server(context=context, timeout=60)
    server.connect(HOST, PORT)
    server.host = CERTIFICATE_NAME
    try:                                       # ignore spaces pasted by accident
        server.login(os.environ['XNEELO_FTP_USER'].strip(), os.environ['XNEELO_FTP_PASSWORD'].strip())
    except ftplib.error_perm as error:
        raise SystemExit(f'Stopped: Xneelo refused the login ({error}). Check both secrets on GitHub. Nothing was changed.')
    server.prot_p()
    # Some FTP users start inside public_html already
    if FOLDER in [name.rsplit('/', 1)[-1] for name in server.nlst()]:
        server.cwd(FOLDER)
    home = read(server, 'index.html')
    if home is None or b'NS Smart' not in home:
        raise SystemExit('Stopped: this does not look like the NS Smart website folder. Nothing was changed.')
    return server


def read(server, path):
    """The server's copy of a file, or None if it isn't there."""
    data = io.BytesIO()
    try:
        server.retrbinary('RETR ' + path, data.write)
    except ftplib.error_perm as error:
        if str(error).startswith('550'):
            return None
        raise
    return data.getvalue()


def website_files():
    names = subprocess.check_output(['git', 'ls-files', '-z']).decode().split('\0')
    for name in filter(None, names):
        path = pathlib.PurePosixPath(name)
        allowed = TOP_LEVEL if len(path.parts) == 1 else IN_ASSETS if path.parts[0] == 'assets' else set()
        if path.suffix.lower() in allowed and not any(part.startswith('.') for part in path.parts):
            yield name


def same(name, ours, theirs):
    if pathlib.PurePosixPath(name).suffix.lower() in TEXT:   # ignore Windows/Linux line endings
        ours, theirs = ours.replace(b'\r\n', b'\n'), theirs.replace(b'\r\n', b'\n')
    return ours == theirs


def compare(names):
    """Returns [(name, the server's copy or None)] for files that are new or different."""
    def one_share(share):
        server = connect()
        found = []
        for name in share:
            theirs = read(server, name)
            if theirs is None or not same(name, pathlib.Path(name).read_bytes(), theirs):
                found.append((name, theirs))
        server.quit()
        return found
    with concurrent.futures.ThreadPoolExecutor(3) as pool:
        results = list(pool.map(one_share, [names[i::3] for i in range(3)]))
    # Photos, styles and scripts first, pages after them, the sitemap last
    order = {'.html': 1, '.xml': 2}
    return sorted(sum(results, []), key=lambda item: (order.get(pathlib.PurePosixPath(item[0]).suffix, 0), item[0]))


def upload(changes):
    server = connect()
    for name, theirs in changes:
        if theirs is not None:
            copy = BACKUP / name
            copy.parent.mkdir(parents=True, exist_ok=True)
            copy.write_bytes(theirs)
        parents = list(pathlib.PurePosixPath(name).parents)[:-1]
        for folder in reversed(parents):
            try:
                server.mkd(str(folder))
            except ftplib.error_perm:
                pass                                  # it is already there
        # Upload, then read it back to be sure it arrived whole
        ours = pathlib.Path(name).read_bytes()
        for attempt in range(3):
            server.storbinary('STOR ' + name, io.BytesIO(ours))
            if read(server, name) == ours:
                break
        else:
            raise SystemExit(f'Stopped: {name} did not arrive whole after 3 tries. Run this again straight away.')
        print('Uploaded', name, flush=True)
    server.quit()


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
    connect().quit()          # try the login once before opening several connections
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
