<x-email.layout>
    <p>{{ __('emails.password_reset.intro') }}</p>
    <x-email.button :href="$link">{{ __('emails.password_reset.button') }}</x-email.button>
    <p>{{ __('emails.password_reset.validity') }}</p>
    <p>{{ __('emails.password_reset.not_you') }}</p>
</x-email.layout>
