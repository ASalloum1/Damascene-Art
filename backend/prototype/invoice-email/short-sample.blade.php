{{-- PROTOTYPE: the activation email. D, E and F have its shortened text; the subject is their title. --}}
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
        @foreach (__('emails.activation.short') as $sentence)<p style="margin:0 0 8px;">{{ $sentence }}</p>@endforeach
    </x-dynamic-component>
@endif
