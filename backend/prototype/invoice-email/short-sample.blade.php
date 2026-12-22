{{-- PROTOTYPE: the activation email. In D, E and F the subject is the title, and the button follows it. --}}
@use('App\Support\Storefront')
@php
    $design = config('mail.invoice_design');
    $title = __('emails.activation.subject');
@endphp
@if (in_array($design, ['a', 'b', 'c']))
    <x-dynamic-component :component="'email.'.$design.'.layout'" :title="$title">
        <p>{{ __('emails.activation.intro') }}</p>
        <x-dynamic-component :component="'email.'.$design.'.button'" :href="Storefront::url('activate')">{{ __('emails.activation.button') }}</x-dynamic-component>
        <p>{{ __('emails.activation.validity') }}</p>
        <p>{{ __('emails.activation.not_you') }}</p>
    </x-dynamic-component>
@else
    <x-dynamic-component :component="'email.'.$design.'.layout'" :message="$message" :title="$title">
        <x-dynamic-component :component="'email.'.$design.'.button'" :href="Storefront::url('activate')">{{ __('emails.activation.button') }}</x-dynamic-component>
        <p style="margin:0 0 8px;">{{ __('emails.activation.validity') }}</p>
        <p style="margin:0 0 8px;">{{ __('emails.activation.not_you') }}</p>
    </x-dynamic-component>
@endif
