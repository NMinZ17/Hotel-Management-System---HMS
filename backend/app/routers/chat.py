"""RBAC-enforced HMS Chatbot API router (read-only DB access + optional Gemini synthesis)."""

import logging

from fastapi import APIRouter, Depends, Request

from app.db import get_db
from app.deps import CurrentUser, client_ip, optional_current_user
from app.errors import ApiError
from app.schemas import ChatRequest, ChatResponseOut, ChatStatusOut
from app.security import allow_chat_attempt
from app.services import chatbot

router = APIRouter(prefix="/api/chat", tags=["chatbot"])
security_logger = logging.getLogger("hms.security")


@router.get(
    "/status",
    response_model=ChatStatusOut,
    summary="Trạng thái cấu hình Chatbot, vai trò hiện tại và câu hỏi gợi ý",
)
def chat_status(
    request: Request,
    user: CurrentUser | None = Depends(optional_current_user),
) -> ChatStatusOut:
    settings = request.app.state.settings
    return ChatStatusOut(
        enabled=True,
        gemini_configured=settings.gemini_configured,
        gemini_model=settings.gemini_model,
        role_scope=chatbot.role_scope_label(user),
        suggestions=chatbot.suggestions_for_user(user),
    )


@router.post(
    "",
    response_model=ChatResponseOut,
    summary="Hỏi đáp Trợ lý HMS (khai thác dữ liệu thật theo quyền RBAC + tùy chọn Gemini API)",
)
def ask_chatbot(
    body: ChatRequest,
    request: Request,
    user: CurrentUser | None = Depends(optional_current_user),
) -> ChatResponseOut:
    settings = request.app.state.settings
    ip = client_ip(request)
    rate_key = f"user:{user.user_id}" if user is not None else f"ip:{ip}"
    if not allow_chat_attempt(rate_key, settings.rate_limit_chat_per_min):
        security_logger.warning("CHAT_RATE_LIMITED key=%s", rate_key)
        raise ApiError(
            429,
            "RATE_LIMITED",
            "Bạn gửi quá nhiều câu hỏi cho chatbot. Vui lòng thử lại sau 1 phút.",
        )

    # 1. Block SQL abuse / prompt injection / secret probing before touching PostgreSQL.
    pre_guard = chatbot.check_pre_db_guard(body.message, user, ip)
    if pre_guard is not None:
        return ChatResponseOut(
            **chatbot.finalize_chat_response(
                settings=settings,
                raw_message=body.message,
                draft=pre_guard,
                user=user,
            )
        )

    # 2. Retrieve grounded facts on a read-only PostgreSQL connection and release it immediately.
    with get_db(request) as connection:
        draft = chatbot.prepare_chat_draft(connection, body.message, user, ip)

    # 3. Synthesize answer via Gemini REST API outside the DB connection (with safe fallback).
    history = [item.model_dump() for item in body.history]
    result = chatbot.finalize_chat_response(
        settings=settings,
        raw_message=body.message,
        draft=draft,
        user=user,
        history=history,
    )
    return ChatResponseOut(**result)
