import json
import logging
import re
import time
import unicodedata
from dataclasses import dataclass, field
from functools import lru_cache
from typing import Any

import httpx
import openai

from app.agents.facts import FACTS
from app.config import settings
from app.errors import (
    LLMNotConfiguredError,
    ProviderAuthError,
    ProviderEmptyResponseError,
    ProviderRateLimitedError,
    ProviderRequestError,
    ProviderTimeoutError,
    ProviderUnavailableError,
    ToolCallUnusableError,
    TranslationUnusableError,
)
from app.prompts import (
    CATEGORY_NAME_TRANSLATION_PROMPT,
    PRODUCT_NAME_TRANSLATION_PROMPT,
    branch_translation_prompt,
    get_system_prompt,
)

logger = logging.getLogger(__name__)

HISTORY_TURNS = 30

# Seconds that a customer waits for one call, each just under Laravel's own limit (ChatbotService). Nobody is asked twice:
# a second try would come after the customer has left.
ANSWER_SECONDS = 9.5
STEP_SECONDS = 7.5

# Words before the translation, such as «Here is the translation:». An intro names what it gives
# and ends with a colon or a line break, so a translation that merely starts with "Here is" or
# "Translation" passes.
TRANSLATION_INTRO = re.compile(
    r"^[\s*#_>\x60]*(?:"
    r"here(?:['’]s| is| are)\b[^:\n]*?\b(?:translat\w*|english|version|text|name|address|description)\b[^:\n]*[:\n]|"
    r"here you go\b|"
    r"(?:sure|certainly|of course)[!,.:]|"
    r"(?:this is )?(?:the )?(?:english )?translation[*_]*\s*[:\n]|"
    r"(?:(?:the|english|translated|branch)\s+)*(?:text|name|address|description)\s*[:-]|"
    r"english\s*:)",
    re.IGNORECASE,
)


def valid_branch_translation(field: str, source: str, answer: str) -> bool:
    if TRANSLATION_INTRO.match(answer) or not any(c.isalpha() for c in answer):
        return False
    if any(c.isalpha() and not unicodedata.name(c, "").startswith("LATIN ") for c in answer):
        return False
    if any(c.isdecimal() and not c.isascii() for c in answer):
        return False
    if field == "description":
        return len(answer) <= 3 * len(source)
    return len(answer.splitlines()) == 1 and (field != "name" or len(answer) <= 70)


@dataclass
class Reply:
    """What a model answered: words, or the tool it chose."""

    text: str
    tool: str | None = None
    # None when the model's JSON is not an object.
    arguments: dict[str, Any] | None = field(default_factory=dict)
    usage: dict[str, str | int] | None = None


