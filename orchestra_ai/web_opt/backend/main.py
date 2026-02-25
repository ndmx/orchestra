"""
Orchestra Web API - FastAPI backend for the web interface.
"""

import sys
from pathlib import Path

# Setup paths to use shared modules
BACKEND_ROOT = Path(__file__).parent
WEB_OPT_ROOT = BACKEND_ROOT.parent
PROJECT_ROOT = WEB_OPT_ROOT.parent
CHATS_DIR = WEB_OPT_ROOT / "chats"
CHATS_DIR.mkdir(exist_ok=True)

sys.path.insert(0, str(PROJECT_ROOT))

from dotenv import load_dotenv
load_dotenv(PROJECT_ROOT / ".env")

import asyncio
import json
import logging
import os
from typing import Optional, List, Dict
from datetime import datetime

from fastapi import FastAPI, WebSocket, WebSocketDisconnect, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from shared import Orchestrator, get_agent_configs, TIMING, MOTTO

# Setup logging
logging.basicConfig(
    level=logging.DEBUG,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger("orchestra.web")

# Create FastAPI app
app = FastAPI(
    title="Orchestra API",
    description="Multi-Agent AI Discussion Platform",
    version="1.0.0",
)

# CORS for frontend
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://127.0.0.1:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Global state
orchestrator: Optional[Orchestrator] = None
current_chat: List[dict] = []
current_chat_id: Optional[str] = None
dynamic_api_keys: Dict[str, str] = {}


class ChatMessage(BaseModel):
    """Input message from user."""
    content: str


class ApiKeysUpdate(BaseModel):
    """API keys from frontend."""
    openai: Optional[str] = None
    anthropic: Optional[str] = None
    google: Optional[str] = None
    xai: Optional[str] = None
    heygen: Optional[str] = None


def apply_api_keys(keys: ApiKeysUpdate) -> None:
    """Apply API keys to environment and global state."""
    global dynamic_api_keys

    if keys.openai:
        os.environ['OPENAI_API_KEY'] = keys.openai
        dynamic_api_keys['OPENAI_API_KEY'] = keys.openai

    if keys.anthropic:
        os.environ['ANTHROPIC_API_KEY'] = keys.anthropic
        dynamic_api_keys['ANTHROPIC_API_KEY'] = keys.anthropic

    if keys.google:
        os.environ['GOOGLE_API_KEY'] = keys.google
        dynamic_api_keys['GOOGLE_API_KEY'] = keys.google

    if keys.xai:
        os.environ['XAI_API_KEY'] = keys.xai
        dynamic_api_keys['XAI_API_KEY'] = keys.xai

    if keys.heygen:
        os.environ['HEYGEN_API_KEY'] = keys.heygen
        dynamic_api_keys['HEYGEN_API_KEY'] = keys.heygen

    logger.info(f"Applied {len([k for k in [keys.openai, keys.anthropic, keys.google, keys.xai, keys.heygen] if k])} API keys")


class AgentInfo(BaseModel):
    """Agent information for frontend."""
    id: str
    name: str
    role: str
    color: str


class ChatResponse(BaseModel):
    """Response from an agent."""
    agent_id: str
    agent_name: str
    agent_role: str
    content: str
    thinking: str
    signal: str
    timestamp: str


class ChatSummary(BaseModel):
    """Summary of a saved chat."""
    id: str
    title: str
    created_at: str
    message_count: int


def save_chat():
    """Save current chat to disk."""
    global current_chat, current_chat_id
    if not current_chat or not current_chat_id:
        return
    
    filepath = CHATS_DIR / f"{current_chat_id}.json"
    data = {
        "id": current_chat_id,
        "title": current_chat[0]["content"][:50] if current_chat else "Untitled",
        "created_at": current_chat_id,
        "messages": current_chat,
    }
    with open(filepath, "w") as f:
        json.dump(data, f, indent=2)
    logger.info(f"Saved chat: {filepath}")


def start_new_chat():
    """Start a new chat session."""
    global current_chat, current_chat_id
    if current_chat:
        save_chat()
    current_chat_id = datetime.now().strftime("%Y%m%d_%H%M%S")
    current_chat = []
    logger.info(f"Started new chat: {current_chat_id}")


@app.on_event("startup")
async def startup():
    """Initialize orchestrator on startup."""
    global orchestrator
    logger.info("Initializing Orchestra...")
    try:
        orchestrator = Orchestrator()
        start_new_chat()
        logger.info("Orchestra ready")
    except Exception as e:
        logger.error(f"Failed to initialize: {e}")
        import traceback
        traceback.print_exc()


@app.get("/")
async def root():
    """Health check."""
    return {"status": "ok", "service": "orchestra-api", "motto": MOTTO}


@app.get("/agents", response_model=list[AgentInfo])
async def get_agents():
    """Get list of all agents."""
    configs = get_agent_configs()
    return [
        AgentInfo(
            id=agent_id,
            name=config.name,
            role=config.role,
            color=config.color,
        )
        for agent_id, config in configs.items()
    ]


@app.get("/chats", response_model=list[ChatSummary])
async def list_chats():
    """List all saved chats."""
    chats = []
    for filepath in sorted(CHATS_DIR.glob("*.json"), reverse=True):
        try:
            with open(filepath) as f:
                data = json.load(f)
                chats.append(ChatSummary(
                    id=data.get("id", filepath.stem),
                    title=data.get("title", "Untitled"),
                    created_at=data.get("created_at", ""),
                    message_count=len(data.get("messages", [])),
                ))
        except Exception:
            continue
    return chats


@app.get("/chats/{chat_id}")
async def get_chat(chat_id: str):
    """Get a specific chat by ID."""
    filepath = CHATS_DIR / f"{chat_id}.json"
    if not filepath.exists():
        raise HTTPException(status_code=404, detail="Chat not found")
    with open(filepath) as f:
        return json.load(f)


@app.post("/chat", response_model=list[ChatResponse])
async def chat(message: ChatMessage):
    """
    Send a message and get all agent responses.
    For simple request/response flow (not streaming).
    """
    global orchestrator, current_chat
    if not orchestrator:
        raise HTTPException(status_code=503, detail="Orchestrator not ready")
    
    # Log user message
    current_chat.append({
        "type": "user",
        "content": message.content,
        "timestamp": datetime.now().isoformat(),
    })
    
    responses = await orchestrator.process_user_input(message.content)
    
    result = []
    for r in responses:
        resp = ChatResponse(
            agent_id=r.agent_name.lower(),
            agent_name=r.agent_name,
            agent_role=r.agent_role,
            content=r.content,
            thinking=r.thinking or "",
            signal=r.signal or "none",
            timestamp=datetime.now().isoformat(),
        )
        result.append(resp)
        
        # Log agent message
        current_chat.append({
            "type": "agent",
            "agent_id": r.agent_name.lower(),
            "agent_name": r.agent_name,
            "content": r.content,
            "thinking": r.thinking or "",
            "signal": r.signal or "none",
            "timestamp": resp.timestamp,
        })
    
    save_chat()
    return result


@app.websocket("/ws/chat")
async def websocket_chat(websocket: WebSocket):
    """
    WebSocket endpoint for streaming agent responses.
    Messages are streamed as they're generated.
    """
    global orchestrator, current_chat
    await websocket.accept()
    logger.info("WebSocket connection opened")
    
    if not orchestrator:
        await websocket.send_json({"error": "Orchestrator not ready"})
        await websocket.close()
        return
    
    # Track current agent for chat logging
    current_agent_data = {}
    
    try:
        while True:
            # Receive message from client
            data = await websocket.receive_text()
            message = json.loads(data)
            user_input = message.get("content", "")
            
            if not user_input:
                continue
            
            logger.info(f"Received: {user_input[:50]}...")
            
            # Log user message
            current_chat.append({
                "type": "user",
                "content": user_input,
                "timestamp": datetime.now().isoformat(),
            })
            
            # Send acknowledgment
            await websocket.send_json({
                "type": "ack",
                "content": user_input,
            })
            
            # Process and stream responses
            try:
                async for event in orchestrator.process_user_input_stream(user_input):
                    event_type = event.get("type")
                    
                    if event_type == "thinking":
                        # Send thinking as a complete block
                        await websocket.send_json({
                            "type": "agent_start",
                            "agent_id": event["agent_name"].lower(),
                            "agent_name": event["agent_name"],
                            "agent_role": event.get("agent_role", ""),
                            "thinking": event["data"],
                            "timestamp": datetime.now().isoformat(),
                        })
                        current_agent_data = {
                            "agent_name": event["agent_name"],
                            "agent_role": event.get("agent_role", ""),
                            "thinking": event["data"],
                            "content": "",
                        }
                    
                    elif event_type == "metadata":
                        # If no thinking was sent, send agent_start now
                        if not current_agent_data.get("agent_name") or current_agent_data["agent_name"] != event["agent_name"]:
                            await websocket.send_json({
                                "type": "agent_start",
                                "agent_id": event["agent_name"].lower(),
                                "agent_name": event["agent_name"],
                                "agent_role": event.get("agent_role", ""),
                                "thinking": "",
                                "timestamp": datetime.now().isoformat(),
                            })
                            current_agent_data = {
                                "agent_name": event["agent_name"],
                                "agent_role": event.get("agent_role", ""),
                                "thinking": "",
                                "content": "",
                            }
                        
                        # Send metadata
                        await websocket.send_json({
                            "type": "agent_metadata",
                            "agent_id": event["agent_name"].lower(),
                            "signal": event.get("signal", "none"),
                            "urgency": event.get("urgency", 1),
                            "wants_floor": event.get("wants_floor", False),
                        })
                    
                    elif event_type == "content_chunk":
                        # Stream content chunk
                        await websocket.send_json({
                            "type": "content_chunk",
                            "agent_id": event["agent_name"].lower(),
                            "chunk": event["data"],
                        })
                        current_agent_data["content"] += event["data"]
                    
                    elif event_type == "done":
                        # Agent finished
                        await websocket.send_json({
                            "type": "agent_done",
                            "agent_id": event["agent_name"].lower(),
                            "full_content": event.get("full_content", ""),
                        })
                        
                        # Log to chat
                        if current_agent_data.get("agent_name"):
                            current_chat.append({
                                "type": "agent",
                                "agent_id": current_agent_data["agent_name"].lower(),
                                "agent_name": current_agent_data["agent_name"],
                                "content": current_agent_data.get("content", event.get("full_content", "")),
                                "thinking": current_agent_data.get("thinking", ""),
                                "signal": "none",
                                "timestamp": datetime.now().isoformat(),
                            })
                        current_agent_data = {}
                    
                    elif event_type == "error":
                        await websocket.send_json({
                            "type": "agent_error",
                            "agent_id": event["agent_name"].lower(),
                            "message": event.get("data", "Unknown error"),
                        })
                    
                    elif event_type == "all_done":
                        # All agents finished
                        save_chat()
                        await websocket.send_json({"type": "done"})
                
            except Exception as e:
                logger.error(f"Error processing: {e}")
                import traceback
                traceback.print_exc()
                await websocket.send_json({
                    "type": "error",
                    "message": str(e),
                })
    
    except WebSocketDisconnect:
        logger.info("WebSocket connection closed")
        save_chat()
    except Exception as e:
        logger.error(f"WebSocket error: {e}")
        import traceback
        traceback.print_exc()


@app.post("/reset")
async def reset_session():
    """Reset the conversation session."""
    global orchestrator
    if orchestrator:
        orchestrator.clear_session()
    start_new_chat()
    return {"status": "ok", "message": "Session reset"}


@app.post("/api-keys")
async def update_api_keys(keys: ApiKeysUpdate):
    """Update API keys dynamically from frontend."""
    global orchestrator
    try:
        apply_api_keys(keys)

        # Reinitialize orchestrator with new keys
        orchestrator = Orchestrator()
        logger.info("Orchestrator reinitialized with new API keys")

        return {
            "status": "ok",
            "message": "API keys updated successfully",
            "keys_provided": {
                "openai": bool(keys.openai),
                "anthropic": bool(keys.anthropic),
                "google": bool(keys.google),
                "xai": bool(keys.xai),
                "heygen": bool(keys.heygen),
            }
        }
    except Exception as e:
        logger.error(f"Failed to update API keys: {e}")
        raise HTTPException(status_code=500, detail=str(e))


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000, log_level="debug")
