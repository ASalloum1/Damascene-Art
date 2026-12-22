<x-email.layout>
    <p>مرحباً @if ($customerName)<bdi>{{ $customerName }}</bdi>@else{{ 'عزيزنا العميل' }}@endif،</p>
    <p dir="auto">{!! nl2br(e($reply)) !!}</p>
</x-email.layout>
