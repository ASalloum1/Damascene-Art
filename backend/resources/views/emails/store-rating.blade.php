<x-email.layout>
    <p>{{ __('emails.store_rating.intro', ['number' => $number]) }}</p>
    <p>{{ __('emails.store_rating.ask') }}</p>
    <x-email.button :href="$link">{{ __('emails.store_rating.button') }}</x-email.button>
</x-email.layout>
