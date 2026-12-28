<?php

namespace App\Services\assistant;

/**
 * A specialist that the conversation agent can hand a question over to (#199). A new one is a class like this with a
 * line in Assistant::AGENTS, and a file with its prompt and tools with a line in the registry of the chatbot service
 * (ai-services/damascene-chatbot/app/agents).
 */
interface Agent
{
    /** Null when it has no answer: the customer then gets an ordinary one. It may throw as well. */
    public function answer(Question $question, string $language): ?Answer;
}
