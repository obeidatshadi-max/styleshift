"""Reports the call's transcript to the StyleShift app when the call ends.

The app stores a live call's result only from this report: the browser's own copy of the
transcript is used for feedback, never saved. The report is signed with the token the app
minted for this rep, doctor and session (body["report"], from /api/pipecat/session).
"""
import json
import urllib.request

MAX_TURNS = 200  # the app rejects longer transcripts
MAX_TURN_CHARS = 2000  # ...and longer lines
ROLES = {"user": "rep", "assistant": "doctor"}


def _text(content):
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        return " ".join(
            part.get("text", "") for part in content
            if isinstance(part, dict) and part.get("type") == "text" and isinstance(part.get("text"), str)
        )
    return ""


def transcript_from_messages(messages):
    """The rep's and the doctor's lines from the LLM context, oldest first.

    System and developer messages (the persona prompt, the "start now" cue) are left out.
    Consecutive lines from the same speaker are joined into one turn.
    """
    turns = []
    for message in messages or []:
        if not isinstance(message, dict):
            continue
        role = ROLES.get(message.get("role"))
        text = " ".join(_text(message.get("content")).split())
        if not role or not text:
            continue
        if turns and turns[-1]["role"] == role:
            turns[-1]["text"] = f'{turns[-1]["text"]} {text}'
        else:
            turns.append({"role": role, "text": text})
    for turn in turns:
        turn["text"] = turn["text"][:MAX_TURN_CHARS]
    return turns[:MAX_TURNS]


def report_settings(body):
    """The report target from the session body, or None when the app sent none."""
    report = (body or {}).get("report") if isinstance(body, dict) else None
    if not isinstance(report, dict):
        return None
    if not all(isinstance(report.get(k), str) and report.get(k) for k in ("sessionId", "botToken", "callbackBaseUrl")):
        return None
    return report


def send_report(report, transcript, lang, difficulty, timeout=30):
    """POSTs the transcript; returns the HTTP status, or None when the app could not be reached."""
    payload = json.dumps({
        "sessionId": report["sessionId"], "transcript": transcript, "lang": lang, "difficulty": difficulty,
    }).encode("utf-8")
    request = urllib.request.Request(
        report["callbackBaseUrl"].rstrip("/") + "/api/voice-partner/live-transcript",
        data=payload, method="POST",
        headers={"content-type": "application/json", "authorization": f'Bearer {report["botToken"]}'},
    )
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            return response.status
    except urllib.error.HTTPError as error:
        return error.code
    except (urllib.error.URLError, TimeoutError, OSError):
        return None
