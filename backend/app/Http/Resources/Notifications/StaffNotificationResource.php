<?php

namespace App\Http\Resources\Notifications;

use App\Http\Resources\ApiResource;
use App\Models\SystemNotification;
use App\Support\ApiPresenter;
use Illuminate\Http\Request;

/** @mixin SystemNotification */
class StaffNotificationResource extends ApiResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'type' => $this->type,
            'type_label' => ApiPresenter::notificationTypeLabel($this->type),
            'title' => $this->title,
            'description' => $this->description,
            ...($this->translation ? [
                /**
                 * The kind of notification as `key`, and the values that its sentence needs.
                 *
                 * @var array<string, string|int|bool|list<string>|null>
                 */
                'translation' => $this->translation,
            ] : []),
            'timestamp' => $this->created_at,
            'read' => (bool) $this->is_read,
            'link' => $this->link,
        ];
    }
}
