"""Typed failures of the chat pipeline.

Each error carries the HTTP status and a stable code the API returns. The
message is generic on purpose: the provider's own text can contain keys,
URLs, quota details or the customer's message, so it only goes to the logs
as an exception class name.
"""


class ChatbotError(Exception):
    status_code = 500
    code = "internal_error"
    message = "The assistant could not answer."

    def __init__(self, detail: str | None = None):
        super().__init__(detail or self.message)


class LLMNotConfiguredError(ChatbotError):
    status_code = 503
    code = "llm_not_configured"
    message = "The assistant is not configured."


class ProviderAuthError(ChatbotError):
    status_code = 502
    code = "provider_auth"
    message = "The language model provider rejected the service credentials."


class ProviderRateLimitedError(ChatbotError):
    status_code = 429
    code = "provider_rate_limited"
    message = "The language model provider is rate limiting the service."


class ProviderUnavailableError(ChatbotError):
    status_code = 503
    code = "provider_unavailable"
    message = "The language model provider is unavailable."


class ProviderTimeoutError(ChatbotError):
    status_code = 504
    code = "provider_timeout"
    message = "The language model provider did not answer in time."


class ProviderRequestError(ChatbotError):
    status_code = 502
    code = "provider_error"
    message = "The language model provider refused the request."


class ProviderEmptyResponseError(ChatbotError):
    status_code = 502
    code = "provider_empty"
    message = "The language model provider returned an empty answer."


class ToolCallUnusableError(ChatbotError):
    """An agent's model answered without choosing one of its tools, or with arguments nobody can read."""

    status_code = 502
    code = "tool_call_unusable"
    message = "The language model did not return a usable choice."


class RetrievalUnavailableError(ChatbotError):
    status_code = 503
    code = "retrieval_unavailable"
    message = "The knowledge base is unavailable."


class TranslationUnusableError(ChatbotError):
    """The model answered outside the requested translation format."""

    status_code = 502
    code = "translation_unusable"
    message = "The language model did not return a usable translation."
