<x-email.layout :title="$title">
    <p style="margin:0 0 10px;">{!! $first !!}</p>
    <p style="margin:0;">{{ $second }}</p>
    <x-email.button :href="$orderUrl">{{ __('emails.invoice.view_order') }}</x-email.button>
</x-email.layout>
