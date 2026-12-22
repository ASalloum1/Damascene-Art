<x-email.layout>
    <p>{{ __('emails.email_change.intro') }}</p>
    <x-email.button :href="$link">{{ __('emails.email_change.button') }}</x-email.button>
    <p>{{ __('emails.email_change.validity') }}</p>
    <p>{{ __('emails.email_change.not_you') }}</p>
</x-email.layout>
