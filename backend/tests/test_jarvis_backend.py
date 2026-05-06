"""Backend tests for JARVIS app - covers health, sessions, messages, chat, intent, memories."""
import base64
import io
import os
import time
import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL", "https://reactive-jarvis.preview.emergentagent.com").rstrip("/")
API = f"{BASE_URL}/api"


def _make_real_image_b64():
    """Create a real PNG with visual features (gradient + shapes) -> base64 string."""
    try:
        from PIL import Image, ImageDraw
    except Exception:
        pytest.skip("Pillow not installed")
    img = Image.new("RGB", (320, 200), (10, 20, 40))
    d = ImageDraw.Draw(img)
    # gradient-like bars
    for x in range(0, 320, 10):
        d.rectangle([x, 0, x + 5, 200], fill=(min(255, x), 80, 255 - min(255, x)))
    # some shapes - text-like rectangles + circles
    d.rectangle([20, 30, 300, 60], fill=(255, 255, 255), outline=(0, 0, 0))
    d.rectangle([20, 80, 200, 110], fill=(220, 220, 220), outline=(0, 0, 0))
    d.ellipse([240, 120, 300, 180], fill=(255, 200, 0), outline=(0, 0, 0))
    d.line([(0, 0), (320, 200)], fill=(255, 0, 0), width=3)
    d.line([(0, 200), (320, 0)], fill=(0, 255, 0), width=3)
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return base64.b64encode(buf.getvalue()).decode("ascii")


# --- Health ---
class TestHealth:
    def test_health(self):
        r = requests.get(f"{API}/health", timeout=15)
        assert r.status_code == 200
        data = r.json()
        assert data["status"] == "ok"
        assert data["has_emergent_key"] is True

    def test_root(self):
        r = requests.get(f"{API}/", timeout=15)
        assert r.status_code == 200
        assert "message" in r.json()


# --- Sessions ---
class TestSessions:
    def test_session_crud(self):
        r = requests.post(f"{API}/sessions", json={"title": "TEST_session_1", "personality": "engineer"}, timeout=15)
        assert r.status_code == 200, r.text
        s = r.json()
        assert s["title"] == "TEST_session_1"
        assert s["personality"] == "engineer"
        assert "id" in s
        sid = s["id"]

        # list
        r2 = requests.get(f"{API}/sessions", timeout=15)
        assert r2.status_code == 200
        lst = r2.json()
        assert any(x["id"] == sid for x in lst)
        # No _id leakage
        for x in lst:
            assert "_id" not in x

        # delete
        r3 = requests.delete(f"{API}/sessions/{sid}", timeout=15)
        assert r3.status_code == 200
        assert r3.json().get("ok") is True

        r4 = requests.get(f"{API}/sessions", timeout=15)
        assert all(x["id"] != sid for x in r4.json())

    def test_messages_list_for_new_session(self):
        r = requests.post(f"{API}/sessions", json={"title": "TEST_msgs", "personality": "engineer"}, timeout=15)
        sid = r.json()["id"]
        m = requests.get(f"{API}/sessions/{sid}/messages", timeout=15)
        assert m.status_code == 200
        assert m.json() == []
        requests.delete(f"{API}/sessions/{sid}")


# --- Intent ---
class TestIntent:
    def test_intent_screen_true(self):
        r = requests.post(f"{API}/intent/screen", json={"text": "what's on my screen right now?"}, timeout=15)
        assert r.status_code == 200
        assert r.json()["needs_screen"] is True

    def test_intent_screen_false(self):
        r = requests.post(f"{API}/intent/screen", json={"text": "hello there"}, timeout=15)
        assert r.status_code == 200
        assert r.json()["needs_screen"] is False


# --- Memories ---
class TestMemories:
    def test_memory_crud_and_search(self):
        # create
        r = requests.post(f"{API}/memories", json={"content": "TEST_user prefers Python and FastAPI", "tags": ["lang", "TEST"]}, timeout=15)
        assert r.status_code == 200
        mem = r.json()
        assert mem["content"].startswith("TEST_user")
        mid = mem["id"]

        # list
        r2 = requests.get(f"{API}/memories", timeout=15)
        assert r2.status_code == 200
        assert any(m["id"] == mid for m in r2.json())

        # search
        r3 = requests.post(f"{API}/memories/search", json={"text": "What language does the user prefer python?"}, timeout=15)
        assert r3.status_code == 200
        results = r3.json()
        assert any(m["id"] == mid for m in results), f"Search did not return seeded memory: {results}"

        # search empty
        r4 = requests.post(f"{API}/memories/search", json={"text": ""}, timeout=15)
        assert r4.status_code == 200
        assert r4.json() == []

        # delete
        r5 = requests.delete(f"{API}/memories/{mid}", timeout=15)
        assert r5.status_code == 200
        r6 = requests.get(f"{API}/memories", timeout=15)
        assert all(m["id"] != mid for m in r6.json())


