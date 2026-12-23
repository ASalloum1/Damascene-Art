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
     * that text go beside it for the English sentence.
     *
     * @param  array<string, mixed>  $values  every value of the kind
     * @param  array<string, mixed>  $row  audience, store_id, type, title, description, link
     * @param  list<string>  $replacing  columns that find an earlier row to write over and mark unread
     */
    public static function record(StaffNotificationKind $kind, array $values, array $row, array $replacing = []): self
    {
        $row = [...$row, 'translation' => $kind->translation($values), 'is_read' => false];

        return $replacing === []
            ? static::query()->create($row)
            : static::query()->updateOrCreate(Arr::only($row, $replacing), Arr::except($row, $replacing));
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
