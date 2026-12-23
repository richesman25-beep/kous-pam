"""Loopback HTTP guard for a single Valhalla installation and shared budget."""

import argparse
import hmac
import http.client
import json
import math
import os
import re
import sqlite3
import time
from contextlib import closing
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import BoundedSemaphore

TOKEN = re.compile(r'[A-Za-z0-9_-]{32,128}\Z')


class Budget:
    """A durable sliding quota shared by all callers and guard processes."""

    def __init__(self, path, per_minute, per_day, clock=time.time):
        self.path = path.resolve()
        self.per_minute = per_minute
        self.per_day = per_day
        self.clock = clock

    def initialize(self):
        self.path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
        with closing(sqlite3.connect(self.path)) as db:
            db.execute('PRAGMA journal_mode=WAL')
            db.execute('CREATE TABLE IF NOT EXISTS requests (ts REAL NOT NULL)')
            db.execute('CREATE INDEX IF NOT EXISTS requests_ts ON requests (ts)')
            db.commit()

    def reserve(self):
        # mode=rw avoids silently starting a fresh allowance if the disk is missing.
        with closing(sqlite3.connect(self.path.as_uri() + '?mode=rw', uri=True,
                                     timeout=0.8, isolation_level=None)) as db:
            db.execute('BEGIN IMMEDIATE')
            now = self.clock()
            db.execute('DELETE FROM requests WHERE ts <= ?', (now - 86400,))
            waits = []
            for seconds, limit in ((60, self.per_minute), (86400, self.per_day)):
                count, earliest = db.execute(
                    'SELECT count(*), min(ts) FROM requests WHERE ts > ?',
                    (now - seconds,),
                ).fetchone()
                if count >= limit:
                    waits.append(earliest + seconds - now)
            if waits:
                db.execute('COMMIT')
                return max(1, math.ceil(max(waits)))
            db.execute('INSERT INTO requests VALUES (?)', (now,))
            db.execute('COMMIT')
            return None


def route_input(data):
    if not isinstance(data, dict) or data.get('costing') not in ('auto', 'motorcycle'):
        raise ValueError('costing')
    locations = data.get('locations')
    if not isinstance(locations, list) or len(locations) != 2:
        raise ValueError('locations')
    points = []
    for place in locations:
        if not isinstance(place, dict):
            raise ValueError('location')
        lat, lon = place.get('lat'), place.get('lon')
        if (type(lat) not in (int, float) or type(lon) not in (int, float)
                or not 17.96 <= lat <= 20.15 or not -74.6 <= lon <= -71.56):
            raise ValueError('bounds')
        points.append({'lat': lat, 'lon': lon, 'search_cutoff': 180})
    return {'locations': points, 'costing': data['costing'], 'units': 'kilometers'}


def engine(port, data):
    connection = http.client.HTTPConnection('127.0.0.1', port, timeout=5)
    try:
        connection.request('POST', '/route', json.dumps(data),
                           {'Content-Type': 'application/json'})
        response = connection.getresponse()
        if response.status not in (200, 400, 404, 422):
            raise ValueError('upstream_status')
        body = response.read(2_000_001)
        if len(body) > 2_000_000:
            raise ValueError('upstream_size')
        return response.status, json.loads(body)
    finally:
        connection.close()


def guarded_handler(budget, token, route):
    slots = BoundedSemaphore(4)
    expected = ('Bearer ' + token).encode()

    class Handler(BaseHTTPRequestHandler):
        def setup(self):
            super().setup()
            self.connection.settimeout(8)

        def log_message(self, _format, *_args):
            pass

        def reply(self, status, body, retry=None):
            payload = json.dumps(body, allow_nan=False, separators=(',', ':')).encode()
            try:
                self.send_response(status)
                self.send_header('Content-Type', 'application/json')
                self.send_header('Cache-Control', 'private, no-store')
                self.send_header('X-KousPam-Routing-Guard', 'v1')
                self.send_header('Content-Length', str(len(payload)))
                if retry is not None:
                    self.send_header('Retry-After', str(retry))
                self.end_headers()
                self.wfile.write(payload)
            except (BrokenPipeError, ConnectionResetError):
                pass

        def do_POST(self):
            if self.path not in ('/v1/itinerary', '/v1/reserve'):
                return self.reply(404, {'error': 'not_found'})
            authorization = self.headers.get('Authorization', '').encode()
            if not hmac.compare_digest(authorization, expected):
                return self.reply(401, {'error': 'unauthorized'})
            try:
                length = int(self.headers.get('Content-Length', '0'))
                if (not 1 <= length <= 2048 or self.headers.get('Transfer-Encoding')
                        or self.headers.get_content_type() != 'application/json'):
                    raise ValueError('request')
                data = json.loads(self.rfile.read(length))
                reserve_only = self.path == '/v1/reserve'
                if reserve_only and data != {}:
                    raise ValueError('reservation')
                if not reserve_only:
                    data = route_input(data)
            except (OSError, UnicodeError, ValueError):
                return self.reply(400, {'error': 'invalid'})

            if not reserve_only and not slots.acquire(blocking=False):
                return self.reply(503, {'error': 'unavailable'})
            try:
                retry = budget.reserve()
                if retry is not None:
                    return self.reply(429, {'error': 'quota'}, retry)
                if reserve_only:
                    return self.reply(200, {'ok': True})
                status, payload = route(data)
                return self.reply(status, payload)
            except (sqlite3.Error, http.client.HTTPException, OSError, ValueError):
                return self.reply(503, {'error': 'unavailable'})
            finally:
                if not reserve_only:
                    slots.release()

    return Handler


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--init-db', action='store_true')
    args = parser.parse_args()
    path = os.environ.get('KOUSPAM_GUARD_DB')
    if not path:
        parser.error('KOUSPAM_GUARD_DB must point to a persistent SQLite file')
    minute = int(os.getenv('KOUSPAM_GUARD_PER_MINUTE', '12'))
    day = int(os.getenv('KOUSPAM_GUARD_PER_DAY', '300'))
    if not 1 <= minute <= day <= 20000:
        parser.error('quota must satisfy 1 <= per-minute <= per-day <= 20000')
    os.umask(0o077)
    budget = Budget(Path(path), minute, day)
    if args.init_db:
        budget.initialize()
        return
    key = os.getenv('KOUSPAM_GUARD_TOKEN', '')
    if not TOKEN.fullmatch(key):
        parser.error('KOUSPAM_GUARD_TOKEN must be a dedicated URL-safe secret of 32–128 characters')
    if not budget.path.is_file():
        parser.error('quota file is missing; initialize the persistent volume first')
    port = int(os.getenv('KOUSPAM_GUARD_PORT', '8004'))
    engine_port = int(os.getenv('KOUSPAM_ENGINE_PORT', '8002'))
    with ThreadingHTTPServer(('127.0.0.1', port), guarded_handler(
            budget, key, lambda data: engine(engine_port, data))) as server:
        server.serve_forever()


if __name__ == '__main__':
    main()
