<?php

namespace App\Auth;

use RuntimeException;
use Symfony\Component\HttpFoundation\Response;

class PortalResponseRollback extends RuntimeException
{
    public function __construct(public readonly Response $response)
    {
        parent::__construct('Portal request failed; roll back its transaction.');
    }
}
