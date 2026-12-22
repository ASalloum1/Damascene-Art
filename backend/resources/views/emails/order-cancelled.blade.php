<x-email.layout>
    <p>{{ __('emails.order_cancelled.intro', ['number' => $number]) }}</p>
    <p>{{ __('emails.order_cancelled.nothing_owed') }}</p>
    <x-email.button :href="$link">{{ __('emails.order_cancelled.button') }}</x-email.button>
</x-email.layout>
