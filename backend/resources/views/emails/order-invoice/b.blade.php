@use('App\Support\EmailColors', 'Color')
@php
    [$start, $end] = app()->getLocale() === 'ar' ? ['right', 'left'] : ['left', 'right'];
    $dir = $start === 'right' ? 'rtl' : 'ltr';
    // Photos stand two in a row. A last one left alone gets the whole row, its words beside it;
    // products without a photo follow as plain lines.
    $pictured = array_values(array_filter($products, fn (array $product): bool => $product['picture'] !== null));
    $plain = array_values(array_filter($products, fn (array $product): bool => $product['picture'] === null));
    $rows = array_chunk($pictured, 2);
    $soft = 'font-size:15px;color:'.Color::TEXT_SOFT.';';
@endphp
<x-email.b.layout :title="__('emails.invoice.title')" :preview="__('emails.invoice.preview', ['total' => $total])">
    <p style="margin:0 0 24px;">
        {{ __('emails.invoice.invoice') }} <strong style="color:{{ Color::NAVY }};"><bdi dir="ltr">{{ $number }}</bdi></strong><br>
        <span style="{{ $soft }}"><bdi>{{ $date }}</bdi></span>
    </p>

    @foreach ($rows as $row)
        <table role="presentation" dir="{{ $dir }}" width="100%" cellpadding="0" cellspacing="0" border="0">
            <tr>
                @foreach ($row as $product)
                    <td width="50%" valign="top" align="center" style="padding:0 6px {{ count($row) === 2 ? '24px' : '16px' }};">
                        <img src="{{ $message->embedData($product['picture'], 'product-'.$loop->parent->iteration.'-'.$loop->iteration.'.jpg', 'image/jpeg') }}" alt="" width="272" style="display:block;width:100%;max-width:272px;height:auto;border:0;">
                        @if (count($row) === 2)
                            <div style="padding-top:10px;line-height:1.5;">
                                <bdi style="font-weight:bold;color:{{ Color::NAVY }};">{{ $product['name'] }}</bdi>
                                <div style="{{ $soft }}">{{ __('emails.invoice.quantity_of', ['count' => $product['quantity']]) }}@if ($product['quantity'] > 1) (<bdi dir="ltr">{{ $product['unit_price'] }}</bdi> {{ __('emails.invoice.each') }})@endif</div>
                                <bdi dir="ltr">{{ $product['total'] }}</bdi>
                            </div>
                        @endif
                    </td>
                    @if (count($row) === 1)
                        <td width="50%" valign="middle" align="{{ $start }}" style="padding:0 12px 16px;line-height:1.5;">
                            <bdi style="font-weight:bold;color:{{ Color::NAVY }};">{{ $product['name'] }}</bdi>
                            <div style="{{ $soft }}">{{ __('emails.invoice.quantity_of', ['count' => $product['quantity']]) }}@if ($product['quantity'] > 1) (<bdi dir="ltr">{{ $product['unit_price'] }}</bdi> {{ __('emails.invoice.each') }})@endif</div>
                            <bdi dir="ltr">{{ $product['total'] }}</bdi>
                        </td>
                    @endif
                @endforeach
            </tr>
        </table>
    @endforeach

    <table role="presentation" dir="{{ $dir }}" width="100%" cellpadding="0" cellspacing="0" border="0">
        @foreach ($plain as $product)
            <tr>
                <td align="{{ $start }}" style="padding:12px 6px;border-top:1px solid {{ Color::LINE }};line-height:1.5;">
                    <bdi style="font-weight:bold;color:{{ Color::NAVY }};">{{ $product['name'] }}</bdi>
                    <div style="{{ $soft }}">{{ __('emails.invoice.quantity_of', ['count' => $product['quantity']]) }}@if ($product['quantity'] > 1) (<bdi dir="ltr">{{ $product['unit_price'] }}</bdi> {{ __('emails.invoice.each') }})@endif</div>
                </td>
                <td align="{{ $end }}" valign="middle" style="padding:12px 6px;border-top:1px solid {{ Color::LINE }};"><bdi dir="ltr">{{ $product['total'] }}</bdi></td>
            </tr>
        @endforeach
        @if ($discount)
            <tr>
                <td align="{{ $start }}" style="padding:12px 6px 4px;border-top:1px solid {{ Color::LINE }};">{{ __('emails.invoice.subtotal') }}</td>
                <td align="{{ $end }}" style="padding:12px 6px 4px;border-top:1px solid {{ Color::LINE }};"><bdi dir="ltr">{{ $subtotal }}</bdi></td>
            </tr>
            <tr>
                <td align="{{ $start }}" style="padding:4px 6px 12px;">{{ __('emails.invoice.discount') }} @if ($coupon)(<bdi>{{ $coupon }}</bdi>)@endif</td>
                <td align="{{ $end }}" style="padding:4px 6px 12px;color:{{ Color::GREEN }};"><bdi dir="ltr">{{ $discount }}</bdi></td>
            </tr>
        @endif
        <tr>
            <td align="{{ $start }}" style="padding:14px 6px;border-top:2px solid {{ Color::GOLD }};border-bottom:2px solid {{ Color::GOLD }};line-height:1.4;">
                <strong style="font-size:19px;color:{{ Color::NAVY }};">{{ __('emails.invoice.order_total') }}</strong>
                <div style="{{ $soft }}">{{ __('emails.invoice.without_shipping') }}</div>
            </td>
            <td align="{{ $end }}" valign="middle" style="padding:14px 6px;border-top:2px solid {{ Color::GOLD }};border-bottom:2px solid {{ Color::GOLD }};font-size:24px;font-weight:bold;color:{{ Color::NAVY }};white-space:nowrap;"><bdi dir="ltr">{{ $total }}</bdi></td>
        </tr>
    </table>

    <x-email.b.button :href="$orderUrl">{{ __('emails.invoice.view_order') }}</x-email.b.button>

    <h2 style="margin:36px 0 4px;font-size:20px;line-height:1.4;color:{{ Color::NAVY }};">{{ __('emails.invoice.deliver_to') }}</h2>
    <div>
        <bdi>{{ $recipient }}</bdi><br>
        @foreach ($address as $part)<bdi>{{ $part }}</bdi>@if ($loop->first && ! $loop->last)<br>@elseif (! $loop->last){{ __('emails.invoice.comma') }}@endif @endforeach
        <br>
        <bdi dir="ltr">{{ $phone }}</bdi>
    </div>
    <h2 style="margin:26px 0 4px;font-size:20px;line-height:1.4;color:{{ Color::NAVY }};">{{ __("emails.invoice.{$payment}.title") }}</h2>
    <div>{{ __("emails.invoice.{$payment}.text") }}</div>
    <p style="margin:26px 0 0;{{ $soft }}">{{ __('emails.invoice.check_address') }}</p>
</x-email.b.layout>
