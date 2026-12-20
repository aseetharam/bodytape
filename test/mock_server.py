#!/usr/bin/env python3
"""Body Tape test servers: static files for the app, and a mock of the Apps Script web app.

Usage: python3 test/mock_server.py [app_port] [mock_port]
The mock implements ping/upsert/delete/list with the same contract as apps-script/Code.gs
(id-keyed upsert, dynamic columns) and accepts token "test-token". GET /rows on the mock
returns its state for assertions; POST /reset clears it.
"""
import json
import os
import sys
import threading
from functools import partial
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler, BaseHTTPRequestHandler

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TOKEN = 'test-token'
HEADERS = ['id', 'logged_at', 'date']
ROWS = []          # list of dicts, sheet order
LOG = []           # actions received
LOCK = threading.Lock()


def upsert(entry):
    if not entry or not entry.get('id'):
        return {'ok': False, 'error': 'missing_id'}
    for k in entry:
        if k not in HEADERS:
            HEADERS.append(k)          # new keys become new columns
    row = {h: ('' if entry.get(h) is None else entry.get(h)) for h in HEADERS}
    for i, r in enumerate(ROWS):
        if r['id'] == entry['id']:
            ROWS[i] = row
            return {'ok': True, 'updated': True}
    ROWS.append(row)
    return {'ok': True, 'updated': False}


def remove(id_):
    for i, r in enumerate(ROWS):
        if r['id'] == id_:
            del ROWS[i]
            return {'ok': True, 'deleted': True}
    return {'ok': True, 'deleted': False}


def listing():
    return {'ok': True, 'rows': [{h: r.get(h, '') for h in HEADERS if r.get(h, '') != ''} for r in ROWS]}


class Mock(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def send(self, obj, code=200):
        body = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type')
        self.end_headers()

    def do_GET(self):
        with LOCK:
            if self.path.startswith('/rows'):
                return self.send({'headers': HEADERS, 'rows': ROWS, 'log': LOG})
        return self.send({'ok': True, 'app': 'bodytape'})

    def do_POST(self):
        n = int(self.headers.get('Content-Length') or 0)
        raw = self.rfile.read(n).decode()
        with LOCK:
            if self.path.startswith('/reset'):
                ROWS.clear(); LOG.clear(); del HEADERS[3:]
                return self.send({'ok': True})
            try:
                req = json.loads(raw)
            except ValueError:
                return self.send({'ok': False, 'error': 'bad_request'})
            if req.get('token') != TOKEN:
                return self.send({'ok': False, 'error': 'unauthorized'})
            a = req.get('action')
            LOG.append(a)
            if a == 'ping':
                return self.send({'ok': True})
            if a == 'upsert':
                return self.send(upsert(req.get('entry')))
            if a == 'delete':
                return self.send(remove(req.get('id')))
            if a == 'list':
                return self.send(listing())
            return self.send({'ok': False, 'error': 'unknown_action'})


class Static(SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()


def main():
    app_port = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
    mock_port = int(sys.argv[2]) if len(sys.argv) > 2 else 8766
    app = ThreadingHTTPServer(('127.0.0.1', app_port), partial(Static, directory=ROOT))
    mock = ThreadingHTTPServer(('127.0.0.1', mock_port), Mock)
    threading.Thread(target=mock.serve_forever, daemon=True).start()
    print(f'app http://127.0.0.1:{app_port}/  mock http://127.0.0.1:{mock_port}/exec', flush=True)
    app.serve_forever()


if __name__ == '__main__':
    main()
