<x-email.layout>
    <p>{{ __('emails.activation.intro') }}</p>
    <x-email.button :href="$link">{{ __('emails.activation.button') }}</x-email.button>
    <p>{{ __('emails.activation.validity') }}</p>
    <p>{{ __('emails.activation.not_you') }}</p>
</x-email.layout>
