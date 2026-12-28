<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class ConversationMessage extends Model
{
    use HasFactory;

    public const UPDATED_AT = null;

    protected $fillable = [
        'conversation_id',
        'sender_user_id',
        'body',
    ];

    protected function casts(): array
    {
        return [
            'created_at' => 'datetime',
        ];
    }

    /**
     * The messages that this person has not opened, the own ones left out.
     *
     * @param  iterable<int>  $conversationIds
     * @param  bool  $onlyFromCustomer  a colleague's answer to a customer is no work for the others
     * @return array<int, int> by the conversation's id; one without unread messages is absent
     */
    public static function unreadCounts(int $readerId, iterable $conversationIds, bool $onlyFromCustomer = false): array
    {
        return self::query()
            ->join('conversations', 'conversations.id', '=', 'conversation_messages.conversation_id')
            ->leftJoin('conversation_participants as reader', fn ($join) => $join
                ->on('reader.conversation_id', '=', 'conversations.id')
                ->where('reader.user_id', $readerId))
            ->whereIn('conversations.id', $conversationIds)
            ->when($onlyFromCustomer,
                fn ($query) => $query->whereColumn('conversation_messages.sender_user_id', 'conversations.customer_user_id'),
                fn ($query) => $query->where('conversation_messages.sender_user_id', '!=', $readerId))
            ->whereRaw('conversation_messages.id > COALESCE(reader.last_read_message_id, 0)')
            ->groupBy('conversations.id')
            ->selectRaw('conversations.id as conversation, COUNT(*) as unread')
            ->toBase()->pluck('unread', 'conversation')
            ->map(fn ($count): int => (int) $count)->all();
    }

    public function conversation(): BelongsTo
    {
        return $this->belongsTo(Conversation::class);
    }

    public function sender(): BelongsTo
    {
        return $this->belongsTo(User::class, 'sender_user_id');
    }

    public function attachments(): HasMany
    {
        return $this->hasMany(ConversationMessageAttachment::class, 'message_id')->orderBy('id');
    }
}
