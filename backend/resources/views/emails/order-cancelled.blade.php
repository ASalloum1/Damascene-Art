<x-email.layout :message="$message" :title="__('emails.order_cancelled.title')">
    <x-email.part>
        <x-email.text>{{ __('emails.order_cancelled.intro', ['number' => $number]) }}</x-email.text>
        <x-email.text>{{ __('emails.order_cancelled.nothing_owed') }}</x-email.text>
        <x-email.button :href="$link">{{ __('emails.order_cancelled.button') }}</x-email.button>
    </x-email.part>
</x-email.layout>
