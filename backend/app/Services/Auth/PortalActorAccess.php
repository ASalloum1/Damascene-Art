<?php

namespace App\Services\Auth;

use App\Models\User;

class PortalActorAccess
{
    public static function isActive(User $user): bool
    {
        return in_array(mb_strtolower(trim((string) $user->status)), ['active', 'نشط', 'enabled', 'open'], true);
    }
}
