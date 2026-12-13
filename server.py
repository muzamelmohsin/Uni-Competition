#!/usr/bin/env python3
"""
Lightweight REST API & Secure Static File Server for Inter-University Leaderboard.
Zero external dependencies, runs directly on Python 3 standard library.
Hardened with enterprise security: session tokens, password hashing, rate limiting,
security headers, input sanitization, and path traversal protection.
"""

import http.server
import json
import os
import sys
import urllib.parse
import secrets
import hashlib
import hmac
import time
import re
import base64

PORT = 8000
DATA_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "data", "database.json")
STATIC_DIR = os.path.dirname(os.path.abspath(__file__))
LOGOS_DIR = os.path.join(STATIC_DIR, "static", "logos")

# Placement-based scoring rules: 1st = 5 pts, 2nd = 3 pts, 3rd = 1 pt
PLACEMENT_POINTS_MAP = {
    5.0: "1st Place",
    3.0: "2nd Place",
    1.0: "3rd Place",
}
ALLOWED_PLACEMENT_POINTS = set(PLACEMENT_POINTS_MAP.keys())

# Security: Configurable credentials & salt via environment variables
ADMIN_USERNAME = os.environ.get("ADMIN_USERNAME", "admin")
ADMIN_PASSWORD = os.environ.get("ADMIN_PASSWORD", "password123")
ADMIN_SALT = os.environ.get("ADMIN_SALT", "oman-unicup-secure-salt-2026")

def hash_password(password: str) -> str:
    """Computes SHA-256 salted hash of password."""
    return hashlib.sha256((password + ADMIN_SALT).encode("utf-8")).hexdigest()

ADMIN_PASSWORD_HASH = hash_password(ADMIN_PASSWORD)

def verify_credentials(username: str, password: str) -> bool:
    """Constant-time verification of credentials."""
    if not hmac.compare_digest(username.strip(), ADMIN_USERNAME):
        return False
    candidate_hash = hash_password(password)
    return hmac.compare_digest(candidate_hash, ADMIN_PASSWORD_HASH)

# Secure Session Store with Automatic Pruning (TTL: 2 hours)
SESSION_TTL_SECONDS = 7200
ADMIN_SESSIONS = {}  # token -> {"expires_at": float, "username": str}

def prune_expired_sessions():
    now = time.time()
    expired = [t for t, s in ADMIN_SESSIONS.items() if now > s["expires_at"]]
    for t in expired:
        ADMIN_SESSIONS.pop(t, None)

def create_session(username: str) -> str:
    prune_expired_sessions()
    token = secrets.token_hex(32)
    now = time.time()
    ADMIN_SESSIONS[token] = {
        "username": username,
        "expires_at": now + SESSION_TTL_SECONDS
    }
    return token

def validate_session(token: str) -> bool:
    if not token or token not in ADMIN_SESSIONS:
        return False
    session = ADMIN_SESSIONS[token]
    if time.time() > session["expires_at"]:
        del ADMIN_SESSIONS[token]
        return False
    return True

def revoke_session(token: str):
    ADMIN_SESSIONS.pop(token, None)

# Rate Limiting with Pruning (Max 5 attempts per IP per 5 minutes)
LOGIN_ATTEMPTS = {}  # ip -> [timestamps]
MAX_LOGIN_ATTEMPTS = 5
LOCKOUT_WINDOW = 300  # 5 minutes

def prune_rate_limits():
    now = time.time()
    stale_ips = []
    for ip, timestamps in LOGIN_ATTEMPTS.items():
        valid = [t for t in timestamps if now - t < LOCKOUT_WINDOW]
        if valid:
            LOGIN_ATTEMPTS[ip] = valid
        else:
            stale_ips.append(ip)
    for ip in stale_ips:
        LOGIN_ATTEMPTS.pop(ip, None)

def is_ip_rate_limited(ip: str) -> bool:
    prune_rate_limits()
    now = time.time()
    attempts = [t for t in LOGIN_ATTEMPTS.get(ip, []) if now - t < LOCKOUT_WINDOW]
    LOGIN_ATTEMPTS[ip] = attempts
    return len(attempts) >= MAX_LOGIN_ATTEMPTS

def record_failed_attempt(ip: str):
    prune_rate_limits()
    now = time.time()
    attempts = [t for t in LOGIN_ATTEMPTS.get(ip, []) if now - t < LOCKOUT_WINDOW]
    attempts.append(now)
    LOGIN_ATTEMPTS[ip] = attempts

