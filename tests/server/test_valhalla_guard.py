import json
import sqlite3
import tempfile
import threading
import unittest
from concurrent.futures import ThreadPoolExecutor
from http.server import ThreadingHTTPServer
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from infra.valhalla.guard import Budget, guarded_handler


class BudgetTests(unittest.TestCase):
    def test_concurrent_callers_share_a_hard_rolling_limit(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'quota.sqlite'
            Budget(path, 4, 9, clock=lambda: 100_000).initialize()

            def reserve(_):
                return Budget(path, 4, 9, clock=lambda: 100_000).reserve()

            with ThreadPoolExecutor(max_workers=12) as pool:
                results = list(pool.map(reserve, range(24)))
            self.assertEqual(results.count(None), 4)
            self.assertEqual(results.count(60), 20)
            # Constructing a new process-equivalent store does not reset usage.
            self.assertEqual(Budget(path, 4, 9, clock=lambda: 100_001).reserve(), 59)

    def test_minute_can_refill_without_refilling_the_day(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'quota.sqlite'
            now = [100_000]
            budget = Budget(path, 2, 3, clock=lambda: now[0])
            budget.initialize()
            self.assertIsNone(budget.reserve())
            self.assertIsNone(budget.reserve())
            self.assertEqual(budget.reserve(), 60)
            now[0] += 61
            self.assertIsNone(budget.reserve())
            self.assertEqual(budget.reserve(), 86339)
            now[0] += 86400
            self.assertIsNone(budget.reserve())

    def test_missing_database_cannot_create_a_new_allowance(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'absent.sqlite'
            with self.assertRaises(sqlite3.Error):
                Budget(path, 1, 1).reserve()
            self.assertFalse(path.exists())


class GuardHTTPTests(unittest.TestCase):
    token = 'unit_test_guard_token_for_local_fixtures'
    itinerary = {'locations': [{'lat': 18.54, 'lon': -72.33}, {'lat': 18.55, 'lon': -72.32}],
                 'costing': 'auto'}

    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.calls = []
        self.budget = Budget(Path(self.directory.name) / 'quota.sqlite', 3, 3, clock=lambda: 100_000)
        self.budget.initialize()

        def route(data):
            self.calls.append(data)
            return 200, {'trip': {'fixture': 'local_test'}}

        self.server = ThreadingHTTPServer(('127.0.0.1', 0), guarded_handler(self.budget, self.token, route))
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)

    def call(self, path, data, authorized=True):
        headers = {'Content-Type': 'application/json'}
        if authorized:
            headers['Authorization'] = 'Bearer ' + self.token
        target = f'http://127.0.0.1:{self.server.server_port}{path}'
        try:
            result = urlopen(Request(target, data=json.dumps(data).encode(), headers=headers), timeout=4)
        except HTTPError as response:
            result = response
        with result:
            return result.status, result.headers, json.load(result)

    def test_auth_validation_and_global_quota_cover_both_endpoints(self):
        self.assertEqual(self.call('/route', self.itinerary)[0], 404)
        self.assertEqual(self.call('/v1/itinerary', self.itinerary, authorized=False)[0], 401)
        self.assertEqual(self.call('/v1/itinerary', {**self.itinerary, 'costing': 'truck'})[0], 400)
        self.assertEqual(len(self.calls), 0)
        self.assertEqual(self.call('/v1/itinerary', self.itinerary)[0], 200)
        self.assertEqual(self.call('/v1/reserve', {})[0], 200)
        self.assertEqual(self.call('/v1/itinerary', self.itinerary)[0], 200)
        for path, data in [('/v1/itinerary', self.itinerary), ('/v1/reserve', {})]:
            status, headers, body = self.call(path, data)
            self.assertEqual(status, 429)
            self.assertEqual(headers['Retry-After'], '86400')
            self.assertEqual(headers['X-KousPam-Routing-Guard'], 'v1')
            self.assertEqual(body, {'error': 'quota'})
        self.assertEqual(len(self.calls), 2)

    def test_storage_failure_does_not_call_engine(self):
        self.budget.path.unlink()
        self.assertEqual(self.call('/v1/itinerary', self.itinerary)[0], 503)
        self.assertEqual(len(self.calls), 0)


if __name__ == '__main__':
    unittest.main()
