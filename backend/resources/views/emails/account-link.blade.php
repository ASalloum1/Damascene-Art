{{-- The three account emails with one link: activation, a forgotten password and a new address (App\Mail\AccountMail). --}}
<x-email.layout :message="$message" :title="__($texts.'.subject')">
    <x-email.part>
        @if (Lang::has($texts.'.intro'))
            <x-email.text>{{ __($texts.'.intro') }}</x-email.text>
        @endif
        <x-email.button :href="$link">{{ __($texts.'.button') }}</x-email.button>
        <x-email.text>{{ __($texts.'.validity') }}</x-email.text>
        <x-email.text>{{ __($texts.'.not_you') }}</x-email.text>
    </x-email.part>
</x-email.layout>
