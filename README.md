# Bean Ballot – Coffee Rating & Voting App

A modern coffee-shop-themed website where visitors vote for their favourite coffee and watch a live leaderboard change. Every vote is stored permanently in a SQLite database, so refreshing the page or restarting the server never resets the counts.

## Features

- Six coffees: Cappuccino, Latte, Espresso, Mocha, Americano, Caramel Macchiato
- Each card shows an illustration, name, description, vote count, rank and a Vote button
- Leaderboard sorted by votes (highest first); ties share a rank (1, 1, 3 …)
- Current leader highlighted with a crown badge ("Co-leader" when tied)
- Cards slide into their new position after every vote
- Live "Currently leading" panel and total votes in the hero
- Duplicate-click protection while a vote is being sent
- Success and error messages, loading skeletons, and a "Try again" button if the server is unreachable
- Responsive layout (desktop, tablet, mobile) and reduced-motion support
- Safe voting: parameterized SQL and `BEGIN IMMEDIATE` transactions, so simultaneous votes are never lost

## Technologies used

| Layer    | Technology                       |
|----------|----------------------------------|
| Frontend | HTML5, CSS3, JavaScript (Fetch API) |
| Backend  | Python 3 + Flask                 |
| Database | SQLite (built into Python)       |

## Folder structure

```
Coffee-Rating-App/
├── app.py              # Flask server, database setup, API endpoints
├── database.db         # SQLite database (created automatically if missing)
├── requirements.txt    # Python dependencies (Flask)
├── README.md
├── test_app.py         # Automated tests
├── screenshots/        # Screenshots used in this README
├── templates/
│   └── index.html      # The web page
└── static/
    ├── style.css       # Styling
    └── script.js       # Fetch calls, rendering, ranking
```

## Installation

You need **Python 3.9 or newer**.

```bash
# 1. Go into the project folder
cd Coffee-Rating-App

# 2. (Recommended) create a virtual environment
python -m venv venv
source venv/bin/activate        # Windows: venv\Scripts\activate

# 3. Install dependencies
pip install -r requirements.txt
```

## Running the app

```bash
python app.py
```

Open **http://127.0.0.1:5000** in your browser. If `database.db` does not exist it is created and filled with the six coffees automatically.

## API documentation

### `GET /items`
Returns every coffee, sorted by votes (highest first; ties by id).

```json
[
  {"id": 2, "name": "Latte", "votes": 5, "description": "Smooth espresso softened with plenty of silky steamed milk."},
  {"id": 1, "name": "Cappuccino", "votes": 3, "description": "..."}
]
```

### `POST /items/<id>/vote`
Adds exactly one vote to the coffee and returns it.

- **200** – `{"id": 2, "name": "Latte", "votes": 6, "description": "..."}`
- **404** – `{"error": "Coffee with id 99 was not found."}`
- **500** – `{"error": "Database error. Your vote was not saved."}`

Try it from a terminal:

```bash
curl http://127.0.0.1:5000/items
curl -X POST http://127.0.0.1:5000/items/1/vote
```

## Database explanation

SQLite stores everything in one file, `database.db`. There is one table:

| Column      | Type                                   |
|-------------|----------------------------------------|
| id          | INTEGER PRIMARY KEY AUTOINCREMENT      |
| name        | TEXT NOT NULL                          |
| votes       | INTEGER DEFAULT 0                      |
| description | TEXT                                   |

A vote runs this parameterized statement inside a transaction:

```sql
UPDATE items SET votes = votes + 1 WHERE id = ?
```

SQLite does the adding itself, and `BEGIN IMMEDIATE` makes simultaneous requests take turns, so no vote is lost. To reset all votes: stop the server, delete `database.db`, and start the app again.

## Testing instructions

### Automated tests

```bash
python test_app.py
```

These use a temporary database (your real votes are untouched) and check: exactly +1 per vote, 200 simultaneous votes all counted, 404 for unknown IDs, sorting, and that votes survive new connections and re-initialization.

### Manual checks

1. **Refresh** the page after voting – counts stay the same.
2. **Restart** Flask (Ctrl+C, then `python app.py`) – counts stay the same.
3. Run `curl -X POST http://127.0.0.1:5000/items/999/vote` – you get HTTP 404.
4. Compare a card's count with the database:
   `sqlite3 database.db "SELECT name, votes FROM items;"`
5. Vote for a lower-ranked coffee until it passes the leader – cards re-order and the crown moves.
6. Stop Flask and reload the page – you see a "Could not reach the server" message with a Try again button.

## Screenshots

| Desktop | Mobile |
|---------|--------|
| ![Desktop](screenshots/desktop.png) | ![Mobile](screenshots/mobile.png) |

(Taken with fallback fonts; with an internet connection the page loads Fraunces and DM Sans from Google Fonts.)

## GitHub upload instructions

```bash
# Inside the Coffee-Rating-App folder
git init
printf "venv/\n__pycache__/\n" > .gitignore
git add .
git commit -m "Add Coffee Rating & Voting App"

# Create an empty repository on github.com, then:
git branch -M main
git remote add origin https://github.com/YOUR-USERNAME/Coffee-Rating-App.git
git push -u origin main
```

Tip: if you do not want to publish your votes, add `database.db` to `.gitignore`; the app recreates it on first run.
