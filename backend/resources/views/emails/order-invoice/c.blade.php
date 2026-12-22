@use('App\Support\EmailColors', 'Color')
@php
    [$start, $end] = app()->getLocale() === 'ar' ? ['right', 'left'] : ['left', 'right'];
    $dir = $start === 'right' ? 'rtl' : 'ltr';
    $label = 'font-size:14px;color:'.Color::TEXT_SOFT.';';
    $tear = 'border-top:2px dashed '.Color::LINE_STRONG.';';
@endphp
<x-email.c.layout :title="__('emails.invoice.title')" :preview="__('emails.invoice.preview', ['total' => $total])">
    {{-- What the customer checks first: where it goes, how much, and how it is paid. --}}
    <div style="{{ $label }}">{{ __('emails.invoice.deliver_to') }}</div>
    <div style="font-size:24px;line-height:1.35;font-weight:bold;color:{{ Color::NAVY }};"><bdi>{{ $recipient }}</bdi></div>
    <div style="font-size:18px;line-height:1.55;color:{{ Color::NAVY }};">
        @foreach ($address as $part)<bdi>{{ $part }}</bdi>@if ($loop->first && ! $loop->last)<br>@elseif (! $loop->last){{ __('emails.invoice.comma') }}@endif @endforeach
        <br><bdi dir="ltr">{{ $phone }}</bdi>
    </div>
    <div style="padding-top:6px;{{ $label }}">{{ __('emails.invoice.check_address') }}</div>

    <table role="presentation" dir="{{ $dir }}" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:18px;{{ $tear }}">
        <tr>
            <td width="56%" valign="top" style="padding:14px 0 0;">
                <div style="{{ $label }}">{{ __('emails.invoice.number') }}</div>
                <strong style="color:{{ Color::NAVY }};"><bdi dir="ltr">{{ $number }}</bdi></strong>
            </td>
            <td width="44%" valign="top" style="padding:14px 0 0;">
                <div style="{{ $label }}">{{ __('emails.invoice.date') }}</div>
                <strong style="color:{{ Color::NAVY }};"><bdi>{{ $date }}</bdi></strong>
            </td>
        </tr>
        <tr>
            <td colspan="2" style="padding:16px 0 0;">
                <div style="{{ $label }}">{{ __('emails.invoice.order_total') }}</div>
                <div style="font-size:28px;line-height:1.35;font-weight:bold;color:{{ Color::NAVY }};"><bdi dir="ltr">{{ $total }}</bdi></div>
                <div style="{{ $label }}">{{ __('emails.invoice.without_shipping') }}</div>
            </td>
        </tr>
        <tr>
            <td colspan="2" style="padding:14px 0 0;">
                <strong style="color:{{ Color::NAVY }};">{{ __("emails.invoice.{$payment}.title") }}</strong><br>
                {{ __("emails.invoice.{$payment}.text") }}
            </td>
        </tr>
    </table>
    <x-email.c.button :href="$orderUrl">{{ __('emails.invoice.view_order') }}</x-email.c.button>

    {{-- The packing slip under the tear line. --}}
    <h2 style="margin:26px 0 0;padding-top:18px;{{ $tear }}font-size:18px;line-height:1.4;color:{{ Color::NAVY }};">{{ __('emails.invoice.products') }}</h2>
    <table role="presentation" dir="{{ $dir }}" width="100%" cellpadding="0" cellspacing="0" border="0">
        @foreach ($products as $product)
            <tr>
                @if ($product['picture'])
                    <td width="96" valign="top" style="padding:12px 0;padding-{{ $end }}:14px;">
                        <img src="{{ $message->embedData($product['picture'], 'product-'.$loop->iteration.'.jpg', 'image/jpeg') }}" alt="" width="96" height="96" style="display:block;width:96px;height:96px;border:0;border-radius:10px;">
                    </td>
                @endif
                <td valign="middle" align="{{ $start }}" @if (! $product['picture']) colspan="2" @endif style="padding:12px 0;line-height:1.5;">
                    <bdi style="font-size:17px;font-weight:bold;color:{{ Color::NAVY }};">{{ $product['name'] }}</bdi>
                    <div style="{{ $label }}">{{ __('emails.invoice.quantity_of', ['count' => $product['quantity']]) }}@if ($product['quantity'] > 1) (<bdi dir="ltr">{{ $product['unit_price'] }}</bdi> {{ __('emails.invoice.each') }})@endif</div>
                    <bdi dir="ltr" style="font-size:17px;color:{{ Color::NAVY }};">{{ $product['total'] }}</bdi>
                </td>
            </tr>
        @endforeach
    </table>
    <table role="presentation" dir="{{ $dir }}" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:8px;border-top:1px solid {{ Color::LINE_STRONG }};">
        @if ($discount)
            <tr>
                <td align="{{ $start }}" style="padding:12px 0 2px;">{{ __('emails.invoice.subtotal') }}</td>
                <td align="{{ $end }}" style="padding:12px 0 2px;"><bdi dir="ltr">{{ $subtotal }}</bdi></td>
            </tr>
            <tr>
                <td align="{{ $start }}" style="padding:2px 0;">{{ __('emails.invoice.discount') }} @if ($coupon)(<bdi>{{ $coupon }}</bdi>)@endif</td>
                <td align="{{ $end }}" style="padding:2px 0;color:{{ Color::GREEN }};"><bdi dir="ltr">{{ $discount }}</bdi></td>
            </tr>
        @endif
        <tr>
            <td align="{{ $start }}" style="padding:12px 0 0;line-height:1.4;">
                <strong style="color:{{ Color::NAVY }};">{{ __('emails.invoice.order_total') }}</strong>
            </td>
            <td align="{{ $end }}" style="padding:12px 0 0;font-weight:bold;color:{{ Color::NAVY }};white-space:nowrap;"><bdi dir="ltr">{{ $total }}</bdi></td>
        </tr>
    </table>
</x-email.c.layout>
