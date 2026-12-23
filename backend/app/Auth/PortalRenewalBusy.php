<?php

namespace App\Auth;

use RuntimeException;
use Symfony\Component\HttpFoundation\Response;

class PortalRenewalBusy extends RuntimeException
{
    public function __construct(public readonly Response $response)
    {
        parent::__construct('The page is answered, but its session could not be renewed yet.');
    }
}
