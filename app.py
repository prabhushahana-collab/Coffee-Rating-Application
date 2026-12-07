"""
Coffee Rating & Voting App - Flask backend
==========================================

What this file does:
  1. Creates the SQLite database (database.db) and fills it with six coffees
     the first time the app runs.
  2. Serves the web page (templates/index.html).
  3. Provides two JSON API endpoints:
       GET  /items            -> all coffees, most votes first
       POST /items/<id>/vote  -> add exactly one vote to one coffee

Run it with:   python app.py
Then open:     http://127.0.0.1:5000
"""

import os
import sqlite3

from flask import Flask, jsonify, render_template

# ---------------------------------------------------------------------------
# App setup
# ---------------------------------------------------------------------------
BASE_DIR = os.path.abspath(os.path.dirname(__file__))

app = Flask(__name__)
# Path of the SQLite file. Tests can change this to use a temporary database.
app.config["DATABASE"] = os.path.join(BASE_DIR, "database.db")

# The six coffees inserted when the database is created.
SEED_COFFEES = [
    ("Cappuccino", "Equal parts espresso, steamed milk and thick velvety foam."),
    ("Latte", "Smooth espresso softened with plenty of silky steamed milk."),
    ("Espresso", "A small, intense shot with a rich golden crema on top."),
    ("Mocha", "Espresso, chocolate and steamed milk, finished with cream."),
    ("Americano", "Espresso stretched with hot water for a long, clean cup."),
    ("Caramel Macchiato", "Vanilla, steamed milk, espresso and a caramel drizzle."),
]


# ---------------------------------------------------------------------------
# Database helpers
# ---------------------------------------------------------------------------
def get_connection():
    """
    Open a new connection to the SQLite database.

    - timeout=10: if another request is writing, wait up to 10 seconds
      instead of failing straight away.
    - isolation_level=None: we control transactions ourselves with
      BEGIN / COMMIT / ROLLBACK (see vote() below).
    - row_factory: lets us read columns by name, e.g. row["votes"].
    """
    conn = sqlite3.connect(app.config["DATABASE"], timeout=10, isolation_level=None)
    conn.row_factory = sqlite3.Row
    return conn


def init_db():
    """Create the items table and insert the six coffees (only if it is empty)."""
    conn = get_connection()
    try:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS items (
                id          INTEGER PRIMARY KEY AUTOINCREMENT,
                name        TEXT NOT NULL,
                votes       INTEGER DEFAULT 0,
                description TEXT
            )
            """
        )
        count = conn.execute("SELECT COUNT(*) FROM items").fetchone()[0]
        if count == 0:
            conn.execute("BEGIN IMMEDIATE")
            conn.executemany(
                "INSERT INTO items (name, votes, description) VALUES (?, 0, ?)",
                SEED_COFFEES,
            )
            conn.execute("COMMIT")
    finally:
        conn.close()


def row_to_dict(row):
    """Turn a database row into a plain dictionary that jsonify can send."""
    return {
        "id": row["id"],
        "name": row["name"],
        "votes": row["votes"],
        "description": row["description"],
    }


# ---------------------------------------------------------------------------
# Routes
# ---------------------------------------------------------------------------
@app.route("/")
def index():
    """Show the website."""
    return render_template("index.html")


@app.route("/items", methods=["GET"])
def get_items():
    """Return every coffee as JSON, highest votes first."""
    conn = None
    try:
        conn = get_connection()
        # id ASC is a tie-breaker so equal-vote coffees keep a steady order.
        rows = conn.execute(
            "SELECT id, name, votes, description FROM items ORDER BY votes DESC, id ASC"
        ).fetchall()
        return jsonify([row_to_dict(r) for r in rows])
    except sqlite3.Error as error:
        app.logger.error("Database error in GET /items: %s", error)
        return jsonify({"error": "Database error. Please try again."}), 500
    finally:
        if conn:
            conn.close()


@app.route("/items/<int:item_id>/vote", methods=["POST"])
def vote(item_id):
    """
    Add exactly one vote to the coffee with this id.

    Why BEGIN IMMEDIATE?
    It takes SQLite's write lock at the start of the transaction. If two vote
    requests arrive at the same moment, the second one waits for the first to
    finish, so no vote is ever lost.

    The SQL "votes = votes + 1" also makes SQLite do the adding itself, so we
    never read the old number into Python and write it back (which could lose
    votes).
    """
    conn = None
    try:
        conn = get_connection()
        conn.execute("BEGIN IMMEDIATE")

        cursor = conn.execute(
            "UPDATE items SET votes = votes + 1 WHERE id = ?", (item_id,)
        )

        # rowcount == 0 means no row matched this id.
        if cursor.rowcount == 0:
            conn.execute("ROLLBACK")
            return jsonify({"error": f"Coffee with id {item_id} was not found."}), 404

        row = conn.execute(
            "SELECT id, name, votes, description FROM items WHERE id = ?", (item_id,)
        ).fetchone()
        conn.execute("COMMIT")
        return jsonify(row_to_dict(row))

    except sqlite3.Error as error:
        # Undo anything half-done, then report the problem.
        if conn:
            try:
                conn.execute("ROLLBACK")
            except sqlite3.Error:
                pass
        app.logger.error("Database error in POST /items/%s/vote: %s", item_id, error)
        return jsonify({"error": "Database error. Your vote was not saved."}), 500
    finally:
        if conn:
            conn.close()


# ---------------------------------------------------------------------------
# JSON error responses (so the frontend always gets JSON, never an HTML page)
# ---------------------------------------------------------------------------
@app.errorhandler(404)
def not_found(_error):
    return jsonify({"error": "Not found."}), 404


@app.errorhandler(405)
def method_not_allowed(_error):
    return jsonify({"error": "Method not allowed."}), 405


# Make sure the database exists whenever the app is loaded.
init_db()

if __name__ == "__main__":
    app.run(debug=True)
