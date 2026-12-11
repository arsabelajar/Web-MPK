#!/usr/bin/env python3
"""
MPK MAN 1 JEMBER — Backend Server (SQLite + SSE Realtime + Secure Auth)
100% Python Standard Library (Zero external dependencies)

Menjalankan server:
  python3 server.py

Mengubah password admin/sekre secara aman:
  python3 server.py --set-password admin PasswordKuat123!
  python3 server.py --set-password sekre PasswordSekre456!
"""

import argparse
import hashlib
import hmac
import json
import mimetypes
import os
import queue
import random
import sqlite3
import sys
import threading
import time
from datetime import datetime
from http import cookies
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.path.join(BASE_DIR, "mpk_data.db")
PORT = int(os.environ.get("PORT", 8080))

# Security constants
PBKDF2_ITERATIONS = 260_000
SESSION_TTL_SECONDS = 60 * 60 * 12  # 12 jam
MAX_LOGIN_ATTEMPTS = 5
ATTEMPT_WINDOW_SECONDS = 300  # 5 menit
LOCKOUT_SECONDS = 300  # 5 menit

db_lock = threading.Lock()
sse_lock = threading.Lock()
sse_clients = []  # list of queue.Queue

INITIAL_QUESTIONS = [
    {
        "id": "MPK-9041",
        "category": "Fasilitas",
        "question": "Apakah kipas angin dan proyektor di beberapa ruang kelas lantai 2 gedung barat bisa dijadwalkan perawatan rutin? Terkadang proyektor mendadak mati di tengah jam pelajaran.",
        "created_at": "16 Nov 2026, 08:30 WIB",
        "sort_ts": 1794817800.0,
        "status": "answered",
        "official_answer": "Assalamu'alaikum wr. wb. Terima kasih atas aspirasinya! Komisi B (Sarana & Prasarana) telah berkoordinasi langsung dengan pihak Waka Sarpras pada hari Senin kemarin. Tim teknisi madrasah telah menjadwalkan pengecekan dan penggantian kabel HDMI/power untuk ruang kelas lantai 2 mulai akhir pekan ini.",
        "answered_at": "17 Nov 2026, 13:45 WIB",
        "answered_by": "Komisi B (Sarpras & Advokasi) MPK",
        "upvotes": 28,
    },
    {
        "id": "MPK-8820",
        "category": "Kesiswaan",
        "question": "Untuk kegiatan Class Meeting semester ini, apakah cabang e-sports dan lomba debat keislaman bisa dimasukkan ke dalam daftar lomba antarkelas?",
        "created_at": "15 Nov 2026, 14:10 WIB",
        "sort_ts": 1794751800.0,
        "status": "answered",
        "official_answer": "Terima kasih atas usulannya yang sangat kreatif! Aspirasi ini telah kami bahas bersama pengurus OSIS bidang Olahraga & Seni. Cabang e-sports (Mobile Legends) dan Debat Keislaman telah disetujui masuk juknis Class Meeting tahun ini dengan panduan teknis yang akan diumumkan segera.",
        "answered_at": "16 Nov 2026, 10:20 WIB",
        "answered_by": "Presidium Komisi C (Pengawasan OSIS & Event)",
        "upvotes": 45,
    },
    {
        "id": "MPK-8715",
        "category": "Program Kerja",
        "question": "Bagaimana alur dan transparansi bagi organisasi/ekstrakurikuler yang ingin mengajukan proposal kegiatan ke pihak MPK untuk peninjauan anggaran?",
        "created_at": "14 Nov 2026, 11:05 WIB",
        "sort_ts": 1794654300.0,
        "status": "answered",
        "official_answer": "Alur pengajuan proposal kegiatan ekskul dapat diajukan minimal H-14 kegiatan ke Komisi Pengawasan & Anggaran MPK melalui ruang sekretariat MPK atau via email resmi MPK. Bagan SOP alur proposal juga telah kami tempel di mading madrasah dan highlight IG @mpkman1jember.",
        "answered_at": "15 Nov 2026, 09:00 WIB",
        "answered_by": "Badan Pengurus Harian (BPH) MPK",
        "upvotes": 19,
    },
    {
        "id": "MPK-8604",
        "category": "Akademik",
        "question": "Apakah jam buka perpustakaan madrasah bisa diperpanjang hingga pukul 16.30 WIB untuk siswa yang ingin belajar mandiri atau mengerjakan tugas kelompok sepulang sekolah?",
        "created_at": "17 Nov 2026, 15:20 WIB",
        "sort_ts": 1794928800.0,
        "status": "in_review",
        "official_answer": "Aspirasi sedang dalam tahap audiensi dengan Kepala Perpustakaan MAN 1 Jember dan Waka Kurikulum terkait ketersediaan staf pendamping perpustakaan sore hari. Hasil audiensi akan segera diumumkan di sini.",
        "answered_at": "18 Nov 2026, 08:30 WIB",
        "answered_by": "Komisi A (Aspirasi & Kebijakan Madrasah)",
        "upvotes": 32,
    },
    {
        "id": "MPK-8501",
        "category": "Umum",
        "question": "Apakah boleh diadakan sesi 'Curhat Bersama MPK' secara luring tiap bulan agar siswa bisa langsung berdialog santai tanpa rasa canggung?",
        "created_at": "18 Nov 2026, 09:15 WIB",
        "sort_ts": 1794993300.0,
        "status": "pending",
        "official_answer": None,
        "answered_at": None,
        "answered_by": None,
        "upvotes": 12,
    },
]


