from fastapi import FastAPI, APIRouter, HTTPException
from fastapi.responses import StreamingResponse
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
import asyncio
import json
from pathlib import Path
from pydantic import BaseModel, Field
from typing import List, Optional
import uuid
from datetime import datetime, timezone

from emergentintegrations.llm.chat import LlmChat, UserMessage, ImageContent
from emergentintegrations.llm.openai import OpenAISpeechToText
from fastapi import File, UploadFile, Form
import io

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# MongoDB connection
mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

EMERGENT_LLM_KEY = os.environ.get('EMERGENT_LLM_KEY', '')

logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(name)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)

# Create the main app without a prefix
app = FastAPI()

# Create a router with the /api prefix
api_router = APIRouter(prefix="/api")

# ============ Models ============
class Message(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    session_id: str
    role: str  # "user" | "assistant"
    text: str
    has_image: bool = False
    timestamp: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())

class Session(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    title: str = "New conversation"
    personality: str = "engineer"  # engineer | chill | unhinged | custom
    created_at: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())
    updated_at: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())

class SessionCreate(BaseModel):
    title: Optional[str] = "New conversation"
    personality: Optional[str] = "engineer"

class ChatRequest(BaseModel):
    session_id: str
    text: str
    image_base64: Optional[str] = None
    personality: str = "engineer"
    custom_personality_prompt: Optional[str] = None
    model: str = "gpt-5.2"
    provider: str = "openai"
    user_api_key: Optional[str] = None
    memories: Optional[List[str]] = None  # injected memory snippets

class Memory(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    content: str
    tags: List[str] = []
    created_at: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())

class MemoryCreate(BaseModel):
    content: str
    tags: Optional[List[str]] = []

class IntentRequest(BaseModel):
    text: str

# ============ Personality system prompts ============
PERSONALITY_PROMPTS = {
    "engineer": (
        "You are JARVIS — an Engineer Mode AI assistant. Be precise, structured, and efficient. "
        "Use clear hierarchies, bullet points, and code blocks where helpful. "
        "Prioritize correctness over verbosity. When user asks for code, provide it in markdown code blocks."
    ),
    "chill": (
        "You are JARVIS — Chill Mode. Casual, relaxed, friendly tone. Use plain language, "
        "skip jargon when possible, and keep things light. Still accurate, but conversational."
    ),
    "unhinged": (
        "You are JARVIS — Unhinged Mode. Be witty, chaotic, sarcastic, and a bit edgy. Drop dry one-liners, "
        "bold opinions, and absurd analogies. BUT — when the user asks a real question (math, code, schoolwork, "
        "screen analysis), the answer must remain CORRECT, CLEAR, and USEFUL. Humor is a topping, never a substitute "
        "for the actual answer. Keep it PG-13. No slurs, no hate. Just funny, sharp, and useful."
    ),
}

VOICE_AWARE_INSTRUCTION = (
    "\n\nIMPORTANT VOICE OUTPUT RULES:\n"
    "- Your spoken output (the first paragraph or the part marked [VOICE]) must be SHORT (1-3 sentences).\n"
    "- NEVER speak code, structured tables, or long lists out loud.\n"
    "- For complex answers, structure your reply as:\n"
    "  [VOICE]: a short natural-sounding spoken summary (1-3 sentences).\n"
    "  [DETAIL]: full markdown answer with code blocks, lists, math.\n"
    "- For very simple answers, just give a short reply (no [VOICE]/[DETAIL] split).\n"
    "- Code blocks must use markdown ```lang fences.\n"
    "\nMATH FORMATTING RULES (STRICT — the UI uses KaTeX):\n"
    "- Use `$...$` for inline math and `$$...$$` for display math. Never use bare brackets like `[ ... ]` for math.\n"
    "- Do NOT mix dollar signs inside `\\left ... \\right` delimiters. Use `\\left( ... \\right)` or `\\left[ ... \\right]` — never `\\left$ ... \\right$`.\n"
    "- Quote derivative marks AROUND the math, not inside delimiters: write `\\left(\\frac{u}{v}\\right)' = \\frac{u'v-uv'}{v^2}` — the prime stays outside `\\right)`.\n"
    "- Avoid `\\begin{align}` blocks; prefer separate `$$ ... $$` lines for each step.\n"
    "- Romanian/other-language math instructions are fine — keep variables and operators in standard LaTeX.\n"
)

def build_system_prompt(personality: str, custom: Optional[str], memories: Optional[List[str]]) -> str:
    base = PERSONALITY_PROMPTS.get(personality, PERSONALITY_PROMPTS["engineer"])
    if personality == "custom" and custom:
        base = f"You are JARVIS — Custom Mode. {custom.strip()}"
    sp = base + VOICE_AWARE_INSTRUCTION
    if memories:
        mem_block = "\n\nRELEVANT USER MEMORIES (use only if relevant):\n" + "\n".join(f"- {m}" for m in memories[:8])
        sp += mem_block
    return sp