# --- Chat ---
@pytest.fixture(scope="module")
def chat_session():
    r = requests.post(f"{API}/sessions", json={"title": "TEST_chat", "personality": "engineer"}, timeout=15)
    sid = r.json()["id"]
    yield sid
    try:
        requests.delete(f"{API}/sessions/{sid}", timeout=15)
    except Exception:
        pass


class TestChat:
    def test_chat_text_engineer(self, chat_session):
        body = {
            "session_id": chat_session,
            "text": "Say hello in exactly two words.",
            "personality": "engineer",
            "model": "gpt-5.2",
            "provider": "openai",
        }
        r = requests.post(f"{API}/chat", json=body, timeout=120)
        assert r.status_code == 200, r.text
        d = r.json()
        assert "text" in d and isinstance(d["text"], str) and len(d["text"]) > 0
        assert "voice" in d
        assert "detail" in d
        assert "has_code_or_long" in d

        # verify persistence
        m = requests.get(f"{API}/sessions/{chat_session}/messages", timeout=15)
        msgs = m.json()
        roles = [x["role"] for x in msgs]
        assert "user" in roles and "assistant" in roles
        for x in msgs:
            assert "_id" not in x

    def test_chat_unhinged(self, chat_session):
        body = {
            "session_id": chat_session,
            "text": "Give me a one-line greeting.",
            "personality": "unhinged",
            "model": "gpt-5.2",
            "provider": "openai",
        }
        r = requests.post(f"{API}/chat", json=body, timeout=120)
        assert r.status_code == 200
        assert len(r.json()["text"]) > 0

    def test_chat_custom_personality(self, chat_session):
        body = {
            "session_id": chat_session,
            "text": "Identify yourself in exactly one short sentence.",
            "personality": "custom",
            "custom_personality_prompt": "You always identify yourself as PIRATE-BOT and start with 'Arrr'.",
            "model": "gpt-5.2",
            "provider": "openai",
        }
        r = requests.post(f"{API}/chat", json=body, timeout=120)
        assert r.status_code == 200
        text = r.json()["text"].lower()
        assert ("arrr" in text) or ("pirate" in text), f"Custom prompt did not influence response: {text}"

    def test_chat_with_memories(self, chat_session):
        body = {
            "session_id": chat_session,
            "text": "Based on what you know about me, what is my favorite fruit? Answer in one short sentence.",
            "personality": "engineer",
            "model": "gpt-5.2",
            "provider": "openai",
            "memories": ["The user's favorite fruit is dragonfruit."],
        }
        r = requests.post(f"{API}/chat", json=body, timeout=120)
        assert r.status_code == 200
        text = r.json()["text"].lower()
        assert "dragonfruit" in text, f"Memory not injected/used: {text}"

    def test_chat_complex_returns_code_and_detail(self, chat_session):
        body = {
            "session_id": chat_session,
            "text": "Write a Python function fib(n) that returns nth Fibonacci using iteration. Include a complete code block and brief explanation.",
            "personality": "engineer",
            "model": "gpt-5.2",
            "provider": "openai",
        }
        r = requests.post(f"{API}/chat", json=body, timeout=180)
        assert r.status_code == 200
        d = r.json()
        assert d["has_code_or_long"] is True, f"Expected complex flag, got: {d}"
        assert d.get("detail") is not None and len(d["detail"]) > 0
        assert d.get("voice") is not None and len(d["voice"]) > 0

    def test_chat_with_image(self, chat_session):
        b64 = _make_real_image_b64()
        body = {
            "session_id": chat_session,
            "text": "Describe what you can see in this image in one short sentence (colors, shapes).",
            "personality": "engineer",
            "model": "gpt-5.2",
            "provider": "openai",
            "image_base64": b64,
        }
        r = requests.post(f"{API}/chat", json=body, timeout=180)
        assert r.status_code == 200, r.text
        d = r.json()
        assert isinstance(d["text"], str) and len(d["text"]) > 5
        # verify message stored with has_image=True
        m = requests.get(f"{API}/sessions/{chat_session}/messages", timeout=15).json()
        assert any(x["role"] == "user" and x.get("has_image") is True for x in m)