def get_db():
    conn = sqlite3.connect(DB_PATH, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    return conn


def hash_password(password: str) -> str:
    salt = os.urandom(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, PBKDF2_ITERATIONS)
    return f"pbkdf2_sha256${PBKDF2_ITERATIONS}${salt.hex()}${dk.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    try:
        algo, iter_str, salt_hex, hash_hex = stored_hash.split("$")
        if algo != "pbkdf2_sha256":
            return False
        iterations = int(iter_str)
        salt = bytes.fromhex(salt_hex)
        expected = bytes.fromhex(hash_hex)
        computed = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, iterations)
        return hmac.compare_digest(computed, expected)
    except Exception:
        return False


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def format_wib_now() -> str:
    months = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"]
    now = datetime.now()
    return f"{now.day} {months[now.month - 1]} {now.year}, {now.strftime('%H:%M')} WIB"


def init_db():
    with db_lock:
        conn = get_db()
        try:
            cur = conn.cursor()
            cur.execute(
                """
                CREATE TABLE IF NOT EXISTS aspirasi (
                    id TEXT PRIMARY KEY,
                    category TEXT NOT NULL,
                    question TEXT NOT NULL,
                    author_private_name TEXT DEFAULT 'Anonim',
                    created_at TEXT NOT NULL,
                    sort_ts REAL NOT NULL,
                    status TEXT NOT NULL DEFAULT 'pending',
                    official_answer TEXT,
                    answered_at TEXT,
                    answered_by TEXT,
                    upvotes INTEGER NOT NULL DEFAULT 0
                )
                """
            )
            cur.execute(
                """
                CREATE TABLE IF NOT EXISTS users (
                    username TEXT PRIMARY KEY,
                    password_hash TEXT NOT NULL,
                    role TEXT NOT NULL,
                    name TEXT NOT NULL,
                    role_title TEXT NOT NULL,
                    badge_class TEXT NOT NULL
                )
                """
            )
            cur.execute(
                """
                CREATE TABLE IF NOT EXISTS sessions (
                    token_hash TEXT PRIMARY KEY,
                    username TEXT NOT NULL,
                    expires_at REAL NOT NULL
                )
                """
            )
            cur.execute(
                """
                CREATE TABLE IF NOT EXISTS login_attempts (
                    attempt_key TEXT PRIMARY KEY,
                    failed_count INTEGER NOT NULL DEFAULT 0,
                    first_failed_at REAL NOT NULL,
                    locked_until REAL NOT NULL DEFAULT 0
                )
                """
            )

            # Seed default aspirasi if empty
            count_q = cur.execute("SELECT COUNT(*) FROM aspirasi").fetchone()[0]
            if count_q == 0:
                seed_initial_questions(cur)

            # Seed default users if empty (passwords stored as PBKDF2-HMAC-SHA256 hashes)
            count_u = cur.execute("SELECT COUNT(*) FROM users").fetchone()[0]
            if count_u == 0:
                admin_pw = os.environ.get("MPK_ADMIN_PASS", "admin123")
                sekre_pw = os.environ.get("MPK_SEKRE_PASS", "sekre123")
                cur.execute(
                    "INSERT INTO users (username, password_hash, role, name, role_title, badge_class) VALUES (?, ?, ?, ?, ?, ?)",
                    ("admin", hash_password(admin_pw), "admin", "Administrator MPK", "Admin Utama (Akses Penuh)", "user-badge-admin"),
                )
                cur.execute(
                    "INSERT INTO users (username, password_hash, role, name, role_title, badge_class) VALUES (?, ?, ?, ?, ?, ?)",
                    ("sekre", hash_password(sekre_pw), "sekre", "Sekretariat MPK", "Sekretaris (Khusus Menjawab)", "user-badge-sekre"),
                )

            conn.commit()
        finally:
            conn.close()