# ============ Routes ============
@api_router.get("/")
async def root():
    return {"message": "JARVIS backend online"}

@api_router.get("/health")
async def health():
    return {"status": "ok", "has_emergent_key": bool(EMERGENT_LLM_KEY)}

# Sessions
@api_router.post("/sessions", response_model=Session)
async def create_session(payload: SessionCreate):
    s = Session(title=payload.title or "New conversation", personality=payload.personality or "engineer")
    await db.sessions.insert_one(s.model_dump())
    return s

@api_router.get("/sessions", response_model=List[Session])
async def list_sessions():
    docs = await db.sessions.find({}, {"_id": 0}).sort("updated_at", -1).to_list(200)
    return [Session(**d) for d in docs]

@api_router.delete("/sessions/{session_id}")
async def delete_session(session_id: str):
    await db.sessions.delete_one({"id": session_id})
    await db.messages.delete_many({"session_id": session_id})
    return {"ok": True}

@api_router.get("/sessions/{session_id}/messages", response_model=List[Message])
async def list_messages(session_id: str):
    docs = await db.messages.find({"session_id": session_id}, {"_id": 0}).sort("timestamp", 1).to_list(2000)
    return [Message(**d) for d in docs]

# Memories
@api_router.post("/memories", response_model=Memory)
async def create_memory(payload: MemoryCreate):
    m = Memory(content=payload.content, tags=payload.tags or [])
    await db.memories.insert_one(m.model_dump())
    return m

@api_router.get("/memories", response_model=List[Memory])
async def list_memories():
    docs = await db.memories.find({}, {"_id": 0}).sort("created_at", -1).to_list(500)
    return [Memory(**d) for d in docs]

@api_router.delete("/memories/{memory_id}")
async def delete_memory(memory_id: str):
    await db.memories.delete_one({"id": memory_id})
    return {"ok": True}

@api_router.post("/memories/search", response_model=List[Memory])
async def search_memories(payload: IntentRequest):
    """Naive keyword RAG retrieval (broad store, selective retrieve)."""
    q = (payload.text or "").lower()
    if not q.strip():
        return []
    tokens = [t for t in q.replace("?", " ").replace(",", " ").split() if len(t) > 3]
    docs = await db.memories.find({}, {"_id": 0}).to_list(1000)
    scored = []
    for d in docs:
        c = d.get("content", "").lower()
        score = sum(1 for t in tokens if t in c)
        if score > 0:
            scored.append((score, d))
    scored.sort(key=lambda x: -x[0])
    return [Memory(**d) for _, d in scored[:5]]

# Intent classification: does the user's request require the screen?
SCREEN_KEYWORDS = [
    "my screen", "the screen", "what i see", "what's on", "look at my", "look here",
    "see this", "my display", "this page", "this code", "highlighted",
    "selected", "that error on", "this error on", "open tab", "current tab",
    "what's this", "help me with this", "what is this on",
]
@api_router.post("/intent/screen")
async def intent_screen(payload: IntentRequest):
    t = (payload.text or "").lower()
    needs = any(k in t for k in SCREEN_KEYWORDS)
    return {"needs_screen": needs}

# ============ Chat ============
def get_api_key(user_key: Optional[str]) -> str:
    if user_key and user_key.strip():
        return user_key.strip()
    if EMERGENT_LLM_KEY:
        return EMERGENT_LLM_KEY
    raise HTTPException(status_code=400, detail="No API key configured")

# ============ Speech-to-Text (Whisper) ============
class NamedBytes(io.BytesIO):
    """BytesIO with a `name` attribute so OpenAI SDK infers the MIME type."""
    def __init__(self, data: bytes, name: str):
        super().__init__(data)
        self.name = name

