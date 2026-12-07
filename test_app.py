"""
Automated tests for the Coffee Rating App.
Run with:  python test_app.py
Uses a temporary database, so your real database.db is never touched.
"""
import os
import tempfile
import threading
import unittest

import app as coffee_app


class CoffeeAppTests(unittest.TestCase):
    def setUp(self):
        # Fresh temporary database for every test.
        fd, self.db_path = tempfile.mkstemp(suffix=".db")
        os.close(fd)
        os.remove(self.db_path)
        coffee_app.app.config["DATABASE"] = self.db_path
        coffee_app.init_db()
        self.client = coffee_app.app.test_client()

    def tearDown(self):
        if os.path.exists(self.db_path):
            os.remove(self.db_path)

    def test_six_coffees_seeded(self):
        data = self.client.get("/items").get_json()
        self.assertEqual(len(data), 6)
        self.assertEqual(
            {c["name"] for c in data},
            {"Cappuccino", "Latte", "Espresso", "Mocha", "Americano", "Caramel Macchiato"},
        )

    def test_vote_adds_exactly_one(self):
        before = self.client.get("/items").get_json()[0]
        resp = self.client.post(f"/items/{before['id']}/vote")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.get_json()["votes"], before["votes"] + 1)
        again = self.client.post(f"/items/{before['id']}/vote").get_json()
        self.assertEqual(again["votes"], before["votes"] + 2)

    def test_unknown_id_returns_404(self):
        resp = self.client.post("/items/9999/vote")
        self.assertEqual(resp.status_code, 404)
        self.assertIn("error", resp.get_json())

    def test_unknown_id_does_not_change_votes(self):
        self.client.post("/items/9999/vote")
        total = sum(c["votes"] for c in self.client.get("/items").get_json())
        self.assertEqual(total, 0)

    def test_items_sorted_by_votes_desc(self):
        for _ in range(3):
            self.client.post("/items/4/vote")
        for _ in range(2):
            self.client.post("/items/2/vote")
        self.client.post("/items/6/vote")
        votes = [c["votes"] for c in self.client.get("/items").get_json()]
        self.assertEqual(votes, sorted(votes, reverse=True))
        self.assertEqual(self.client.get("/items").get_json()[0]["id"], 4)

    def test_votes_persist_across_new_connections(self):
        self.client.post("/items/1/vote")
        # A brand-new client + connection reads the same saved value.
        fresh = coffee_app.app.test_client()
        item = [c for c in fresh.get("/items").get_json() if c["id"] == 1][0]
        self.assertEqual(item["votes"], 1)

    def test_init_db_does_not_reset_votes(self):
        self.client.post("/items/3/vote")
        coffee_app.init_db()  # simulates restarting the app
        item = [c for c in self.client.get("/items").get_json() if c["id"] == 3][0]
        self.assertEqual(item["votes"], 1)

    def test_rapid_simultaneous_votes_all_counted(self):
        threads_count, votes_each = 20, 10
        statuses = []

        def worker():
            c = coffee_app.app.test_client()
            for _ in range(votes_each):
                statuses.append(c.post("/items/5/vote").status_code)

        threads = [threading.Thread(target=worker) for _ in range(threads_count)]
        for t in threads: t.start()
        for t in threads: t.join()

        self.assertTrue(all(s == 200 for s in statuses))
        item = [c for c in self.client.get("/items").get_json() if c["id"] == 5][0]
        self.assertEqual(item["votes"], threads_count * votes_each)

    def test_homepage_loads(self):
        resp = self.client.get("/")
        self.assertEqual(resp.status_code, 200)
        self.assertIn(b"coffeeGrid", resp.data)


if __name__ == "__main__":
    unittest.main(verbosity=2)
