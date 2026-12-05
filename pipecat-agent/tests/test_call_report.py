import json
import threading
import unittest
from http.server import BaseHTTPRequestHandler, HTTPServer

from call_report import MAX_TURN_CHARS, MAX_TURNS, report_settings, send_report, transcript_from_messages

REPORT = {"sessionId": "s-1", "botToken": "tok", "callbackBaseUrl": "http://127.0.0.1:0"}


class TranscriptTests(unittest.TestCase):
    def test_keeps_rep_and_doctor_lines_and_drops_prompts(self):
        messages = [
            {"role": "system", "content": "persona prompt"},
            {"role": "developer", "content": "Start the practice now"},
            {"role": "assistant", "content": "Why should I switch?"},
            {"role": "user", "content": [{"type": "text", "text": "Which outcomes"}, {"type": "input_audio", "data": "x"}]},
            {"role": "user", "content": " matter to you? "},
            {"role": "tool", "content": "ignored"},
        ]
        self.assertEqual(transcript_from_messages(messages), [
            {"role": "doctor", "text": "Why should I switch?"},
            {"role": "rep", "text": "Which outcomes matter to you?"},
        ])

    def test_keeps_a_last_rep_line_with_no_reply(self):
        turns = transcript_from_messages([{"role": "assistant", "content": "Hi"}, {"role": "user", "content": "Hello"}])
        self.assertEqual(turns[-1], {"role": "rep", "text": "Hello"})

    def test_skips_empty_and_malformed_entries(self):
        self.assertEqual(transcript_from_messages([None, "x", {"role": "user", "content": "   "}, {"role": "user", "content": 5}]), [])
        self.assertEqual(transcript_from_messages(None), [])

    def test_stays_inside_the_app_limits(self):
        long_line = [{"role": "user", "content": "a" * (MAX_TURN_CHARS + 50)}]
        self.assertEqual(len(transcript_from_messages(long_line)[0]["text"]), MAX_TURN_CHARS)
        many = [{"role": "user" if i % 2 else "assistant", "content": f"line {i}"} for i in range(MAX_TURNS + 20)]
        self.assertEqual(len(transcript_from_messages(many)), MAX_TURNS)


class SettingsTests(unittest.TestCase):
    def test_needs_all_three_fields(self):
        self.assertEqual(report_settings({"report": REPORT}), REPORT)
        for body in (None, [], {}, {"report": "x"}, {"report": {**REPORT, "botToken": ""}}):
            with self.subTest(body=body):
                self.assertIsNone(report_settings(body))


class SendTests(unittest.TestCase):
    def test_posts_the_transcript_with_the_bearer_token(self):
        seen = {}

        class Handler(BaseHTTPRequestHandler):
            def do_POST(self):
                seen["path"] = self.path
                seen["auth"] = self.headers["authorization"]
                seen["body"] = json.loads(self.rfile.read(int(self.headers["content-length"])))
                self.send_response(200)
                self.end_headers()

            def log_message(self, *args):
                pass

        server = HTTPServer(("127.0.0.1", 0), Handler)
        thread = threading.Thread(target=server.handle_request)
        thread.start()
        report = {**REPORT, "callbackBaseUrl": f"http://127.0.0.1:{server.server_port}/"}
        status = send_report(report, [{"role": "rep", "text": "Hi"}], "ar", "realistic", timeout=5)
        thread.join(5)
        server.server_close()
        self.assertEqual(status, 200)
        self.assertEqual(seen["path"], "/api/voice-partner/live-transcript")
        self.assertEqual(seen["auth"], "Bearer tok")
        self.assertEqual(seen["body"], {"sessionId": "s-1", "transcript": [{"role": "rep", "text": "Hi"}], "lang": "ar", "difficulty": "realistic"})

    def test_unreachable_app_returns_none(self):
        self.assertIsNone(send_report({**REPORT, "callbackBaseUrl": "http://127.0.0.1:9"}, [], "en", "realistic", timeout=2))


if __name__ == "__main__":
    unittest.main()
