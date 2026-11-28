<?php

namespace App\Services\Auth;

use App\Models\User;

class PortalActorAccess
{
    public const ACTIVE_STATUSES = ['active', 'نشط', 'enabled', 'open'];

    public static function isActive(User $user): bool
    {
        return in_array(mb_strtolower(trim((string) $user->status)), self::ACTIVE_STATUSES, true);
    }
}
