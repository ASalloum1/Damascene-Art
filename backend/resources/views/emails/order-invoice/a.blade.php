@use('App\Support\EmailColors', 'Color')
@php
    [$start, $end] = app()->getLocale() === 'ar' ? ['right', 'left'] : ['left', 'right'];
    $dir = $start === 'right' ? 'rtl' : 'ltr';
    $label = 'font-size:14px;color:'.Color::TEXT_SOFT.';';
    $cell = 'padding:12px 5px;border-bottom:1px solid '.Color::LINE.';';
    $head = 'padding:9px 5px;font-size:14px;font-weight:bold;color:'.Color::NAVY.';border-bottom:1px solid '.Color::LINE_STRONG.';';
@endphp
<x-email.a.layout :title="__('emails.invoice.invoice')" :preview="__('emails.invoice.preview', ['total' => $total])">
    <table role="presentation" dir="{{ $dir }}" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-top:1px solid {{ Color::LINE }};">
        <tr>
            <td width="56%" valign="top" style="padding:14px 0;">
                <div style="{{ $label }}">{{ __('emails.invoice.number') }}</div>
                <strong style="color:{{ Color::NAVY }};"><bdi dir="ltr">{{ $number }}</bdi></strong>
            </td>
            <td width="44%" valign="top" style="padding:14px 0;">
                <div style="{{ $label }}">{{ __('emails.invoice.date') }}</div>
                <strong style="color:{{ Color::NAVY }};"><bdi>{{ $date }}</bdi></strong>
            </td>
        </tr>
        <tr>
            <td width="56%" valign="top" style="padding:14px 0 22px;padding-{{ $end }}:16px;border-top:1px solid {{ Color::LINE }};">
                <div style="{{ $label }}">{{ __('emails.invoice.deliver_to') }}</div>
                <strong style="color:{{ Color::NAVY }};"><bdi>{{ $recipient }}</bdi></strong><br>
                @foreach ($address as $part)<bdi>{{ $part }}</bdi>@if ($loop->first && ! $loop->last)<br>@elseif (! $loop->last){{ __('emails.invoice.comma') }}@endif @endforeach
                <br>
                <bdi dir="ltr">{{ $phone }}</bdi>
            </td>
            <td width="44%" valign="top" style="padding:14px 0 22px;border-top:1px solid {{ Color::LINE }};">
                <div style="{{ $label }}">{{ __('emails.invoice.payment') }}</div>
                <strong style="color:{{ Color::NAVY }};">{{ __("emails.invoice.{$payment}.title") }}</strong><br>
                {{ __("emails.invoice.{$payment}.text") }}
            </td>
        </tr>
    </table>

    <table dir="{{ $dir }}" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;">
        <tr bgcolor="{{ Color::BAND }}" style="background:{{ Color::BAND }};">
            <th scope="col" align="{{ $start }}" colspan="2" style="{{ $head }}">{{ __('emails.invoice.product') }}</th>
            <th scope="col" align="center" style="{{ $head }}">{{ __('emails.invoice.quantity') }}</th>
            <th scope="col" align="{{ $end }}" style="{{ $head }}">{{ __('emails.invoice.line_total') }}</th>
        </tr>
        @foreach ($products as $product)
            <tr>
                @if ($product['picture'])
                    <td width="56" valign="middle" style="{{ $cell }}">
                        <img src="{{ $message->embedData($product['picture'], 'product-'.$loop->iteration.'.jpg', 'image/jpeg') }}" alt="" width="56" height="56" style="display:block;width:56px;height:56px;border:0;">
                    </td>
                @endif
                <td valign="middle" align="{{ $start }}" @if (! $product['picture']) colspan="2" @endif style="{{ $cell }}">
                    <bdi style="font-weight:bold;color:{{ Color::NAVY }};">{{ $product['name'] }}</bdi>
                    <div style="{{ $label }}"><bdi dir="ltr">{{ $product['unit_price'] }}</bdi></div>
                </td>
                <td valign="middle" align="center" style="{{ $cell }}">{{ $product['quantity'] }}</td>
                <td valign="middle" align="{{ $end }}" style="{{ $cell }}white-space:nowrap;"><bdi dir="ltr">{{ $product['total'] }}</bdi></td>
            </tr>
        @endforeach
    </table>

    <table role="presentation" dir="{{ $dir }}" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:8px;">
        @if ($discount)
            <tr>
                <td align="{{ $start }}" style="padding:6px 8px;">{{ __('emails.invoice.subtotal') }}</td>
                <td align="{{ $end }}" style="padding:6px 8px;"><bdi dir="ltr">{{ $subtotal }}</bdi></td>
            </tr>
            <tr>
                <td align="{{ $start }}" style="padding:6px 8px 12px;">{{ __('emails.invoice.discount') }} @if ($coupon)(<bdi>{{ $coupon }}</bdi>)@endif</td>
                <td align="{{ $end }}" style="padding:6px 8px 12px;color:{{ Color::GREEN }};"><bdi dir="ltr">{{ $discount }}</bdi></td>
            </tr>
        @endif
        <tr>
            <td bgcolor="{{ Color::NAVY }}" align="{{ $start }}" style="background:{{ Color::NAVY }};padding:14px 16px;color:{{ Color::WHITE }};">
                <strong style="font-size:18px;">{{ __('emails.invoice.order_total') }}</strong>
                <div style="font-size:14px;color:{{ Color::GOLD_LIGHT }};">{{ __('emails.invoice.without_shipping') }}</div>
            </td>
            <td bgcolor="{{ Color::NAVY }}" align="{{ $end }}" valign="middle" style="background:{{ Color::NAVY }};padding:14px 16px;color:{{ Color::WHITE }};font-size:22px;font-weight:bold;white-space:nowrap;"><bdi dir="ltr">{{ $total }}</bdi></td>
        </tr>
    </table>

    <x-email.a.button :href="$orderUrl">{{ __('emails.invoice.view_order') }}</x-email.a.button>
    <p style="margin:20px 0 0;{{ $label }}">{{ __('emails.invoice.check_address') }}</p>
</x-email.a.layout>
