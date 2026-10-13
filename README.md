# 🏛️ Sultanate of Oman Inter-University Championship

An official, responsive public leaderboard and committee dashboard engineered for tracking university lead scores, podium honors, and weighted contributions across national academic and technical competitions.

---

## 🚀 Modern Architecture & Key Enhancements

### 1. Modern Institutional Aesthetics & UX
- **Refined Glassmorphic Navigation:** Frosted header with live season accreditation pulse.
- **Radial Spotlight Champion Pedestal:** Elevated honor pedestal for the National Champion with bespoke ambient illumination.
- **Tournament Discipline Leaders:** Instant spotlight strip highlighting the #1 ranked university across Hackathons, Cybersecurity CTF, AI, Robotics, and Debates.
- **Interactive Multi-Column Sorting:** Click any table header (Rank, Institution, Campus, Events, Avg Raw Score, Total Points) to toggle ascending/descending order.
- **Region & Category Filter Pills:** Filter institutions by *All*, *Podium Leaders*, *Muscat Region*, and *Regional Campuses*.
- **Head-to-Head Comparison Tool:** Select any two universities to view comparative total point deltas, rank margins, and event-by-event raw score advantages.
- **"What-If" Standing Simulator:** Interactive slider allowing students and faculty to test hypothetical tournament results and observe projected rank movements in real time.
- **CSV Data Export:** One-click download of accredited standings as an official CSV spreadsheet.
- **Global Keyboard Shortcuts:** Press `/` to focus instant search, `Esc` to dismiss all active modals.

---

## 🔒 Enterprise Security Hardening

- **Static Asset Path Traversal Protection:** Requests to server files (`server.py`, `test_api.py`), raw databases (`database.json`), and hidden directories are strictly denied with `403 Forbidden`.
- **Comprehensive Security Headers:**
  - `Content-Security-Policy` (CSP)
  - `X-Content-Type-Options: nosniff`
  - `X-Frame-Options: DENY`
  - `X-XSS-Protection: 1; mode=block`
  - `Referrer-Policy: strict-origin-when-cross-origin`
  - `Permissions-Policy: camera=(), microphone=(), geolocation=()`
- **Cryptographic Authentication:**
  - Salted SHA-256 password hashing with constant-time verification (`hmac.compare_digest`).
  - Configurable credentials via environment variables (`ADMIN_USERNAME`, `ADMIN_PASSWORD`, `ADMIN_SALT`).
- **Cryptographically Secure Session Tokens:** 256-bit entropy tokens (`secrets.token_hex(32)`) with automatic 2-hour TTL expiration.
- **Brute-Force & Rate-Limiting Protection:** IP-based throttling limiting failed login attempts to a maximum of 5 attempts per 5-minute window (`429 Too Many Requests`).
- **Rigorous Input Validation & XSS Defense:**
  - Strict score bounds (`0.0 <= score <= 100.0`) and multiplier limits (`0.5 <= weight <= 5.0`).
  - Maximum POST payload limit (1 MB) to prevent denial-of-service memory exhaustion.
  - Comprehensive client-side HTML entity escaping (`escapeHtml()`) across all dynamic fields.

---

## 🛠️ Project Structure

```
Competation-project/
├── index.html            # Public Dashboard (Spotlight, Podium, Table, Modals & Admin Panel)
├── static/
│   ├── app.js            # Engine (Compare, Simulator, CSV Export, Sorting, XSS Defense)
│   └── style.css         # Modern design tokens, glass navigation & pedestal spotlights
├── data/
│   └── database.json     # Accredited database of universities, competitions, and audit scores
├── server.py             # Python stdlib REST API & hardened static file web server
├── test_api.py           # Automated unit tests (Rankings, Auth, Sessions, Rate-limiting)
└── README.md
```

---

## 🚦 Quick Start

### 1. Launch the Server
```bash
python3 server.py
```
Server runs at: **http://localhost:8000**

### 2. View Student Dashboard
Open your browser and navigate to:
```
http://localhost:8000
```

### 3. Committee Administration
- Click **"Admin"** in the top navigation bar.
- **Username:** `admin`
- **Password:** `password123`

---

## 🧪 Automated Verification Suite
```bash
python3 test_api.py
```
All ranking mathematics, credential hashing, session life-cycles, string sanitization, and rate limiting tests execute with 100% pass rates.
