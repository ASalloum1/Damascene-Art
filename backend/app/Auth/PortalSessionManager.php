<?php

namespace App\Auth;

use Illuminate\Session\Store;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;

class PortalSessionManager
{
    /** @var array<string, Store> */
    private array $stores = [];

    public function reset(string $scope): void
    {
        unset($this->stores[$scope]);
    }

    public function store(string $scope): Store
    {
        if (! in_array($scope, ['customer', 'staff'], true)) {
            throw new InvalidArgumentException('Unknown portal scope.');
        }

        return $this->stores[$scope] ??= new Store(
            'damascene_'.$scope.'_session',
            new PortalDatabaseSessionHandler(DB::connection(config('session.connection')), config('session.table'), $scope),
            serialization: config('session.serialization', 'json'),
        );
    }
}
