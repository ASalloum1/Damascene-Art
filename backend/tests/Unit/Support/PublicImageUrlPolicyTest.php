<?php

namespace Tests\Unit\Support;

use App\Support\PublicImageUrlPolicy;
use RuntimeException;
use Tests\TestCase;

class PublicImageUrlPolicyTest extends TestCase
{
    public function test_public_external_hostname_is_resolved_for_a_pinned_request(): void
    {
        $policy = new PublicImageUrlPolicy(fn (string $host): array => ['1.1.1.1']);

        $destination = $policy->validate('https://cdn.example.com/product.png');

        $this->assertSame('cdn.example.com', $destination['host']);
        $this->assertSame(443, $destination['port']);
        $this->assertSame(['1.1.1.1'], $destination['addresses']);
        $this->assertFalse($destination['ip_literal']);
    }

    public function test_any_private_or_reserved_dns_answer_rejects_the_url(): void
    {
        $policy = new PublicImageUrlPolicy(fn (string $host): array => ['1.1.1.1', '10.0.0.8']);

        $this->expectException(RuntimeException::class);
        $policy->validate('https://cdn.example.com/product.png');
    }

    public function test_private_ip_literals_and_non_http_schemes_are_rejected(): void
    {
        $policy = new PublicImageUrlPolicy(fn (string $host): array => []);

        try {
            $policy->validate('http://127.0.0.1/latest.png');
            $this->fail('A private IP literal must be rejected.');
        } catch (RuntimeException) {
            $this->assertTrue(true);
        }

        $this->expectException(RuntimeException::class);
        $policy->validate('ftp://cdn.example.com/product.png');
    }

    public function test_urls_with_credentials_or_unapproved_ports_are_rejected(): void
    {
        $policy = new PublicImageUrlPolicy(fn (string $host): array => ['1.1.1.1']);

        try {
            $policy->validate('https://user:secret@cdn.example.com/product.png');
            $this->fail('Credential-bearing URLs must be rejected.');
        } catch (RuntimeException) {
            $this->assertTrue(true);
        }

        $this->expectException(RuntimeException::class);
        $policy->validate('https://cdn.example.com:8080/product.png');
    }
}
