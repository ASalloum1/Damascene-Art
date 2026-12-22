@use('App\Support\EmailColors', 'Color')
@use('App\Support\EmailText', 'Text')
@php
    [$start, $end] = app()->getLocale() === 'ar' ? ['right', 'left'] : ['left', 'right'];
    // Photos stand two in a row, like the shop. A last one left alone gets the whole row, its words
    // beside it; products without a photo follow as plain lines.
    $pictured = array_values(array_filter($products, fn (array $product): bool => $product['picture'] !== null));
    $plain = array_values(array_filter($products, fn (array $product): bool => $product['picture'] === null));
    $soft = 'font-size:15px;color:'.Color::TEXT_SOFT.';';
    $line = 'border-top:1px solid '.Color::LINE.';';
    $price = 'font-size:17px;font-weight:bold;color:'.Color::GOLD_DARK.';';
@endphp
<x-email.f.layout :message="$message" :title="__('emails.invoice.title')" :preview="__('emails.invoice.preview', ['total' => Text::plain($total)])">
    <div style="padding:2px 0 16px;color:{{ Color::TEXT_SOFT }};">
        {{ __('emails.invoice.invoice') }} <strong style="color:{{ Color::NAVY }};">{{ Text::value($number) }}</strong><br>{{ Text::value($date) }}
    </div>

    @foreach (array_chunk($pictured, 2) as $row)
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
            <tr>
                @foreach ($row as $product)
                    @php($words = '<strong style="color:'.Color::NAVY.';">'.Text::value($product['name']).'</strong><div style="'.$soft.'">'.Text::value($product['quantity'].' × '.$product['unit_price']).'</div><span style="'.$price.'">'.Text::value($product['total']).'</span>')
                    <td width="50%" valign="top" style="padding:0 0 18px;padding-{{ $loop->first ? $end : $start }}:7px;line-height:1.5;">
                        <img src="{{ $message->embedData($product['picture'], 'product-'.$loop->parent->iteration.'-'.$loop->iteration.'.jpg', 'image/jpeg') }}" alt="" width="262" style="display:block;width:100%;height:auto;border:0;border-radius:10px;">
                        @if (count($row) === 2)<div style="padding-top:8px;">{!! $words !!}</div>@endif
                    </td>
                    @if (count($row) === 1)<td width="50%" valign="middle" style="padding:0 0 18px;padding-{{ $start }}:7px;line-height:1.5;">{!! $words !!}</td>@endif
                @endforeach
            </tr>
        </table>
    @endforeach

    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
        @foreach ($plain as $product)
            <tr>
                <td align="{{ $start }}" style="padding:12px 0;{{ $line }}line-height:1.5;">
                    <span style="font-weight:bold;color:{{ Color::NAVY }};">{{ Text::value($product['name']) }}</span>
                    <div style="{{ $soft }}">{{ Text::value($product['quantity'].' × '.$product['unit_price']) }}</div>
                </td>
                <td align="{{ $end }}" valign="middle" style="padding:12px 0;{{ $line }}{{ $price }}">{{ Text::value($product['total']) }}</td>
            </tr>
        @endforeach
        @foreach ($totalRows as $row)
            @php($cell = 'padding:'.($loop->first ? '14px' : '4px').' 0 4px;'.($loop->first ? $line : ''))
            <tr>
                <td align="{{ $start }}" style="{{ $cell }}color:{{ Color::TEXT_SOFT }};">{{ $row['label'] }}@if ($row['coupon']) ({{ Text::value($row['coupon']) }})@endif</td>
                <td align="{{ $end }}" style="{{ $cell }}font-weight:bold;color:{{ $row['saving'] ? Color::GREEN : Color::NAVY }};">{{ Text::value($row['amount']) }}</td>
            </tr>
        @endforeach
    </table>

    {{-- The total, how it is paid and the button, in one navy block. --}}
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:12px 0 18px;">
        <tr>
            <td bgcolor="{{ Color::NAVY }}" style="background:{{ Color::NAVY }};border-radius:16px;padding:18px 18px 0;color:{{ Color::CREAM }};">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                    <tr>
                        <td align="{{ $start }}" style="line-height:1.45;color:{{ Color::CREAM }};">
                            <strong style="font-size:18px;">{{ __('emails.invoice.order_total') }}</strong>
                            <div style="font-size:15px;color:{{ Color::GOLD_LIGHT }};">{{ __($shippingInTotal ? 'emails.invoice.with_shipping' : 'emails.invoice.without_shipping') }}</div>
                        </td>
                        <td align="{{ $end }}" valign="top" style="font-size:27px;line-height:1.3;font-weight:bold;color:{{ Color::GOLD }};white-space:nowrap;">{{ Text::value($total) }}</td>
                    </tr>
                </table>
                <div style="margin-top:12px;font-weight:bold;">{{ $payment['short'] ?? $payment['title'] }}</div>
                <x-email.f.button :href="$orderUrl">{{ __('emails.invoice.view_order') }}</x-email.f.button>
            </td>
        </tr>
    </table>

    <span style="{{ $soft }}">{{ __('emails.invoice.deliver_to') }}</span>
    <x-email.address :recipient="$recipient" :address="$address" :phone="$phone" />
    <div style="padding-top:8px;{{ $soft }}">{{ __('emails.invoice.check_address') }}</div>
</x-email.f.layout>
