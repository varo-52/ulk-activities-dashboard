"""
ULK Activities and Resource Management System
Flask + PostgreSQL dashboard comparing indexed vs non-indexed search performance.
"""

import os
import time
from contextlib import contextmanager
from datetime import date, datetime
from decimal import Decimal

import psycopg2
import psycopg2.extras
from flask import Flask, jsonify, render_template, request

app = Flask(__name__)

DB_CONFIG = {
    "host": os.environ.get("PGHOST", "localhost"),
    "port": int(os.environ.get("PGPORT", "5432")),
    "dbname": os.environ.get("PGDATABASE", "ulk_activities_db"),
    "user": os.environ.get("PGUSER", "postgres"),
    "password": "Varane@monzer52"
}

VALID_TABLES = frozenset({"activities_indexed", "activities_non_indexed"})

SELECT_COLUMNS = """
    id, activity_name, organizer, location, category, activity_date, budget
"""


def serialize_value(value):
    if isinstance(value, Decimal):
        return float(value)
    if isinstance(value, (date, datetime)):
        return value.isoformat()
    return value


def serialize_row(row):
    return {key: serialize_value(val) for key, val in row.items()}


@contextmanager
def get_connection():
    conn = psycopg2.connect(**DB_CONFIG)
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def verify_connection():
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT 1")


def get_table_counts():
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT COUNT(*) FROM activities_indexed")
            indexed = cur.fetchone()[0]
            cur.execute("SELECT COUNT(*) FROM activities_non_indexed")
            non_indexed = cur.fetchone()[0]
    return {
        "indexed": indexed,
        "non_indexed": non_indexed,
        "total": indexed + non_indexed,
    }


def timed_search(table, activity_name):
    if table not in VALID_TABLES:
        raise ValueError("Invalid table name")

    sql = f"""
        SELECT {SELECT_COLUMNS}
        FROM {table}
        WHERE activity_name = %s
        LIMIT 100
    """

    start = time.perf_counter()
    with get_connection() as conn:
        with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
            cur.execute(sql, (activity_name,))
            rows = [serialize_row(dict(row)) for row in cur.fetchall()]
    elapsed_ms = (time.perf_counter() - start) * 1000

    return {"rows": rows, "elapsed_ms": round(elapsed_ms, 3), "count": len(rows)}


def compute_performance(indexed_ms, non_indexed_ms):
    speedup = None
    improvement_pct = None

    if indexed_ms > 0 and non_indexed_ms > 0:
        speedup = round(non_indexed_ms / indexed_ms, 2)
        if non_indexed_ms >= indexed_ms:
            improvement_pct = round(((non_indexed_ms - indexed_ms) / non_indexed_ms) * 100, 2)
        else:
            improvement_pct = 0.0

    return {"speedup": speedup, "improvement_pct": improvement_pct}


def update_activity(table, record_id, payload):
    if table not in VALID_TABLES:
        raise ValueError("Invalid table name")

    sql = f"""
        UPDATE {table}
        SET activity_name = %s,
            organizer = %s,
            location = %s,
            category = %s,
            budget = %s
        WHERE id = %s
    """

    params = (
        payload["activity_name"],
        payload["organizer"],
        payload["location"],
        payload["category"],
        payload["budget"],
        record_id,
    )

    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(sql, params)
            return cur.rowcount


def delete_activity(table, record_id):
    if table not in VALID_TABLES:
        raise ValueError("Invalid table name")

    sql = f"DELETE FROM {table} WHERE id = %s"

    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(sql, (record_id,))
            return cur.rowcount


@app.route("/")
def index():
    return render_template("index.html")


@app.route("/api/health")
def health():
    try:
        verify_connection()
        counts = get_table_counts()
        return jsonify({"status": "ok", "database": DB_CONFIG["dbname"], "counts": counts})
    except Exception as exc:
        return jsonify({"status": "error", "message": str(exc)}), 503


@app.route("/api/stats")
def stats():
    try:
        return jsonify(get_table_counts())
    except Exception as exc:
        return jsonify({"error": str(exc)}), 503


@app.route("/api/search")
def search():
    query = request.args.get("q", "").strip()
    if not query:
        return jsonify({"error": "Search query (activity_name) is required"}), 400

    try:
        indexed_result = timed_search("activities_indexed", query)
        non_indexed_result = timed_search("activities_non_indexed", query)
        performance = compute_performance(
            indexed_result["elapsed_ms"],
            non_indexed_result["elapsed_ms"],
        )

        return jsonify(
            {
                "query": query,
                "indexed": indexed_result,
                "non_indexed": non_indexed_result,
                "speedup": performance["speedup"],
                "improvement_pct": performance["improvement_pct"],
            }
        )
    except Exception as exc:
        return jsonify({"error": str(exc)}), 503


@app.route("/api/activities/<int:record_id>", methods=["PUT"])
def update_record(record_id):
    data = request.get_json(silent=True) or {}
    table = data.get("table", "activities_indexed")

    if table not in VALID_TABLES:
        return jsonify({"error": "Invalid table. Use activities_indexed or activities_non_indexed"}), 400

    activity_name = (data.get("activity_name") or "").strip()
    organizer = (data.get("organizer") or "").strip()
    location = (data.get("location") or "").strip()
    category = (data.get("category") or "").strip()
    budget = data.get("budget")

    if not all([activity_name, organizer, location, category]):
        return jsonify({"error": "activity_name, organizer, location, and category are required"}), 400

    if budget is None:
        return jsonify({"error": "budget is required"}), 400

    try:
        budget = float(budget)
        if budget < 0:
            raise ValueError("Budget must be non-negative")
    except (TypeError, ValueError):
        return jsonify({"error": "budget must be a valid non-negative number"}), 400

    try:
        updated = update_activity(
            table,
            record_id,
            {
                "activity_name": activity_name,
                "organizer": organizer,
                "location": location,
                "category": category,
                "budget": budget,
            },
        )
        if updated == 0:
            return jsonify({"error": "Record not found"}), 404

        return jsonify(
            {
                "message": "Activity updated successfully",
                "id": record_id,
                "table": table,
            }
        )
    except Exception as exc:
        return jsonify({"error": str(exc)}), 503


@app.route("/api/activities/<int:record_id>", methods=["DELETE"])
def delete_record(record_id):
    table = request.args.get("table", "activities_indexed")

    if table not in VALID_TABLES:
        return jsonify({"error": "Invalid table. Use activities_indexed or activities_non_indexed"}), 400

    try:
        deleted = delete_activity(table, record_id)
        if deleted == 0:
            return jsonify({"error": "Record not found"}), 404

        return jsonify(
            {
                "message": "Activity deleted successfully",
                "id": record_id,
                "table": table,
            }
        )
    except Exception as exc:
        return jsonify({"error": str(exc)}), 503


if __name__ == "__main__":
    try:
        verify_connection()
        counts = get_table_counts()
        print(f"Connected to PostgreSQL database: {DB_CONFIG['dbname']}")
        print(f"  activities_indexed:     {counts['indexed']:,} records")
        print(f"  activities_non_indexed: {counts['non_indexed']:,} records")
    except Exception as error:
        print(f"Database connection failed: {error}")
        print("Set PGPASSWORD environment variable before running app.py")

    app.run(debug=True, host="0.0.0.0", port=5000)