def seed_initial_questions(cur):
    for item in INITIAL_QUESTIONS:
        cur.execute(
            """
            INSERT INTO aspirasi (id, category, question, author_private_name, created_at, sort_ts, status, official_answer, answered_at, answered_by, upvotes)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                item["id"],
                item["category"],
                item["question"],
                "Anonim",
                item["created_at"],
                item["sort_ts"],
                item["status"],
                item["official_answer"],
                item["answered_at"],
                item["answered_by"],
                item["upvotes"],
            ),
        )


def broadcast_sse(event_type: str, payload: dict = None):
    data = json.dumps({"type": event_type, "payload": payload or {}, "ts": time.time()})
    msg = f"event: update\ndata: {data}\n\n".encode("utf-8")
    with sse_lock:
        dead = []
        for q in sse_clients:
            try:
                q.put_nowait(msg)
            except Exception:
                dead.append(q)
        for q in dead:
            if q in sse_clients:
                sse_clients.remove(q)


def row_to_public_dict(row: sqlite3.Row) -> dict:
    # Strictly NEVER expose author_private_name to public API
    return {
        "id": row["id"],
        "category": row["category"],
        "question": row["question"],
        "createdAt": row["created_at"],
        "status": row["status"],
        "officialAnswer": row["official_answer"],
        "answeredAt": row["answered_at"],
        "answeredBy": row["answered_by"],
        "upvotes": row["upvotes"],
    }


class MPKRequestHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, format, *args):
        sys.stdout.write(f"[{datetime.now().strftime('%H:%M:%S')}] {self.client_address[0]} - {format % args}\n")
        sys.stdout.flush()

    def get_client_ip(self) -> str:
        forwarded = self.headers.get("X-Forwarded-For")
        if forwarded:
            return forwarded.split(",")[0].strip()
        cf_ip = self.headers.get("CF-Connecting-IP")
        if cf_ip:
            return cf_ip.strip()
        return self.client_address[0]

    def is_https_request(self) -> bool:
        proto = self.headers.get("X-Forwarded-Proto", "")
        return proto.lower() == "https"

    def send_json(self, status_code: int, data: dict, extra_headers: dict = None):
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status_code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        if extra_headers:
            for k, v in extra_headers.items():
                self.send_header(k, v)
        self.end_headers()
        self.wfile.write(body)

    def read_json_body(self) -> dict:
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            return {}
        if length <= 0 or length > 1_000_000:
            return {}
        raw = self.rfile.read(length)
        try:
            return json.loads(raw.decode("utf-8"))
        except Exception:
            return {}

    def get_session_user(self):
        cookie_header = self.headers.get("Cookie", "")
        if not cookie_header:
            return None
        c = cookies.SimpleCookie()
        try:
            c.load(cookie_header)
        except Exception:
            return None
        if "mpk_session" not in c:
            return None
        raw_token = c["mpk_session"].value
        if not raw_token:
            return None
        t_hash = hash_token(raw_token)
        now = time.time()
        with db_lock:
            conn = get_db()
            try:
                cur = conn.cursor()
                row = cur.execute(
                    """
                    SELECT u.username, u.role, u.name, u.role_title, u.badge_class, s.expires_at
                    FROM sessions s
                    JOIN users u ON u.username = s.username
                    WHERE s.token_hash = ?
                    """,
                    (t_hash,),
                ).fetchone()
                if not row:
                    return None
                if row["expires_at"] < now:
                    cur.execute("DELETE FROM sessions WHERE token_hash = ?", (t_hash,))
                    conn.commit()
                    return None
                return {
                    "username": row["username"],
                    "role": row["role"],
                    "name": row["name"],
                    "roleTitle": row["role_title"],
                    "badgeClass": row["badge_class"],
                }
            finally:
                conn.close()

    def serve_file(self, filepath: str):
        if not os.path.isfile(filepath):
            self.send_json(404, {"error": "File tidak ditemukan"})
            return
        mime, _ = mimetypes.guess_type(filepath)
        if filepath.endswith(".css"):
            mime = "text/css; charset=utf-8"
        elif filepath.endswith(".js"):
            mime = "application/javascript; charset=utf-8"
        elif filepath.endswith(".html"):
            mime = "text/html; charset=utf-8"
        elif not mime:
            mime = "application/octet-stream"

        with open(filepath, "rb") as f:
            content = f.read()
        self.send_response(200)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(content)))
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(content)

    # =========================================================================
    # GET ROUTES
    # =========================================================================
    def do_GET(self):
        parsed = urlparse(self.path)
        path = parsed.path

        # 1. SSE Realtime Stream
        if path == "/api/events":
            self.handle_sse()
            return

        # 2. API: Get all aspirasi (Strictly Anonymous)
        if path == "/api/aspirasi":
            with db_lock:
                conn = get_db()
                try:
                    rows = conn.execute("SELECT * FROM aspirasi ORDER BY sort_ts DESC").fetchall()
                    items = [row_to_public_dict(r) for r in rows]
                finally:
                    conn.close()
            self.send_json(200, {"items": items})
            return

        # 3. API: Get current authenticated user
        if path == "/api/auth/me":
            user = self.get_session_user()
            self.send_json(200, {"user": user})
            return

        # 4. API: Admin Export JSON
        if path == "/api/admin/export":
            user = self.get_session_user()
            if not user or user["role"] != "admin":
                self.send_json(403, {"error": "Hanya Admin yang berhak mengunduh data."})
                return
            with db_lock:
                conn = get_db()
                try:
                    rows = conn.execute("SELECT * FROM aspirasi ORDER BY sort_ts DESC").fetchall()
                    items = [row_to_public_dict(r) for r in rows]
                finally:
                    conn.close()
            self.send_json(200, {"items": items})
            return

        # 5. Subfolder SPA Routes (no hash needed!)
        clean_path = path.rstrip("/") or "/"
        if clean_path in ("/", "/portofolio", "/kotaksaran", "/pengumuman"):
            self.serve_file(os.path.join(BASE_DIR, "index.html"))
            return

        # 6. Static Assets (safe path resolution)
        rel_path = path.lstrip("/")
        safe_path = os.path.normpath(os.path.join(BASE_DIR, rel_path))
        if not safe_path.startswith(BASE_DIR) or safe_path.endswith(".py") or safe_path.endswith(".db"):
            self.send_json(403, {"error": "Akses ditolak"})
            return

        if os.path.isfile(safe_path):
            self.serve_file(safe_path)
        else:
            self.send_json(404, {"error": "Halaman tidak ditemukan"})

    def handle_sse(self):
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream; charset=utf-8")
        self.send_header("Cache-Control", "no-cache")
        self.send_header("Connection", "keep-alive")
        self.send_header("X-Accel-Buffering", "no")
        self.end_headers()

        client_q = queue.Queue(maxsize=50)
        with sse_lock:
            sse_clients.append(client_q)

        try:
            self.wfile.write(b"event: connected\ndata: {\"ok\": true}\n\n")
            self.wfile.flush()
            while True:
                try:
                    msg = client_q.get(timeout=20)
                    self.wfile.write(msg)
                    self.wfile.flush()
                except queue.Empty:
                    # Heartbeat ping
                    self.wfile.write(b": ping\n\n")
                    self.wfile.flush()
        except Exception:
            pass
        finally:
            with sse_lock:
                if client_q in sse_clients:
                    sse_clients.remove(client_q)

    # =========================================================================
    # POST / PUT / DELETE ROUTES
    # =========================================================================
    def do_POST(self):
        parsed = urlparse(self.path)
        path = parsed.path

        # 1. Login with PBKDF2 verification + Anti-Bruteforce Rate Limiting
        if path == "/api/auth/login":
            self.handle_login()
            return

        # 2. Logout
        if path == "/api/auth/logout":
            self.handle_logout()
            return

        # 3. Submit new aspirasi (Page 2: /kotaksaran)
        if path == "/api/aspirasi":
            body = self.read_json_body()
            question = str(body.get("question", "")).strip()
            category = str(body.get("category", "Umum")).strip() or "Umum"
            author_name = str(body.get("authorName", "")).strip() or "Anonim"

            if not question:
                self.send_json(400, {"error": "Pertanyaan atau saran tidak boleh kosong."})
                return
            if len(question) > 600:
                question = question[:600]

            new_id = f"MPK-{random.randint(1000, 9999)}"
            created_at = format_wib_now()
            sort_ts = time.time()

            with db_lock:
                conn = get_db()
                try:
                    cur = conn.cursor()
                    while cur.execute("SELECT 1 FROM aspirasi WHERE id = ?", (new_id,)).fetchone():
                        new_id = f"MPK-{random.randint(1000, 9999)}"
                    cur.execute(
                        """
                        INSERT INTO aspirasi (id, category, question, author_private_name, created_at, sort_ts, status, upvotes)
                        VALUES (?, ?, ?, ?, ?, ?, 'pending', 0)
                        """,
                        (new_id, category, question, author_name, created_at, sort_ts),
                    )
                    conn.commit()
                    row = cur.execute("SELECT * FROM aspirasi WHERE id = ?", (new_id,)).fetchone()
                    item = row_to_public_dict(row)
                finally:
                    conn.close()

            broadcast_sse("aspirasi_added", {"id": new_id})
            self.send_json(201, {"item": item})
            return

        # 4. Upvote aspirasi
        if path.startswith("/api/aspirasi/") and path.endswith("/upvote"):
            parts = path.strip("/").split("/")
            if len(parts) == 4:
                item_id = parts[2]
                with db_lock:
                    conn = get_db()
                    try:
                        cur = conn.cursor()
                        cur.execute("UPDATE aspirasi SET upvotes = upvotes + 1 WHERE id = ?", (item_id,))
                        if cur.rowcount == 0:
                            self.send_json(404, {"error": "Aspirasi tidak ditemukan."})
                            return
                        conn.commit()
                        upvotes = cur.execute("SELECT upvotes FROM aspirasi WHERE id = ?", (item_id,)).fetchone()[0]
                    finally:
                        conn.close()
                broadcast_sse("aspirasi_upvoted", {"id": item_id, "upvotes": upvotes})
                self.send_json(200, {"id": item_id, "upvotes": upvotes})
                return

        # 5. Admin Reset Demo Data
        if path == "/api/admin/reset":
            user = self.get_session_user()
            if not user or user["role"] != "admin":
                self.send_json(403, {"error": "Hanya Admin yang berhak mereset data demo."})
                return
            with db_lock:
                conn = get_db()
                try:
                    cur = conn.cursor()
                    cur.execute("DELETE FROM aspirasi")
                    seed_initial_questions(cur)
                    conn.commit()
                finally:
                    conn.close()
            broadcast_sse("aspirasi_reset", {})
            self.send_json(200, {"ok": True})
            return

        self.send_json(404, {"error": "Endpoint tidak ditemukan"})

    def do_PUT(self):
        parsed = urlparse(self.path)
        path = parsed.path

        # Answer or update status of aspirasi (Admin & Sekre)
        if path.startswith("/api/aspirasi/") and path.endswith("/answer"):
            user = self.get_session_user()
            if not user or user["role"] not in ("admin", "sekre"):
                self.send_json(401, {"error": "Harap login sebagai Admin atau Sekre terlebih dahulu."})
                return

            parts = path.strip("/").split("/")
            if len(parts) != 4:
                self.send_json(400, {"error": "URL tidak valid."})
                return

            item_id = parts[2]
            body = self.read_json_body()
            answer_text = str(body.get("answerText", "")).strip()
            status = str(body.get("status", "answered")).strip()
            answered_by = str(body.get("answeredBy", "")).strip() or (
                "Sekretariat MPK MAN 1 Jember" if user["role"] == "sekre" else "Pengurus MPK MAN 1 Jember"
            )

            if status not in ("answered", "in_review", "pending"):
                status = "answered"
            if not answer_text:
                self.send_json(400, {"error": "Teks jawaban tidak boleh kosong."})
                return

            answered_at = format_wib_now()

            with db_lock:
                conn = get_db()
                try:
                    cur = conn.cursor()
                    cur.execute(
                        """
                        UPDATE aspirasi
                        SET status = ?, official_answer = ?, answered_at = ?, answered_by = ?
                        WHERE id = ?
                        """,
                        (status, answer_text, answered_at, answered_by, item_id),
                    )
                    if cur.rowcount == 0:
                        self.send_json(404, {"error": "Aspirasi tidak ditemukan."})
                        return
                    conn.commit()
                    row = cur.execute("SELECT * FROM aspirasi WHERE id = ?", (item_id,)).fetchone()
                    item = row_to_public_dict(row)
                finally:
                    conn.close()

            broadcast_sse("aspirasi_answered", {"id": item_id})
            self.send_json(200, {"item": item})
            return

        self.send_json(404, {"error": "Endpoint tidak ditemukan"})

    def do_DELETE(self):
        parsed = urlparse(self.path)
        path = parsed.path

        # Delete aspirasi (Admin ONLY)
        if path.startswith("/api/aspirasi/"):
            user = self.get_session_user()
            if not user or user["role"] != "admin":
                self.send_json(403, {"error": "Akses ditolak: Hanya Admin yang berhak menghapus aspirasi."})
                return

            parts = path.strip("/").split("/")
            if len(parts) != 3:
                self.send_json(400, {"error": "URL tidak valid."})
                return

            item_id = parts[2]
            with db_lock:
                conn = get_db()
                try:
                    cur = conn.cursor()
                    cur.execute("DELETE FROM aspirasi WHERE id = ?", (item_id,))
                    if cur.rowcount == 0:
                        self.send_json(404, {"error": "Aspirasi tidak ditemukan."})
                        return
                    conn.commit()
                finally:
                    conn.close()

            broadcast_sse("aspirasi_deleted", {"id": item_id})
            self.send_json(200, {"ok": True, "id": item_id})
            return

        self.send_json(404, {"error": "Endpoint tidak ditemukan"})

    def handle_login(self):
        body = self.read_json_body()
        username = str(body.get("username", "")).lower().strip()
        password = str(body.get("password", "")).strip()
        client_ip = self.get_client_ip()
        attempt_key = f"{client_ip}:{username}"
        now = time.time()

        # Check rate limit / bruteforce lock
        with db_lock:
            conn = get_db()
            try:
                cur = conn.cursor()
                for key in (attempt_key, f"ip:{client_ip}"):
                    att = cur.execute("SELECT * FROM login_attempts WHERE attempt_key = ?", (key,)).fetchone()
                    if att and att["locked_until"] > now:
                        wait_sec = int(att["locked_until"] - now) + 1
                        self.send_json(
                            429,
                            {
                                "error": f"Terlalu banyak percobaan login gagal. Coba lagi dalam {wait_sec} detik.",
                                "retryAfter": wait_sec,
                            },
                        )
                        return

                user_row = cur.execute("SELECT * FROM users WHERE username = ?", (username,)).fetchone()
            finally:
                conn.close()

        valid = bool(user_row and verify_password(password, user_row["password_hash"]))

        if not valid:
            # Delay slightly to deter automated brute-force
            time.sleep(0.4)
            with db_lock:
                conn = get_db()
                try:
                    cur = conn.cursor()
                    remaining_attempts = MAX_LOGIN_ATTEMPTS
                    for key in (attempt_key, f"ip:{client_ip}"):
                        att = cur.execute("SELECT * FROM login_attempts WHERE attempt_key = ?", (key,)).fetchone()
                        if not att or (now - att["first_failed_at"] > ATTEMPT_WINDOW_SECONDS):
                            new_count = 1
                            first_ts = now
                            locked_until = 0
                        else:
                            new_count = att["failed_count"] + 1
                            first_ts = att["first_failed_at"]
                            locked_until = (now + LOCKOUT_SECONDS) if new_count >= MAX_LOGIN_ATTEMPTS else 0

                        cur.execute(
                            """
                            INSERT INTO login_attempts (attempt_key, failed_count, first_failed_at, locked_until)
                            VALUES (?, ?, ?, ?)
                            ON CONFLICT(attempt_key) DO UPDATE SET
                              failed_count = excluded.failed_count,
                              first_failed_at = excluded.first_failed_at,
                              locked_until = excluded.locked_until
                            """,
                            (key, new_count, first_ts, locked_until),
                        )
                        if key == attempt_key:
                            remaining_attempts = max(0, MAX_LOGIN_ATTEMPTS - new_count)
                    conn.commit()
                finally:
                    conn.close()

            if remaining_attempts == 0:
                self.send_json(
                    429,
                    {"error": f"Akun terkunci sementara selama {LOCKOUT_SECONDS // 60} menit karena terlalu banyak percobaan gagal."},
                )
            else:
                self.send_json(
                    401,
                    {"error": f"Username atau password salah. Sisa percobaan: {remaining_attempts}."},
                )
            return

        # Login success -> clear failed attempts & issue secure HttpOnly session
        raw_token = os.urandom(32).hex()
        t_hash = hash_token(raw_token)
        expires_at = now + SESSION_TTL_SECONDS

        with db_lock:
            conn = get_db()
            try:
                cur = conn.cursor()
                cur.execute("DELETE FROM login_attempts WHERE attempt_key IN (?, ?)", (attempt_key, f"ip:{client_ip}"))
                cur.execute("DELETE FROM sessions WHERE expires_at < ?", (now,))
                cur.execute(
                    "INSERT INTO sessions (token_hash, username, expires_at) VALUES (?, ?, ?)",
                    (t_hash, user_row["username"], expires_at),
                )
                conn.commit()
            finally:
                conn.close()

        cookie_str = f"mpk_session={raw_token}; Path=/; HttpOnly; SameSite=Lax; Max-Age={SESSION_TTL_SECONDS}"
        if self.is_https_request():
            cookie_str += "; Secure"

        user_data = {
            "username": user_row["username"],
            "role": user_row["role"],
            "name": user_row["name"],
            "roleTitle": user_row["role_title"],
            "badgeClass": user_row["badge_class"],
        }
        self.send_json(200, {"user": user_data}, extra_headers={"Set-Cookie": cookie_str})

    def handle_logout(self):
        cookie_header = self.headers.get("Cookie", "")
        if cookie_header:
            c = cookies.SimpleCookie()
            try:
                c.load(cookie_header)
                if "mpk_session" in c and c["mpk_session"].value:
                    t_hash = hash_token(c["mpk_session"].value)
                    with db_lock:
                        conn = get_db()
                        try:
                            conn.execute("DELETE FROM sessions WHERE token_hash = ?", (t_hash,))
                            conn.commit()
                        finally:
                            conn.close()
            except Exception:
                pass

        clear_cookie = "mpk_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0"
        if self.is_https_request():
            clear_cookie += "; Secure"
        self.send_json(200, {"ok": True}, extra_headers={"Set-Cookie": clear_cookie})


def update_user_password(username: str, new_password: str):
    init_db()
    u = username.lower().strip()
    with db_lock:
        conn = get_db()
        try:
            cur = conn.cursor()
            cur.execute("UPDATE users SET password_hash = ? WHERE username = ?", (hash_password(new_password), u))
            if cur.rowcount == 0:
                print(f"User '{u}' tidak ditemukan.")
                sys.exit(1)
            # Invalidate existing sessions for that user
            cur.execute("DELETE FROM sessions WHERE username = ?", (u,))
            conn.commit()
            print(f"Password untuk '{u}' berhasil diperbarui dengan PBKDF2-HMAC-SHA256 ({PBKDF2_ITERATIONS} iterasi)!")
        finally:
            conn.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="MPK MAN 1 JEMBER Backend Server")
    parser.add_argument("--port", type=int, default=PORT, help="Port server (default: 8080)")
    parser.add_argument("--set-password", nargs=2, metavar=("USERNAME", "NEW_PASSWORD"), help="Ubah password admin/sekre")
    args = parser.parse_args()

    if args.set_password:
        update_user_password(args.set_password[0], args.set_password[1])
        sys.exit(0)

    init_db()
    server = ThreadingHTTPServer(("0.0.0.0", args.port), MPKRequestHandler)
    print("=" * 60)
    print("  MPK MAN 1 JEMBER — Backend & Realtime Server Aktif!")
    print(f"  Database  : {DB_PATH}")
    print(f"  Lokal     : http://localhost:{args.port}")
    print(f"  Subfolder : /, /kotaksaran, /pengumuman")
    print("=" * 60)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nServer dihentikan.")
        server.shutdown()
