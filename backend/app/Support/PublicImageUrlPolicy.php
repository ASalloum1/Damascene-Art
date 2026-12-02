<?php

namespace App\Support;

use Closure;
use RuntimeException;

/** @internal Restricts external image fetches to pinned, public HTTP destinations. */
final class PublicImageUrlPolicy
{
    private readonly Closure $dnsLookup;

    /** @param (Closure(string): array<int, string>)|null $dnsLookup */
    public function __construct(?Closure $dnsLookup = null)
    {
        $this->dnsLookup = $dnsLookup ?? $this->lookupPublicHost(...);
    }

    /** @return array{host: string, port: int, addresses: array<int, string>, ip_literal: bool} */
    public function validate(string $url): array
    {
        if (strlen($url) > 4096) {
            throw new RuntimeException('The external image URL is too long.');
        }

        $parts = parse_url($url);
        if (! is_array($parts)
            || ! isset($parts['scheme'], $parts['host'])
            || ! in_array(strtolower($parts['scheme']), ['http', 'https'], true)
            || isset($parts['user'])
            || isset($parts['pass'])) {
            throw new RuntimeException('The external image URL is not an allowed HTTP URL.');
        }

        $scheme = strtolower($parts['scheme']);
        $expectedPort = $scheme === 'https' ? 443 : 80;
        $port = isset($parts['port']) ? (int) $parts['port'] : $expectedPort;
        if ($port !== $expectedPort) {
            throw new RuntimeException('The external image URL uses an unsupported port.');
        }

        $host = strtolower(trim($parts['host'], '[]'));
        $ipLiteral = filter_var($host, FILTER_VALIDATE_IP) !== false;
        if ($ipLiteral) {
            $addresses = [$host];
        } else {
            $this->validateHostname($host);
            $addresses = ($this->dnsLookup)($host);
        }

        if (! is_array($addresses) || $addresses === [] || count($addresses) > 16) {
            throw new RuntimeException('The external image host did not resolve to a usable public address.');
        }

        $addresses = array_values(array_unique(array_map(
            fn (string $address): string => trim($address, '[]'),
            $addresses,
        )));

        foreach ($addresses as $address) {
            if (! $this->isPublicAddress($address)) {
                throw new RuntimeException('The external image host resolves to a private or reserved address.');
            }
        }

        return [
            'host' => $host,
            'port' => $port,
            'addresses' => $addresses,
            'ip_literal' => $ipLiteral,
        ];
    }

    private function validateHostname(string $host): void
    {
        if ($host === ''
            || strlen($host) > 253
            || ! str_contains($host, '.')
            || ! preg_match('/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)(?:\.(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?))*$/', $host)) {
            throw new RuntimeException('The external image host is not a valid public hostname.');
        }

        foreach (['.localhost', '.local', '.internal', '.test', '.example', '.invalid', '.onion', '.lan', '.home'] as $suffix) {
            if ($host === ltrim($suffix, '.') || str_ends_with($host, $suffix)) {
                throw new RuntimeException('The external image host is reserved for local use.');
            }
        }
    }

    /** @return array<int, string> */
    private function lookupPublicHost(string $host): array
    {
        $records = @dns_get_record($host, DNS_A | DNS_AAAA);
        if (! is_array($records)) {
            return [];
        }

        $addresses = [];
        foreach ($records as $record) {
            foreach (['ip', 'ipv6'] as $field) {
                if (isset($record[$field]) && is_string($record[$field])) {
                    $addresses[] = $record[$field];
                }
            }
        }

        return array_values(array_unique($addresses));
    }

    private function isPublicAddress(string $address): bool
    {
        if (filter_var(
            $address,
            FILTER_VALIDATE_IP,
            FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE,
        ) === false) {
            return false;
        }

        $packed = inet_pton($address);
        if ($packed === false || strlen($packed) !== 16) {
            return true;
        }

        // Treat IPv4-mapped IPv6 addresses according to their embedded IPv4
        // destination instead of allowing an alternate spelling of loopback.
        if (substr($packed, 0, 12) === str_repeat("\0", 10)."\xff\xff") {
            $mappedIpv4 = inet_ntop(substr($packed, 12));

            return $mappedIpv4 !== false && filter_var(
                $mappedIpv4,
                FILTER_VALIDATE_IP,
                FILTER_FLAG_IPV4 | FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE,
            ) !== false;
        }

        return true;
    }
}
