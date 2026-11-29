<?php

$configured = trim((string) env('TRUSTED_PROXIES', ''));
$proxies = $configured === '' ? [] : array_map(trim(...), explode(',', $configured));
foreach ($proxies as $proxy) {
    $parts = explode('/', $proxy);
    $ip = $parts[0];
    $isV4 = filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_IPV4) !== false;
    $isV6 = filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_IPV6) !== false;
    $prefix = $parts[1] ?? null;
    if ((! $isV4 && ! $isV6) || count($parts) > 2 || ($prefix !== null && (! ctype_digit($prefix) || (int) $prefix < 1 || (int) $prefix > ($isV4 ? 32 : 128)))) {
        throw new InvalidArgumentException('TRUSTED_PROXIES must contain explicit IP addresses or nonzero CIDR ranges.');
    }
}

return ['proxies' => $proxies];