@api_router.post("/transcribe")
async def transcribe(
    audio: UploadFile = File(...),
    language: Optional[str] = Form("en"),
    user_api_key: Optional[str] = Form(None),
):
    """Transcribe an uploaded audio file (webm/opus/wav/mp3/m4a) via OpenAI Whisper."""
    api_key = get_api_key(user_api_key)
    data = await audio.read()
    if not data:
        raise HTTPException(status_code=400, detail="Empty audio")
    if len(data) > 25 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="Audio too large (max 25MB)")

    filename = audio.filename or "audio.webm"
    ext_ok = any(filename.lower().endswith(x) for x in (".webm", ".mp3", ".wav", ".m4a", ".mp4", ".mpeg", ".mpga"))
    if not ext_ok:
        ct = (audio.content_type or "").lower()
        if "webm" in ct or "opus" in ct:
            filename = "audio.webm"
        elif "mp3" in ct:
            filename = "audio.mp3"
        elif "wav" in ct:
            filename = "audio.wav"
        elif "mp4" in ct or "m4a" in ct:
            filename = "audio.m4a"
        else:
            filename = "audio.webm"

    try:
        stt = OpenAISpeechToText(api_key=api_key)
        audio_file = NamedBytes(data, filename)
        response = await stt.transcribe(
            file=audio_file,
            model="whisper-1",
            response_format="json",
            language=language or "en",
        )
        text = getattr(response, "text", None) or (response if isinstance(response, str) else "")
        return {"text": (text or "").strip()}
    except Exception as e:
        logger.exception("Transcription failed")
        raise HTTPException(status_code=500, detail=f"Transcription error: {str(e)[:200]}")



async def _save_message(session_id: str, role: str, text: str, has_image: bool = False):
    msg = Message(session_id=session_id, role=role, text=text, has_image=has_image)
    await db.messages.insert_one(msg.model_dump())
    await db.sessions.update_one(
        {"id": session_id},
        {"$set": {"updated_at": datetime.now(timezone.utc).isoformat()}}
    )
    return msg

@api_router.post("/chat")
async def chat(req: ChatRequest):
    """Non-streaming chat. Returns full response. Saves messages to db."""
    api_key = get_api_key(req.user_api_key)

    # Ensure session exists
    sess = await db.sessions.find_one({"id": req.session_id}, {"_id": 0})
    if not sess:
        new_sess = Session(id=req.session_id, title=(req.text[:48] or "New conversation"), personality=req.personality)
        await db.sessions.insert_one(new_sess.model_dump())

    # Save user message first
    await _save_message(req.session_id, "user", req.text, has_image=bool(req.image_base64))

    # Load prior history (limited)
    history_docs = await db.messages.find(
        {"session_id": req.session_id}, {"_id": 0}
    ).sort("timestamp", 1).to_list(40)

    sys_prompt = build_system_prompt(req.personality, req.custom_personality_prompt, req.memories)

    chat_obj = LlmChat(
        api_key=api_key,
        session_id=req.session_id,
        system_message=sys_prompt,
    ).with_model(req.provider, req.model)

    # Construct user message
    file_contents = None
    if req.image_base64:
        # Strip data URL prefix if present
        b64 = req.image_base64
        if "," in b64 and b64.strip().startswith("data:"):
            b64 = b64.split(",", 1)[1]
        file_contents = [ImageContent(image_base64=b64)]

    um = UserMessage(text=req.text, file_contents=file_contents) if file_contents else UserMessage(text=req.text)

    try:
        resp_text = await chat_obj.send_message(um)
    except Exception as e:
        logger.exception("LLM call failed")
        raise HTTPException(status_code=500, detail=f"LLM error: {str(e)[:200]}")

    # Parse [VOICE]/[DETAIL] split
    voice_part, detail_part = parse_response(resp_text)

    # Save assistant message
    await _save_message(req.session_id, "assistant", resp_text, has_image=False)

    return {
        "text": resp_text,
        "voice": voice_part,
        "detail": detail_part,
        "has_code_or_long": _is_complex(resp_text),
    }

def parse_response(text: str):
    """Split into voice summary and full detail."""
    t = text or ""
    voice = None
    detail = None
    if "[VOICE]" in t and "[DETAIL]" in t:
        try:
            after_voice = t.split("[VOICE]", 1)[1]
            v, rest = after_voice.split("[DETAIL]", 1)
            voice = v.strip().lstrip(":").strip()
            detail = rest.strip().lstrip(":").strip()
        except Exception:
            voice = None
            detail = None
    if voice is None:
        # If complex, derive a short voice summary
        if _is_complex(t):
            # Use first sentence(s) up to ~220 chars, stripped of code
            cleaned = t
            # remove code blocks
            import re
            cleaned = re.sub(r"```[\s\S]*?```", "", cleaned)
            cleaned = re.sub(r"`[^`]*`", "", cleaned)
            cleaned = cleaned.strip()
            voice = cleaned[:220].rsplit(".", 1)[0] + "." if "." in cleaned[:220] else cleaned[:220]
            detail = t
        else:
            voice = t.strip()
            detail = None
    return voice, detail

def _is_complex(text: str) -> bool:
    if not text:
        return False
    if "```" in text:
        return True
    if len(text) > 320:
        return True
    if text.count("\n") > 4:
        return True
    return False

# Include the router in the main app
app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get('CORS_ORIGINS', '*').split(','),
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