class LLMService:
    """Calls an OpenAI-compatible chat endpoint (Gemini by default).

    Failures raise the typed errors in app.errors instead of returning an
    apology text, so the API answers with a real error status.
    """

    def __init__(self, client=None, api_key=None, base_url=None, model=None, timeout=None, reasoning_effort=None):
        self.api_key = settings.LLM_API_KEY if api_key is None else api_key
        self.base_url = base_url or settings.LLM_BASE_URL
        self.model = model or settings.LLM_MODEL
        self.timeout = timeout or settings.LLM_TIMEOUT
        effort = settings.LLM_REASONING_EFFORT if reasoning_effort is None else reasoning_effort
        self.reasoning_effort = "" if effort in ("", "default") else effort
        self._client = client

    @property
    def configured(self) -> bool:
        return self._client is not None or bool(self.api_key)

    def _get_client(self):
        if self._client is None:
            if not self.api_key:
                raise self._logged(LLMNotConfiguredError(), None, "_get_client")
            # The client's own connections close after 5 idle seconds, sooner than anybody writes the next question,
            # and a new one takes half a second.
            connections = openai.DefaultHttpxClient(limits=httpx.Limits(keepalive_expiry=120))
            self._client = openai.OpenAI(base_url=self.base_url, api_key=self.api_key, timeout=self.timeout, max_retries=1, http_client=connections)
            logger.info("LLMService: configured model %s", self.model)
        return self._client

    @staticmethod
    def _build_context_block(contexts: list[dict], language: str) -> str:
        """Format retrieved KB contexts for the prompt."""
        if not contexts:
            return "No relevant context found."

        parts = []
        for ctx in contexts:
            if language == "ar":
                parts.append(f"س: {ctx['question_ar']}\nج: {ctx['answer_ar']}")
            else:
                parts.append(f"Q: {ctx['question_en']}\nA: {ctx['answer_en']}")
        return "\n---\n".join(parts)

    def build_messages(self, user_message: str, contexts: list[dict], conversation_history: list[dict] | None, language: str, specialists: str = "") -> list[dict]:
        context_label = "السياق المتاح" if language == "ar" else "Available context"
        context = f"## {context_label}:\n{self._build_context_block(contexts, language)}"
        system = "\n\n".join(filter(None, (get_system_prompt(language), FACTS, specialists, context)))
        messages = [{"role": "system", "content": system}]
        for msg in (conversation_history or [])[-HISTORY_TURNS:]:
            role = msg.get("role", "user")
            content = msg.get("content", "")
            if role in ("user", "assistant") and content:
                messages.append({"role": role, "content": content})
        messages.append({"role": "user", "content": user_message})
        return messages

    def answer(self, messages: list[dict], tools: list[dict]) -> Reply:
        """The conversation agent's answer, or the agent that it hands over to."""
        reply = self._ask(messages, "answer", ANSWER_SECONDS, **({"tools": tools} if tools else {}))
        if reply.tool is None and not reply.text:
            raise self._logged(ProviderEmptyResponseError(), None, "answer")
        return reply

    def choose(self, messages: list[dict], tools: list[dict]) -> Reply:
        """An agent must choose one of its tools."""
        reply = self._ask(messages, "choose", STEP_SECONDS, tools=tools, tool_choice="required")
        if reply.arguments is None or reply.tool not in [tool["function"]["name"] for tool in tools]:
            raise self._logged(ToolCallUnusableError(), None, "choose")
        return reply

    def translate_product_name(self, name: str) -> str:
        """The English name of a product from its Arabic one (#264, ADR 0038).

        Synchronous, like the provider client: the route runs it in FastAPI's thread pool,
        so a translation never holds up /chat.
        """
        return self._translate_name(PRODUCT_NAME_TRANSLATION_PROMPT, name, "translate_product_name")

    def translate_category_name(self, name: str) -> str:
        """The English name of a store category from its Arabic one (#327, ADR 0038).

        The same contract as product names, with the rule for short category labels.
        """
        return self._translate_name(CATEGORY_NAME_TRANSLATION_PROMPT, name, "translate_category_name")

    def translate_branch_text(self, field: str, text: str) -> str:
        messages = [
            {"role": "system", "content": branch_translation_prompt(field)},
            {"role": "user", "content": text},
        ]
        answer = self._complete(messages, "translate_branch_text").strip('"“”').strip()
        if not valid_branch_translation(field, text, answer):
            raise self._logged(TranslationUnusableError(), None, "translate_branch_text")
        return answer

    def _translate_name(self, prompt: str, name: str, caller: str) -> str:
        """One name translated under the naming rules in the prompt."""
        messages = [
            {"role": "system", "content": prompt},
            {"role": "user", "content": name},
        ]
        answer = self._complete(messages, caller)
        # One line, without the quotes a model sometimes adds. Any other line ("Here is the
        # name:") means the answer is not a name. Laravel checks the rest.
        lines = [line.strip() for line in answer.splitlines() if line.strip()]
        english = lines[0].strip('"\'“”').strip() if len(lines) == 1 else ""
        if not english:
            raise self._logged(TranslationUnusableError(), None, caller)
        return english

    def _complete(self, messages: list[dict], caller: str) -> str:
        """One completion in words."""
        answer = self._ask(messages, caller).text
        if not answer:
            raise self._logged(ProviderEmptyResponseError(), None, caller)
        return answer

    def _ask(self, messages: list[dict], caller: str, seconds: float | None = None, **options) -> Reply:
        """One streamed completion; failures raise the typed errors in app.errors."""
        client = self._get_client()
        if seconds is not None:
            client = client.with_options(timeout=seconds, max_retries=0)

        text: list[str] = []
        start = time.monotonic()
        name: str | None = None
        arguments: list[str] = []
        first_call_indices = {0, None}
        try:
            # Stream because the upstream proxy returns SSE chunks even when
            # stream=False, which breaks the SDK's non-streaming JSON parser.
            if self.reasoning_effort:
                options["reasoning_effort"] = self.reasoning_effort
            stream = client.chat.completions.create(
                model=self.model,
                messages=messages,
                stream=True,
                stream_options={"include_usage": True},
                **options,
            )
            usage = None
            # The provider may serve a model under another name than the one asked for, at another price.
            models = set()
            for chunk in stream:
                if model := getattr(chunk, "model", None):
                    models.add(model)
                usage = getattr(chunk, "usage", None) or usage
                if not chunk.choices:
                    continue
                delta = chunk.choices[0].delta
                if delta.content:
                    text.append(delta.content)
                for call in getattr(delta, "tool_calls", None) or []:
                    index = getattr(call, "index", None)
                    if index not in first_call_indices:
                        # Parallel calls make an unindexed continuation ambiguous.
                        first_call_indices.discard(None)
                        continue
                    if name and call.function.name:
                        # A second name under the same index ends the first call.
                        first_call_indices.clear()
                        continue
                    name = name or call.function.name
                    arguments.append(call.function.arguments or "")
        except (openai.AuthenticationError, openai.PermissionDeniedError) as exc:
            raise self._logged(ProviderAuthError(), exc, caller)
        except openai.RateLimitError as exc:
            raise self._logged(ProviderRateLimitedError(), exc, caller)
        except openai.APITimeoutError as exc:
            raise self._logged(ProviderTimeoutError(), exc, caller)
        except openai.APIConnectionError as exc:
            raise self._logged(ProviderUnavailableError(), exc, caller)
        except openai.APIStatusError as exc:
            if exc.status_code == 408:
                raise self._logged(ProviderTimeoutError(), exc, caller)
            error = ProviderUnavailableError() if exc.status_code >= 500 else ProviderRequestError()
            raise self._logged(error, exc, caller)

        counts = None
        if usage is not None:
            # What a question costs: counts only, never the words. Thinking counts as output.
            served = next(iter(models)) if len(models) == 1 else None
            output = usage.total_tokens - usage.prompt_tokens
            logger.info("LLMService.%s used %d + %d tokens in %.1f s (model=%s)", caller, usage.prompt_tokens, output, time.monotonic() - start, served or "unknown")
            if served:
                details = getattr(usage, "prompt_tokens_details", None)
                counts = {
                    "requested": self.model, "served": served, "input": usage.prompt_tokens, "output": output,
                    "cached": getattr(details, "cached_tokens", None) or 0,
                }
        return Reply("".join(text).strip(), name, self._object("".join(arguments)) if name else {}, counts)

    @staticmethod
    def _object(text: str) -> dict[str, Any] | None:
        try:
            value = json.loads(text or "{}")
        except ValueError:
            return None
        return value if isinstance(value, dict) else None

    def _logged(self, error, cause, caller):
        # Class name and status only: the provider text can echo the key or the message.
        logger.error(
            "LLMService.%s failed: %s (model=%s, cause=%s, status=%s)",
            caller,
            error.code,
            self.model,
            type(cause or error).__name__,
            getattr(cause, "status_code", error.status_code),
        )
        return error


@lru_cache(maxsize=1)
def get_llm_service() -> LLMService:
    return LLMService()
