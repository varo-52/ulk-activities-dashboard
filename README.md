# ULK Activities and Resource Management System

A Flask + PostgreSQL dashboard that compares search performance between an **indexed** table (`activities_indexed`) and a **non-indexed** table (`activities_non_indexed`), each containing 5,000,000 records.

## Database

| Setting   | Value               |
|-----------|---------------------|
| Host      | `localhost`         |
| Port      | `5432`              |
| Database  | `ulk_activities_db` |
| User      | `postgres`          |
| Password  | Set via `PGPASSWORD`|

### Tables

Both tables share this schema:

- `id` — BIGSERIAL PRIMARY KEY
- `activity_name` — VARCHAR(200)
- `organizer` — VARCHAR(150)
- `location` — VARCHAR(150)
- `category` — VARCHAR(100)
- `activity_date` — DATE
- `budget` — DECIMAL(12,2)

`activities_indexed` has a **B-tree index** on `activity_name`.  
`activities_non_indexed` has **no index** on `activity_name`.

## Features

- Dashboard statistics (indexed, non-indexed, combined totals)
- Search by `activity_name` on both tables with separate timing
- Update activity records (name, organizer, location, category, budget)
- Delete records from either table
- Performance visualization (bars, speedup multiplier, improvement %)
- Side-by-side results tables
- Edit and delete confirmation modals

## Project Structure

```
project/
├── app.py
├── requirements.txt
├── templates/
│   └── index.html
├── static/
│   ├── style.css
│   └── app.js
└── README.md
```

## Setup

### 1. Install dependencies

```bash
pip install -r requirements.txt
```

### 2. Set PostgreSQL password

**Windows (PowerShell):**

```powershell
$env:PGPASSWORD = "your_postgres_password"
```

**Linux / macOS:**

```bash
export PGPASSWORD="your_postgres_password"
```

Optional overrides:

```bash
export PGHOST=localhost
export PGPORT=5432
export PGDATABASE=ulk_activities_db
export PGUSER=postgres
```

### 3. Run the application

```bash
python app.py
```

Open **http://localhost:5000** in your browser.

## API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/health` | Database connection and record counts |
| GET | `/api/stats` | Dashboard statistics |
| GET | `/api/search?q=activity_name` | Search both tables with timing |
| PUT | `/api/activities/:id` | Update a record |
| DELETE | `/api/activities/:id?table=...` | Delete a record |

### Search example

```
GET /api/search?q=Activity%202500000
```

Response includes indexed time, non-indexed time, speedup, and improvement percentage.

### Update example

```json
PUT /api/activities/2500000
{
  "table": "activities_indexed",
  "activity_name": "Updated Activity",
  "organizer": "ULK Student Union",
  "location": "Kigali Campus",
  "category": "Sports",
  "budget": 1500000.00
}
```

### Delete example

```
DELETE /api/activities/2500000?table=activities_non_indexed
```

## Performance Comparison

When searching `WHERE activity_name = '...'` on 5 million rows:

| Table | Mechanism | Typical behavior |
|-------|-----------|------------------|
| `activities_indexed` | B-tree index lookup | O(log n) — milliseconds |
| `activities_non_indexed` | Sequential scan | O(n) — hundreds of ms |

The dashboard displays both query times side-by-side with a speedup multiplier and percentage improvement.

## Troubleshooting

**Database connection failed**

- Confirm PostgreSQL is running on port 5432
- Verify `ulk_activities_db` exists
- Set the correct `PGPASSWORD` environment variable

**No search results**

- Use the exact `activity_name` value stored in the database
- Example pattern if seeded sequentially: `Activity 2500000`
