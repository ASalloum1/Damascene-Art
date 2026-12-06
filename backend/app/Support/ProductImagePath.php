<?php

namespace App\Support;

use Illuminate\Support\Facades\Storage;

final class ProductImagePath
{
    public static function resolveStoragePath(string $value): string
    {
        $value = trim($value);
        if ($value === '') {
            return $value;
        }

        if (str_starts_with($value, '/storage/')) {
            return substr($value, strlen('/storage/'));
        }

        if (str_starts_with($value, 'storage/')) {
            return substr($value, strlen('storage/'));
        }

        $candidate = parse_url($value);
        if (! is_array($candidate) || ! isset($candidate['scheme'], $candidate['host'])) {
            return ltrim($value, '/');
        }

        // A URL with a query or fragment has presentation-specific identity.
        // Keep it intact instead of stripping pieces that may be meaningful.
        if (isset($candidate['query']) || isset($candidate['fragment'])) {
            return $value;
        }

        $publicUrl = parse_url(Storage::disk('public')->url(''));
        $configuredOrigin = parse_url((string) config('app.url'));
        $origins = array_filter([$publicUrl, $configuredOrigin]);

        foreach ($origins as $origin) {
            if (! isset($origin['host'])) {
                continue;
            }

            if (! self::sameOrigin($candidate, $origin)) {
                continue;
            }

            $basePath = rtrim((string) ($publicUrl['path'] ?? '/storage'), '/');
            if ($basePath !== '' && str_starts_with((string) ($candidate['path'] ?? ''), $basePath.'/')) {
                return substr((string) $candidate['path'], strlen($basePath) + 1);
            }
        }

        return $value;
    }

    public static function url(string $value): string
    {
        if (preg_match('/^[a-z][a-z0-9+.-]*:/i', $value) === 1) {
            return $value;
        }

        return Storage::disk('public')->url(self::resolveStoragePath($value));
    }

    private static function sameOrigin(array $left, array $right): bool
    {
        return strtolower((string) ($left['scheme'] ?? '')) === strtolower((string) ($right['scheme'] ?? ''))
            && strtolower((string) ($left['host'] ?? '')) === strtolower((string) ($right['host'] ?? ''))
            && (int) ($left['port'] ?? 0) === (int) ($right['port'] ?? 0);
    }
}
