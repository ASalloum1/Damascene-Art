<?php

namespace App\Models;

// use Illuminate\Contracts\Auth\MustVerifyEmail;
use App\Services\messaging\BroadcastChannelGrantService;
use Database\Factories\UserFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Hidden;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Laravel\Sanctum\HasApiTokens;

#[Fillable(['first_name', 'last_name', 'phone', 'email', 'password', 'address', 'type', 'status', 'last_active_at'])]
#[Hidden(['password', 'remember_token', 'session_version'])]
class User extends Authenticatable
{
    /** @use HasFactory<UserFactory> */
    use HasApiTokens, HasFactory, Notifiable;

    protected $attributes = ['status' => 'active'];

    /**
     * Only sign-up on the site leaves an account waiting for its owner to prove the email, by
     * setting activated_at to null. Every other account, made by an admin, a seeder or a test, is
     * active at once. This is not a model event, because DatabaseSeeder switches those off.
     */
    protected function performInsert(Builder $query): bool
    {
        if (! array_key_exists('activated_at', $this->attributes)) {
            $this->activated_at = $this->freshTimestamp();
        }

        return parent::performInsert($query);
    }

    /** The account sign-in opens for this address: letter case and outer spaces do not matter. */
    public static function whoseEmailIs(string $email): Builder
    {
        return static::query()->whereRaw('LOWER(email) = ?', [self::normalizeEmail($email)]);
    }

    /** Whether the address is the one this account has now. */
    public function hasEmail(string $email): bool
    {
        return self::normalizeEmail($this->email) === self::normalizeEmail($email);
    }

    public static function normalizeEmail(string $email): string
    {
        return mb_strtolower(trim($email));
    }

    public function admin(): HasOne
    {
        return $this->hasOne(Admin::class);
    }

    public function customer(): HasOne
    {
        return $this->hasOne(Customer::class);
    }

    public function storeManager(): HasOne
    {
        return $this->hasOne(StoreManager::class);
    }

    /**
     * @return array<int, string>
     */
    public function receivesBroadcastNotificationsOn(): array
    {
        return app(BroadcastChannelGrantService::class)->notificationChannelsForUser($this);
    }

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'password' => 'hashed',
            'last_active_at' => 'datetime',
            'activated_at' => 'datetime',
        ];
    }
}
