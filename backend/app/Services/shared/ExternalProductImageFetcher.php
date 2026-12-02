<?php

namespace App\Services\shared;

use App\Support\PublicImageUrlPolicy;
use finfo;
use Illuminate\Support\Facades\Http;
use RuntimeException;

final class ExternalProductImageFetcher
{
    public const MAX_BYTES = 10 * 1024 * 1024;

    private const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

    public function __construct(private readonly PublicImageUrlPolicy $urlPolicy) {}

    /** @return array{bytes: string, mime: string} */
    public function fetch(string $url): array
    {
        $destination = $this->urlPolicy->validate($url);
        $options = ['allow_redirects' => false, 'stream' => true];

        if (! $destination['ip_literal']) {
            if (! extension_loaded('curl') || ! defined('CURLOPT_RESOLVE')) {
                throw new RuntimeException('External image fetching requires cURL DNS pinning.');
            }

            $options['curl'] = [
                CURLOPT_RESOLVE => array_map(
                    fn (string $address): string => sprintf(
                        '%s:%s:%s',
                        $destination['host'],
                        $destination['port'],
                        str_contains($address, ':') ? '['.$address.']' : $address,
                    ),
                    $destination['addresses'],
                ),
            ];
        }

        $response = Http::accept(implode(', ', self::ALLOWED_MIME_TYPES))
            ->connectTimeout(3)
            ->timeout(15)
            ->withOptions($options)
            ->get($url);

        try {
            if (! $response->successful()) {
                throw new RuntimeException(sprintf('External image returned HTTP %d.', $response->status()));
            }

            $contentLength = $response->header('Content-Length');
            if (is_string($contentLength) && ctype_digit($contentLength) && (int) $contentLength > self::MAX_BYTES) {
                throw new RuntimeException('The external image exceeds the visual-search size limit.');
            }

            $declaredMime = strtolower(trim(explode(';', (string) $response->header('Content-Type'))[0]));
            if ($declaredMime !== ''
                && $declaredMime !== 'application/octet-stream'
                && ! in_array($declaredMime, self::ALLOWED_MIME_TYPES, true)) {
                throw new RuntimeException('The external response is not a supported image type.');
            }

            $stream = $response->toPsrResponse()->getBody();
            $bytes = '';
            while (! $stream->eof()) {
                $remaining = self::MAX_BYTES + 1 - strlen($bytes);
                $chunk = $stream->read(min(8192, $remaining));
                if ($chunk === '') {
                    break;
                }

                $bytes .= $chunk;
                if (strlen($bytes) > self::MAX_BYTES) {
                    throw new RuntimeException('The external image exceeds the visual-search size limit.');
                }
            }

            $mime = (new finfo(FILEINFO_MIME_TYPE))->buffer($bytes);
            if (! is_string($mime) || ! in_array($mime, self::ALLOWED_MIME_TYPES, true)) {
                throw new RuntimeException('The external response bytes are not a supported image.');
            }

            return ['bytes' => $bytes, 'mime' => $mime];
        } finally {
            $response->close();
        }
    }
}
