<?php

namespace App\Auth;

use App\Services\Auth\PortalActorAccess;
use Illuminate\Database\ConnectionInterface;
use Illuminate\Session\DatabaseSessionHandler;

class PortalDatabaseSessionHandler extends DatabaseSessionHandler
{
    private ?object $loaded = null;

    public function __construct(ConnectionInterface $connection, string $table, private readonly string $scope)
    {
        parent::__construct($connection, $table, 43200);
    }

    public function read($sessionId): string|false
    {
        $this->loaded = $this->getQuery()->where('id', $sessionId)->where('scope', $this->scope)->first();
        if (! $this->loaded) {
            return '';
        }
        if ($this->loaded->user_id !== null) {
            $valid = $this->connection->table('users')
                ->where('id', $this->loaded->user_id)
                ->where('session_version', $this->loaded->auth_version)
                ->whereRaw('LOWER(TRIM(status)) IN (?, ?, ?, ?)', PortalActorAccess::ACTIVE_STATUSES)
                ->exists();
            if (! $valid || ! $this->loaded->expires_at || now()->greaterThanOrEqualTo($this->loaded->expires_at)
                || ($this->loaded->absolute_expires_at && now()->greaterThanOrEqualTo($this->loaded->absolute_expires_at))) {
                $this->loaded = null;

                return '';
            }
        }

        return base64_decode($this->loaded->payload);
    }

    public function write($sessionId, $data): bool
    {
        if (! $this->loaded || $this->loaded->id !== $sessionId) {
            return false;
        }

        $query = $this->getQuery()->where('id', $sessionId)->where('scope', $this->scope);
        if ($this->loaded->user_id === null) {
            $query->whereNull('user_id');
        } else {
            $query->where('user_id', $this->loaded->user_id)
                ->where('auth_version', $this->loaded->auth_version)
                ->where('expires_at', '>', now())
                ->where(fn ($deadline) => $deadline->whereNull('absolute_expires_at')->orWhere('absolute_expires_at', '>', now()))
                ->whereExists(function ($users): void {
                    $users->selectRaw('1')->from('users')
                        ->where('users.id', $this->loaded->user_id)
                        ->where('users.session_version', $this->loaded->auth_version)
                        ->whereRaw('LOWER(TRIM(users.status)) IN (?, ?, ?, ?)', PortalActorAccess::ACTIVE_STATUSES);
                });
        }

        return $query->update(['payload' => base64_encode($data), 'last_activity' => now()->timestamp]) === 1;
    }

    public function destroy($sessionId): bool
    {
        $this->getQuery()->where('id', $sessionId)->where('scope', $this->scope)->delete();

        return true;
    }

    public function gc($lifetime): int
    {
        $expired = function ($query) use ($lifetime): void {
            $query->where(function ($owned): void {
                $owned->whereNotNull('user_id')->where(fn ($deadline) => $deadline
                    ->where('expires_at', '<=', now())->orWhere('absolute_expires_at', '<=', now()));
            })->orWhere(function ($guest) use ($lifetime): void {
                $guest->whereNull('user_id')->where('last_activity', '<=', now()->timestamp - $lifetime);
            });
        };
        $ids = $this->getQuery()->where('scope', $this->scope)->where($expired)->limit(1000)->pluck('id');

        return $this->getQuery()->where('scope', $this->scope)->whereIn('id', $ids)->where($expired)->delete();
    }
}
