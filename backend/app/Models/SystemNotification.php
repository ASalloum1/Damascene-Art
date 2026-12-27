<?php

namespace App\Models;

use App\Support\StaffNotificationKind;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Arr;

class SystemNotification extends Model
{
    use HasFactory;

    protected $fillable = [
        'audience',
        'store_id',
        'user_id',
        'type',
        'title',
        'description',
        'translation',
        'link',
        'is_read',
    ];

    protected $casts = [
        'is_read' => 'boolean',
        'translation' => 'array',
    ];

    /**
     * The one way to write a staff notification: its Arabic text goes in the row, and the values in
     * that text go beside it for the English sentence. The title says what happened, with the number of
     * its record; the description says only what the title does not (#404), for they stand side by side.
     *
     * @param  array<string, mixed>  $values  every value of the kind
     * @param  array<string, mixed>  $row  audience, store_id, type, title, description, link
     * @param  list<string>  $replacing  columns that find an earlier row to write over, unread and dated now
     */
    public static function record(StaffNotificationKind $kind, array $values, array $row, array $replacing = []): self
    {
        $row = [...$row, 'translation' => $kind->translation($values), 'is_read' => false];

        if ($replacing === []) {
            return static::query()->create($row);
        }

        $notification = static::query()->firstOrNew(Arr::only($row, $replacing))->fill($row);
        // The lists show and sort by this time: what the row now says happened now.
        $notification->setCreatedAt(now())->save();

        return $notification;
    }

    public function store(): BelongsTo
    {
        return $this->belongsTo(Store::class);
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
