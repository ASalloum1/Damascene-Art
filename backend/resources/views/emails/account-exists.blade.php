<x-email.layout>
    <p>{{ __('emails.account_exists.intro') }}</p>
    <x-email.button :href="$link">{{ __('emails.account_exists.button') }}</x-email.button>
    <p><a href="{{ $forgotPassword }}" style="color:inherit;">{{ __('emails.account_exists.forgot_password') }}</a></p>
    <p>{{ __('emails.account_exists.not_you') }}</p>
</x-email.layout>
