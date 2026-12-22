{{-- PROTOTYPE: a title, two sentences and a button, in the design being shown. --}}
@php($design = 'email.'.config('mail.invoice_design'))
<x-dynamic-component :component="$design.'.layout'" :title="$title">
    <p style="margin:0 0 10px;">{!! $first !!}</p>
    <p style="margin:0;">{{ $second }}</p>
    <x-dynamic-component :component="$design.'.button'" :href="$orderUrl">{{ __('emails.invoice.view_order') }}</x-dynamic-component>
</x-dynamic-component>
