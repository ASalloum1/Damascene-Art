<?php

namespace App\Services\assistant;

/**
 * An agent that the conversation agent can hand a question over to (#199). A new one is a class like this with a
 * line in Assistant::AGENTS, and a file with its prompt and tools with a line in the registry of the chatbot service
 * (ai-services/damascene-chatbot/app/agents).
 */
interface Agent
{
    /**
     * Null when it has no answer: the customer then gets an ordinary one. It may throw as well.
     *
     * @param  array<string, string>  $details  what the conversation agent's model said with the hand-over
     */
    public function answer(Question $question, string $language, array $details): ?Answer;
}
