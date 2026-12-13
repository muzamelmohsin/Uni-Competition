#!/usr/bin/env python3
"""
Automated Verification Suite for Leaderboard Application.
Tests ranking mathematics, tie-breaking, security sessions, rate-limiting, credentials, and URL validation.
"""

import unittest
from server import (
    recalculate_rankings,
    verify_credentials,
    create_session,
    validate_session,
    revoke_session,
    is_ip_rate_limited,
    record_failed_attempt,
    clear_failed_attempts,
    sanitize_string,
    validate_url
)

class TestLeaderboardLogic(unittest.TestCase):
    def setUp(self):
        self.mock_data = {
            "universities": [
                {"id": "u1", "name": "Uni Alpha", "logoUrl": "", "totalPoints": 0, "rank": 0},
                {"id": "u2", "name": "Uni Beta", "logoUrl": "", "totalPoints": 0, "rank": 0},
                {"id": "u3", "name": "Uni Gamma", "logoUrl": "", "totalPoints": 0, "rank": 0}
            ],
            "competitions": [
                {"id": "c1", "title": "Hackathon", "weight": 1.0},
                {"id": "c2", "title": "Quiz", "weight": 1.0}
            ],
            "university_scores": [
                {"id": "s1", "universityId": "u1", "competitionId": "c1", "pointsEarned": 5},
                {"id": "s2", "universityId": "u1", "competitionId": "c2", "pointsEarned": 1},
                {"id": "s3", "universityId": "u2", "competitionId": "c1", "pointsEarned": 3},
                {"id": "s4", "universityId": "u2", "competitionId": "c2", "pointsEarned": 3},
                {"id": "s5", "universityId": "u3", "competitionId": "c1", "pointsEarned": 1}
            ]
        }

    def test_ranking_and_weights_calculation(self):
        res = recalculate_rankings(self.mock_data, save=False)
        unis = {u["id"]: u for u in res["universities"]}

        # 1st=5, 2nd=3, 3rd=1 => u1: 5+1=6, u2: 3+3=6, u3: 1
        self.assertEqual(unis["u1"]["totalPoints"], 6.0)
        self.assertEqual(unis["u2"]["totalPoints"], 6.0)
        self.assertEqual(unis["u3"]["totalPoints"], 1.0)

        # Ties should share rank 1
        self.assertEqual(unis["u1"]["rank"], 1)
        self.assertEqual(unis["u2"]["rank"], 1)
        self.assertEqual(unis["u3"]["rank"], 3)

    def test_security_credentials_and_sessions(self):
        # Valid credentials
        self.assertTrue(verify_credentials("admin", "password123"))
        # Invalid credentials
        self.assertFalse(verify_credentials("admin", "wrongpassword"))
        self.assertFalse(verify_credentials("attacker", "password123"))

        # Session token creation and validation
        token = create_session("admin")
        self.assertTrue(validate_session(token))
        self.assertFalse(validate_session("fake-token-123"))

        # Revocation
        revoke_session(token)
        self.assertFalse(validate_session(token))

    def test_sanitization_and_url_validation(self):
        dirty = "<script>alert('xss')</script>\x00\x08Test University"
        clean = sanitize_string(dirty, max_length=50)
        self.assertNotIn("\x00", clean)
        self.assertNotIn("\x08", clean)
        self.assertTrue(len(clean) <= 50)

        # URL validation: allow http and https, reject dangerous schemes
        self.assertEqual(validate_url("https://example.com/logo.png"), "https://example.com/logo.png")
        self.assertEqual(validate_url("http://example.com/logo.png"), "http://example.com/logo.png")
        self.assertEqual(validate_url("javascript:alert(1)"), "")
        self.assertEqual(validate_url("data:text/html,<script>"), "")
        self.assertEqual(validate_url("file:///etc/passwd"), "")

    def test_rate_limiting(self):
        test_ip = "192.168.1.100"
        clear_failed_attempts(test_ip)
        self.assertFalse(is_ip_rate_limited(test_ip))

        for _ in range(5):
            record_failed_attempt(test_ip)

        self.assertTrue(is_ip_rate_limited(test_ip))
        clear_failed_attempts(test_ip)
        self.assertFalse(is_ip_rate_limited(test_ip))

if __name__ == "__main__":
    unittest.main()
