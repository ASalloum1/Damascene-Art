<x-email.layout :message="$message" :title="__('emails.account_exists.subject')">
    <x-email.text>{{ __('emails.account_exists.intro') }}</x-email.text>
    <x-email.button :href="$link">{{ __('emails.account_exists.button') }}</x-email.button>
    <x-email.text><a href="{{ $forgotPassword }}" style="color:{{ \App\Support\EmailColors::GOLD_DARK }};">{{ __('emails.account_exists.forgot_password') }}</a></x-email.text>
    <x-email.text>{{ __('emails.account_exists.not_you') }}</x-email.text>
</x-email.layout>
