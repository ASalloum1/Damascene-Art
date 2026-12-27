<?php

namespace App\Models;

// use Illuminate\Contracts\Auth\MustVerifyEmail;
use App\Services\Auth\PortalActorAccess;
use App\Services\messaging\BroadcastChannelGrantService;
use App\Support\ApiPresenter;
use Database\Factories\UserFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Hidden;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Laravel\Sanctum\HasApiTokens;

#[Fillable(['first_name', 'last_name', 'phone', 'email', 'password', 'address', 'type', 'status', 'last_active_at'])]
#[Hidden(['password', 'google_id', 'google_asks_password', 'google_opened_at', 'google_picture', 'remember_token', 'session_version'])]
class User extends Authenticatable
{
    /** @use HasFactory<UserFactory> */
    use HasApiTokens, HasFactory, Notifiable;

    protected $attributes = ['status' => 'active'];

    /**
     * Only a customer's sign-up leaves an account waiting for its owner to prove the email, by
     * setting activated_at to null: with the form, or with Google when it does not vouch for the
     * email (ADR 0057). Every other account, made by an admin, a seeder or a test, is active at
     * once. This is not a model event, because DatabaseSeeder switches those off.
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

    public function nameOrEmail(): string
    {
        return ApiPresenter::fullName($this->first_name, $this->last_name) ?: $this->email;
    }

    public function isActiveCustomer(): bool
    {
        return $this->type === 'customers' && PortalActorAccess::isActive($this);
    }

    /** Signed up with the form or with Google, and nobody has proven the email yet (ADR 0055). */
    public function isWaitingForActivation(): bool
    {
        return $this->activated_at === null && $this->isActiveCustomer();
    }

    /**
     * An account that nobody activated holds its address only until somebody proves it. Such an
     * account never had a session, so it should own nothing; one that owns something stays.
     */
    public function givesWay(): bool
    {
        return $this->isWaitingForActivation() && ! $this->isReferredTo();
    }

    /** Asks every table, so that one added later counts too. Deleting the account would empty some of them. */
    private function isReferredTo(): bool
    {
        $ids = ['users' => $this->id, 'customers' => $this->customer?->id];
        $ownTables = ['customers', 'one_time_links'];
        foreach (array_diff(Schema::getTableListing(schemaQualified: false), $ownTables) as $table) {
            foreach (Schema::getForeignKeys($table) as $key) {
                $id = $ids[$key['foreign_table']] ?? null;
                if ($id !== null && DB::table($table)->where($key['columns'][0], $id)->exists()) {
                    return true;
                }
            }
        }

        return false;
    }

    public function admin(): HasOne
    {
        return $this->hasOne(Admin::class);
    }

    public function customer(): HasOne
    {
        return $this->hasOne(Customer::class);
    }

    /** The link that waits in the inbox of a new address, or the last one that did (ADR 0055). */
    public function emailChangeLink(): HasOne
    {
        return $this->hasOne(OneTimeLink::class)->where('purpose', OneTimeLink::EMAIL_CHANGE);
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
            'google_asks_password' => 'boolean',
            'google_opened_at' => 'datetime',
        ];
    }
}
