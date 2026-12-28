<x-email.layout :message="$message" :title="__('emails.store_rating.title')">
    <x-email.part>
        <x-email.text>{{ __('emails.store_rating.intro', ['number' => $number]) }}</x-email.text>
        <x-email.text>{{ __('emails.store_rating.ask') }}</x-email.text>
        <x-email.button :href="$link">{{ __('emails.store_rating.button') }}</x-email.button>
    </x-email.part>
</x-email.layout>