def clear_failed_attempts(ip: str):
    LOGIN_ATTEMPTS.pop(ip, None)


def load_data():
    if not os.path.exists(DATA_FILE):
        os.makedirs(os.path.dirname(DATA_FILE), exist_ok=True)
        initial = {
            "universities": [],
            "competitions": [],
            "university_scores": []
        }
        save_data(initial)
        return initial
    try:
        with open(DATA_FILE, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception as e:
        print(f"Error loading {DATA_FILE}: {e}", file=sys.stderr)
        return {"universities": [], "competitions": [], "university_scores": []}

def save_data(data):
    with open(DATA_FILE, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2, ensure_ascii=False)

def sanitize_string(val: str, max_length: int = 120) -> str:
    """Strips dangerous control characters and limits length."""
    if not isinstance(val, str):
        return ""
    clean = re.sub(r'[\x00-\x1f\x7f-\x9f]', '', val).strip()
    return clean[:max_length]

def validate_url(url: str, max_length: int = 300) -> str:
    """Strictly validates HTTP/HTTPS URLs or safe local uploaded logo paths to prevent XSS/SSRF."""
    clean = sanitize_string(url, max_length)
    if not clean:
        return ""
    if clean.startswith("https://") or clean.startswith("http://"):
        return clean
    if re.fullmatch(r"/static/logos/[a-zA-Z0-9_-]+\.(png|jpg|jpeg|webp|gif)", clean):
        return clean
    return ""


def detect_image_extension(raw_bytes: bytes) -> str:
    """Verifies image magic bytes and returns a safe file extension, or empty string if invalid."""
    if raw_bytes.startswith(b"\x89PNG\r\n\x1a\n"):
        return "png"
    if raw_bytes.startswith(b"\xff\xd8\xff"):
        return "jpg"
    if raw_bytes.startswith(b"GIF87a") or raw_bytes.startswith(b"GIF89a"):
        return "gif"
    if len(raw_bytes) >= 12 and raw_bytes[:4] == b"RIFF" and raw_bytes[8:12] == b"WEBP":
        return "webp"
    return ""

def recalculate_rankings(data, save=True):
    """
    Recalculates total points and ranks for all universities.
    totalPoints = sum(score.pointsEarned * competition.weight)
    """
    comp_map = {c["id"]: float(c.get("weight", 1.0)) for c in data.get("competitions", [])}
    
    uni_points = {u["id"]: 0.0 for u in data.get("universities", [])}
    
    for score in data.get("university_scores", []):
        u_id = score.get("universityId")
        c_id = score.get("competitionId")
        pts = float(score.get("pointsEarned", 0))
        weight = comp_map.get(c_id, 1.0)
        weighted_points = round(pts * weight, 2)
        if u_id in uni_points:
            uni_points[u_id] = round(uni_points[u_id] + weighted_points, 2)
            
    for u in data.get("universities", []):
        u["totalPoints"] = uni_points.get(u["id"], 0.0)

    # Sort universities by totalPoints descending
    sorted_unis = sorted(data["universities"], key=lambda x: x["totalPoints"], reverse=True)
    
    # Assign ranks (handling ties)
    for i, uni in enumerate(sorted_unis):
        if i > 0 and sorted_unis[i]["totalPoints"] == sorted_unis[i - 1]["totalPoints"]:
            uni["rank"] = sorted_unis[i - 1]["rank"]
        else:
            uni["rank"] = i + 1

    data["universities"] = sorted_unis
    if save:
        save_data(data)
    return data

def get_leaderboard_payload():
    data = load_data()
    data = recalculate_rankings(data)
    
    comp_dict = {c["id"]: c for c in data.get("competitions", [])}
    
    enriched = []
    for uni in data.get("universities", []):
        scores_for_uni = [
            s for s in data.get("university_scores", []) if s.get("universityId") == uni["id"]
        ]
        breakdown = []
        for s in scores_for_uni:
            c = comp_dict.get(s.get("competitionId"), {"title": "Tournament", "weight": 1.0, "category": "General"})
            raw = float(s.get("pointsEarned", 0))
            w = float(c.get("weight", 1.0))
            breakdown.append({
                "scoreId": s.get("id"),
                "competitionId": s.get("competitionId"),
                "competitionTitle": c.get("title"),
                "competitionCategory": c.get("category", "General"),
                "competitionWeight": w,
                "placement": PLACEMENT_POINTS_MAP.get(raw, ""),
                "pointsEarned": raw,
                "weightedPoints": round(raw * w, 2)
            })
            
        enriched.append({
            "id": uni["id"],
            "name": uni["name"],
            "shortName": uni.get("shortName", ""),
            "arabicName": uni.get("arabicName", ""),
            "city": uni.get("city", ""),
            "logoUrl": uni.get("logoUrl", ""),
            "totalPoints": uni.get("totalPoints", 0.0),
            "rank": uni.get("rank", 999),
            "scoresCount": len(breakdown),
            "breakdown": breakdown
        })
        
    return {
        "universities": enriched,
        "competitions": data.get("competitions", []),
        "scores": data.get("university_scores", []),
        "sponsors": data.get("sponsors", []),
        "site": data.get("site", {"logoUrl": ""})
    }


class LeaderboardHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=STATIC_DIR, **kwargs)

    def _apply_security_headers(self):
        """Attaches security headers to every HTTP response."""
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("X-XSS-Protection", "1; mode=block")
        self.send_header("Referrer-Policy", "strict-origin-when-cross-origin")
        self.send_header("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
        self.send_header(
            "Content-Security-Policy",
            "default-src 'self'; "
            "script-src 'self' 'unsafe-inline' https://cdn.tailwindcss.com; "
            "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "
            "font-src 'self' https://fonts.gstatic.com; "
            "img-src 'self' data: https:; "
            "connect-src 'self';"
        )

    def _send_json(self, status_code, payload):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status_code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self._apply_security_headers()
        self.end_headers()
        self.wfile.write(body)

    def _check_auth(self):
        auth_header = self.headers.get("Authorization", "")
        if auth_header.startswith("Bearer "):
            token = auth_header.split(" ")[1].strip()
            return validate_session(token)
        return False

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "null")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS, HEAD")
        self._apply_security_headers()
        self.end_headers()

    def _is_safe_path(self, path):
        # Normalize and resolve relative paths
        norm_path = os.path.normpath(urllib.parse.unquote(path))
        if (
            norm_path.startswith("/.") or
            "/." in norm_path or
            norm_path.endswith(".py") or
            norm_path.endswith(".json") or
            norm_path.endswith(".md") or
            norm_path.startswith("/data") or
            norm_path.startswith("/__")
        ):
            return False
        if norm_path not in ["/", "/index.html", "/favicon.ico"] and not norm_path.startswith("/static/"):
            return False
        return True

    def do_HEAD(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        if not self._is_safe_path(path):
            self.send_error(403, "Access forbidden.")
            return
        super().do_HEAD()

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path

        # REST API endpoints
        if path == "/api/leaderboard":
            payload = get_leaderboard_payload()
            self._send_json(200, {"success": True, "data": payload})
            return
        elif path == "/api/competitions":
            data = load_data()
            self._send_json(200, {"success": True, "competitions": data.get("competitions", [])})
            return
        elif path == "/api/universities":
            data = load_data()
            self._send_json(200, {"success": True, "universities": data.get("universities", [])})
            return
        elif path == "/api/auth/status":
            is_authed = self._check_auth()
            self._send_json(200, {"authenticated": is_authed})
            return

        # Security Whitelist for Static File Serving
        if not self._is_safe_path(path):
            self.send_error(403, "Access to requested resource is forbidden.")
            return

        super().do_GET()

    def end_headers(self):
        self._apply_security_headers()
        super().end_headers()

    def do_POST(self):
        client_ip = self.client_address[0] if self.client_address else "unknown"
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path

        content_type = self.headers.get("Content-Type", "")
        if not content_type.startswith("application/json"):
            self._send_json(415, {"success": False, "error": "Content-Type must be application/json"})
            return

        # Enforce maximum payload size (3 MB for logo uploads, 1 MB for standard JSON)
        max_payload = 3 * 1024 * 1024 if path == "/api/upload-logo" else 1024 * 1024
        content_len = int(self.headers.get("Content-Length", 0))
        if content_len > max_payload:
            limit_label = "3MB" if path == "/api/upload-logo" else "1MB"
            self._send_json(413, {"success": False, "error": f"Payload exceeds {limit_label} limit"})
            return

        body_bytes = self.rfile.read(content_len) if content_len > 0 else b"{}"
        try:
            body = json.loads(body_bytes.decode("utf-8")) if body_bytes else {}
        except Exception:
            self._send_json(400, {"success": False, "error": "Invalid JSON format"})
            return

        # LOGIN ENDPOINT (Rate-limited & Constant-time check)
        if path == "/api/auth/login":
            if is_ip_rate_limited(client_ip):
                self._send_json(429, {"success": False, "error": "Too many failed attempts. Try again in 5 minutes."})
                return

            username = sanitize_string(body.get("username", ""))
            password = str(body.get("password", ""))

            if verify_credentials(username, password):
                clear_failed_attempts(client_ip)
                token = create_session(username)
                self._send_json(200, {"success": True, "token": token, "message": "Authenticated successfully"})
            else:
                record_failed_attempt(client_ip)
                self._send_json(401, {"success": False, "error": "Invalid committee credentials"})
            return

        # LOGOUT ENDPOINT
        if path == "/api/auth/logout":
            auth_header = self.headers.get("Authorization", "")
            if auth_header.startswith("Bearer "):
                token = auth_header.split(" ")[1].strip()
                revoke_session(token)
            self._send_json(200, {"success": True, "message": "Signed out successfully"})
            return

        # PROTECTED ROUTES: require valid, unexpired session token
        if not self._check_auth():
            self._send_json(401, {"success": False, "error": "Unauthorized session. Please authenticate."})
            return

        # UPLOAD UNIVERSITY LOGO (PNG / JPG / WEBP / GIF, max 2MB decoded)
        if path == "/api/upload-logo":
            data_url = body.get("dataUrl", "")
            if not isinstance(data_url, str):
                self._send_json(400, {"success": False, "error": "Invalid image payload"})
                return
            match = re.match(r"^data:image/(png|jpeg|jpg|webp|gif);base64,([A-Za-z0-9+/=\s]+)$", data_url.strip())
            if not match:
                self._send_json(400, {"success": False, "error": "Unsupported image format. Use PNG, JPG, WEBP, or GIF."})
                return
            try:
                raw_bytes = base64.b64decode(match.group(2), validate=True)
            except Exception:
                self._send_json(400, {"success": False, "error": "Corrupted base64 image data"})
                return

            if len(raw_bytes) == 0 or len(raw_bytes) > 2 * 1024 * 1024:
                self._send_json(400, {"success": False, "error": "Image size must be under 2 MB"})
                return

            ext = detect_image_extension(raw_bytes)
            if not ext:
                self._send_json(400, {"success": False, "error": "File content is not a valid PNG, JPG, WEBP, or GIF image"})
                return

            os.makedirs(LOGOS_DIR, exist_ok=True)
            filename = f"logo-{secrets.token_hex(8)}.{ext}"
            filepath = os.path.join(LOGOS_DIR, filename)
            with open(filepath, "wb") as f:
                f.write(raw_bytes)

            self._send_json(200, {"success": True, "logoUrl": f"/static/logos/{filename}"})
            return

        data = load_data()

        # MANAGE UNIVERSITIES
        if path == "/api/universities":
            name = sanitize_string(body.get("name", ""), max_length=120)
            short_name = sanitize_string(body.get("shortName", ""), max_length=12).upper()
            arabic_name = sanitize_string(body.get("arabicName", ""), max_length=120)
            city = sanitize_string(body.get("city", ""), max_length=60)
            logo_url = validate_url(body.get("logoUrl", ""))

            if not name:
                self._send_json(400, {"success": False, "error": "University name is required"})
                return

            uni_id = sanitize_string(body.get("id", ""), max_length=40) or f"uni-{secrets.token_hex(4)}"

            found = False
            for u in data["universities"]:
                if u["id"] == uni_id:
                    u["name"] = name
                    if "shortName" in body:
                        u["shortName"] = short_name
                    if "arabicName" in body:
                        u["arabicName"] = arabic_name
                    if "city" in body:
                        u["city"] = city
                    if "logoUrl" in body:
                        u["logoUrl"] = logo_url
                    found = True
                    break

            if not found:
                data["universities"].append({
                    "id": uni_id,
                    "name": name,
                    "shortName": short_name,
                    "arabicName": arabic_name,
                    "city": city or "Muscat",
                    "logoUrl": logo_url,
                    "totalPoints": 0,
                    "rank": len(data["universities"]) + 1
                })

            data = recalculate_rankings(data)
            msg = "Institution updated" if found else "Institution registered"
            self._send_json(200, {"success": True, "message": msg, "id": uni_id})
            return

        # MANAGE COMPETITIONS
        elif path == "/api/competitions":
            title = sanitize_string(body.get("title", ""), max_length=120)
            arabic_title = sanitize_string(body.get("arabicTitle", ""), max_length=120)
            category = sanitize_string(body.get("category", "General"), max_length=50)

            try:
                weight = float(body.get("weight", 1.0))
            except (ValueError, TypeError):
                weight = 1.0

            # Weight bounds: 0.5x to 5.0x
            if weight < 0.5 or weight > 5.0:
                self._send_json(400, {"success": False, "error": "Multiplier must be between 0.5 and 5.0"})
                return

            if not title:
                self._send_json(400, {"success": False, "error": "Discipline title is required"})
                return

            comp_id = sanitize_string(body.get("id", ""), max_length=40) or f"comp-{secrets.token_hex(4)}"

            found = False
            for c in data["competitions"]:
                if c["id"] == comp_id:
                    c["title"] = title
                    if "arabicTitle" in body:
                        c["arabicTitle"] = arabic_title
                    if "category" in body:
                        c["category"] = category or "General"
                    c["weight"] = weight
                    found = True
                    break

            if not found:
                data["competitions"].append({
                    "id": comp_id,
                    "title": title,
                    "arabicTitle": arabic_title,
                    "category": category,
                    "weight": weight
                })

            data = recalculate_rankings(data)
            msg = "Discipline updated & rankings recalculated" if found else "Discipline created"
            self._send_json(200, {"success": True, "message": msg, "id": comp_id})
            return

        # RECORD SCORES (Strict validation)
        elif path == "/api/scores":
            uni_id = sanitize_string(body.get("universityId", ""), max_length=40)
            comp_id = sanitize_string(body.get("competitionId", ""), max_length=40)

            try:
                pts = float(body.get("pointsEarned", 0))
            except (ValueError, TypeError):
                pts = 0.0

            if not uni_id or not comp_id:
                self._send_json(400, {"success": False, "error": "University and tournament IDs required"})
                return

            # Placement points validation: 1st = 5, 2nd = 3, 3rd = 1
            if pts not in ALLOWED_PLACEMENT_POINTS:
                self._send_json(400, {"success": False, "error": "Points must be 5 (1st Place), 3 (2nd Place), or 1 (3rd Place)"})
                return

            # Ensure university and competition actually exist
            uni_exists = any(u["id"] == uni_id for u in data["universities"])
            comp_exists = any(c["id"] == comp_id for c in data["competitions"])
            if not uni_exists or not comp_exists:
                self._send_json(404, {"success": False, "error": "University or competition not found in registry"})
                return

            # Create or update score while preventing duplicate universities or repeated placements per competition
            score_id = sanitize_string(body.get("id", ""), max_length=40)
            place_label = PLACEMENT_POINTS_MAP.get(pts, f"{pts} pts")

            if score_id:
                target_score = next((s for s in data["university_scores"] if s["id"] == score_id), None)
                if not target_score:
                    self._send_json(404, {"success": False, "error": "Score entry not found"})
                    return

                other_comp_scores = [
                    s for s in data["university_scores"]
                    if s["id"] != score_id and s["competitionId"] == comp_id
                ]
                if any(float(s.get("pointsEarned", 0)) == pts for s in other_comp_scores):
                    self._send_json(409, {"success": False, "error": f"{place_label} has already been awarded for this competition"})
                    return

                target_score["universityId"] = uni_id
                target_score["competitionId"] = comp_id
                target_score["pointsEarned"] = round(pts, 1)
            else:
                comp_scores = [
                    s for s in data["university_scores"]
                    if s["competitionId"] == comp_id
                ]
                used_places = {float(s.get("pointsEarned", 0)) for s in comp_scores}
                if ALLOWED_PLACEMENT_POINTS.issubset(used_places):
                    self._send_json(409, {"success": False, "error": "This competition is already finished (1st, 2nd, and 3rd places recorded)"})
                    return
                if pts in used_places:
                    self._send_json(409, {"success": False, "error": f"{place_label} has already been awarded for this competition"})
                    return

                data["university_scores"].append({
                    "id": f"score-{secrets.token_hex(4)}",
                    "universityId": uni_id,
                    "competitionId": comp_id,
                    "pointsEarned": round(pts, 1)
                })

            data = recalculate_rankings(data)
            final_comp_places = {
                float(s.get("pointsEarned", 0))
                for s in data["university_scores"]
                if s["competitionId"] == comp_id
            }
            comp_finished = ALLOWED_PLACEMENT_POINTS.issubset(final_comp_places)
            if score_id:
                msg = "Score updated & rankings recalculated"
            elif comp_finished:
                msg = "Score saved — competition is now finished!"
            else:
                msg = "Score verified & rankings updated"
            self._send_json(200, {"success": True, "message": msg, "competitionFinished": comp_finished})
            return

        # DELETE INSTITUTION
        elif path == "/api/delete/university":
            uni_id = sanitize_string(body.get("id", ""), max_length=40)
            data["universities"] = [u for u in data["universities"] if u["id"] != uni_id]
            data["university_scores"] = [s for s in data["university_scores"] if s["universityId"] != uni_id]
            data = recalculate_rankings(data)
            self._send_json(200, {"success": True, "message": "Institution removed from league"})
            return

        # DELETE COMPETITION
        elif path == "/api/delete/competition":
            comp_id = sanitize_string(body.get("id", ""), max_length=40)
            data["competitions"] = [c for c in data["competitions"] if c["id"] != comp_id]
            data["university_scores"] = [s for s in data["university_scores"] if s["competitionId"] != comp_id]
            data = recalculate_rankings(data)
            self._send_json(200, {"success": True, "message": "Discipline removed"})
            return

        # DELETE SCORE ENTRY
        elif path == "/api/delete/score":
            score_id = sanitize_string(body.get("id", ""), max_length=40)
            data["university_scores"] = [s for s in data["university_scores"] if s["id"] != score_id]
            data = recalculate_rankings(data)
            self._send_json(200, {"success": True, "message": "Score entry deleted"})
            return

        # MANAGE PARTNERS & SPONSORS
        elif path == "/api/sponsors":
            name = sanitize_string(body.get("name", ""), max_length=120)
            tier = sanitize_string(body.get("tier", ""), max_length=60)
            logo_url = validate_url(body.get("logoUrl", ""))

            if not name:
                self._send_json(400, {"success": False, "error": "Partner or sponsor name is required"})
                return

            data.setdefault("sponsors", [])
            sponsor_id = sanitize_string(body.get("id", ""), max_length=40) or f"sponsor-{secrets.token_hex(4)}"

            found = False
            for sp in data["sponsors"]:
                if sp["id"] == sponsor_id:
                    sp["name"] = name
                    if "tier" in body:
                        sp["tier"] = tier
                    if "logoUrl" in body:
                        sp["logoUrl"] = logo_url
                    found = True
                    break

            if not found:
                data["sponsors"].append({
                    "id": sponsor_id,
                    "name": name,
                    "tier": tier,
                    "logoUrl": logo_url
                })

            save_data(data)
            msg = "Partner / Sponsor updated" if found else "Partner / Sponsor added"
            self._send_json(200, {"success": True, "message": msg, "id": sponsor_id})
            return

        # DELETE PARTNER / SPONSOR
        elif path == "/api/delete/sponsor":
            sponsor_id = sanitize_string(body.get("id", ""), max_length=40)
            data["sponsors"] = [sp for sp in data.get("sponsors", []) if sp["id"] != sponsor_id]
            save_data(data)
            self._send_json(200, {"success": True, "message": "Partner / Sponsor removed"})
            return

        # SITE BRANDING / MENU BAR LOGO SETTINGS
        elif path == "/api/settings":
            logo_url = validate_url(body.get("logoUrl", ""))
            site = data.setdefault("site", {})
            site["logoUrl"] = logo_url
            save_data(data)
            msg = "Menu bar logo updated" if logo_url else "Menu bar logo cleared"
            self._send_json(200, {"success": True, "message": msg, "site": site})
            return

        self._send_json(404, {"error": "Endpoint not found"})


if __name__ == "__main__":
    recalculate_rankings(load_data())
    print(f"🔒 Starting Hardened Inter-University Leaderboard Server on http://localhost:{PORT}")
    server = http.server.ThreadingHTTPServer(("0.0.0.0", PORT), LeaderboardHandler)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down server.")
        server.server_close()
