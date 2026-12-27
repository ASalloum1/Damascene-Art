<?php

namespace App\Auth;

use App\Services\Auth\PortalActorAccess;
use Illuminate\Database\ConnectionInterface;
use Illuminate\Session\DatabaseSessionHandler;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpKernel\Exception\HttpException;

class PortalDatabaseSessionHandler extends DatabaseSessionHandler
{
    private ?object $loaded = null;

    private ?string $newGuestId = null;

    private bool $saved = false;

    private ?array $newGrant = null;

    private ?Carbon $renewUntil = null;

    private bool $renewCookie = false;

    private bool $consumeGuest = false;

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
        if ($this->newGrant && $this->newGrant['id'] === $sessionId) {
            $grant = $this->newGrant;
            $this->newGrant = null;

            return $this->saved = $this->getQuery()->insertOrIgnore($grant + [
                'scope' => $this->scope, 'payload' => base64_encode($data), 'last_activity' => now()->timestamp,
            ]) === 1;
        }
        if ($this->newGuestId === $sessionId) {
            $this->newGuestId = null;

            return $this->saved = $this->getQuery()->insertOrIgnore([
                'id' => $sessionId, 'scope' => $this->scope, 'payload' => base64_encode($data),
                'last_activity' => now()->timestamp,
            ]) === 1;
        }
        if (! $this->loaded || $this->loaded->id !== $sessionId) {
            return $this->saved = false;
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

        $payload = base64_encode($data);
        $values = ['payload' => $payload, 'last_activity' => now()->timestamp];
        if ($this->renewUntil) {
            $deadline = $this->renewUntil->format('Y-m-d H:i:s');
            $values['expires_at'] = DB::raw("CASE WHEN expires_at < '{$deadline}' THEN '{$deadline}' ELSE expires_at END");
            if ($this->renewCookie) {
                $values['cookie_expires_at'] = DB::raw("CASE WHEN cookie_expires_at IS NULL OR cookie_expires_at < '{$deadline}' THEN '{$deadline}' ELSE cookie_expires_at END");
            }
        }
        $updated = $query->update($values);
        if ($updated === 1) {
            return $this->saved = true;
        }

        // MySQL can report zero changed rows for an unchanged, still-valid grant.
        return $this->saved = $query->where('payload', $payload)->lockForUpdate()->first() !== null;
    }

    public function hasLoadedSession(): bool
    {
        return $this->loaded !== null;
    }

    public function allowNewGuest(string $id): void
    {
        $this->newGuestId = $id;
    }

    public function saved(): bool
    {
        return $this->saved;
    }

    /** @param string|null $userAgent for the staff's own list of devices (#404); customers have none, so nothing of theirs is kept */
    public function allowNewGrant(string $id, int $userId, int $version, bool $remember, ?string $userAgent = null): void
    {
        $minutes = $this->scope === 'customer' ? ($remember ? 43200 : 1440) : ($remember ? 10080 : 480);
        $expires = now()->addMinutes($minutes);
        $this->newGrant = [
            'id' => $id, 'user_id' => $userId, 'auth_version' => $version, 'remembered' => $remember,
            'expires_at' => $expires, 'absolute_expires_at' => $this->scope === 'staff' && $remember ? $expires : null,
            'cookie_expires_at' => $remember ? $expires : null,
            'user_agent' => $this->scope === 'staff' && $userAgent ? mb_substr(mb_scrub($userAgent), 0, 500) : null,
        ];
    }

    public function cookieExpiry(): ?string
    {
        return $this->loaded?->cookie_expires_at;
    }

    public function prepareRenewal(): void
    {
        if (! $this->loaded || $this->loaded->user_id === null) {
            return;
        }
        $remembered = (bool) $this->loaded->remembered;
        $minutes = $this->scope === 'customer' ? ($remembered ? 43200 : 1440) : ($remembered ? 10080 : 480);
        $deadline = now()->addMinutes($minutes);
        if ($this->loaded->absolute_expires_at && $deadline->greaterThan($this->loaded->absolute_expires_at)) {
            $deadline = Carbon::parse($this->loaded->absolute_expires_at);
        }
        $this->renewUntil = $deadline;
        $this->renewCookie = $remembered && $this->scope === 'customer'
            && (! $this->loaded->cookie_expires_at || $deadline->diffInSeconds($this->loaded->cookie_expires_at, false) <= -3600);
    }

    public function renewsCookie(): bool
    {
        return $this->renewCookie;
    }

    public function renewalMinutes(): int
    {
        return max(1, (int) ceil(now()->diffInSeconds($this->renewUntil, false) / 60));
    }

    public function destroy($sessionId): bool
    {
        $query = $this->getQuery()->where('id', $sessionId)->where('scope', $this->scope);
        if ($this->consumeGuest) {
            $this->consumeGuest = false;
            if (! $this->loaded || $this->loaded->id !== $sessionId || $this->loaded->user_id !== null
                || $query->whereNull('user_id')->delete() !== 1) {
                throw new HttpException(409, 'The login session has already been used.');
            }

            return true;
        }
        $query->delete();

        return true;
    }

    public function expectGuestConsumption(): void
    {
        $this->consumeGuest = true;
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
