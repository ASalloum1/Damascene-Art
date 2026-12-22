@use('App\Support\EmailColors', 'Color')
@use('App\Support\EmailText', 'Text')
@php
    [$start, $end] = app()->getLocale() === 'ar' ? ['right', 'left'] : ['left', 'right'];
    $soft = 'font-size:15px;color:'.Color::TEXT_SOFT.';';
    $line = 'border-top:1px solid '.Color::LINE.';';
@endphp
<x-email.d.layout :title="__('emails.invoice.title')" :preview="__('emails.invoice.order_total').' '.Text::plain($total)">
    <x-slot:lead>
        {{ __('emails.invoice.invoice') }} <strong style="color:{{ Color::GOLD_DARK }};">{{ Text::value($number) }}</strong><br>{{ Text::value($date) }}
    </x-slot:lead>

    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
        @foreach ($products as $product)
            @php($cell = 'padding:12px 0;'.($loop->first ? '' : $line))
            <tr>
                @if ($product['picture'])
                    <td width="60" valign="middle" style="{{ $cell }}padding-{{ $end }}:12px;">
                        <img src="{{ $message->embedData($product['picture'], 'product-'.$loop->iteration.'.jpg', 'image/jpeg') }}" alt="" width="60" style="display:block;width:60px;height:auto;border:0;border-radius:10px;">
                    </td>
                @endif
                <td valign="middle" align="{{ $start }}" @if (! $product['picture']) colspan="2" @endif style="{{ $cell }}line-height:1.5;">
                    <span style="font-weight:bold;color:{{ Color::NAVY }};">{{ Text::value($product['name']) }}</span>
                    <div style="{{ $soft }}">{{ Text::value($product['quantity'].' × '.$product['unit_price']) }}</div>
                </td>
                <td valign="middle" align="{{ $end }}" style="{{ $cell }}font-weight:bold;color:{{ Color::NAVY }};white-space:nowrap;">{{ Text::value($product['total']) }}</td>
            </tr>
        @endforeach
        @foreach ($totalRows as $row)
            @php($cell = 'padding:'.($loop->first ? '14px' : '4px').' 0 '.($loop->last ? '14px' : '4px').';'.($loop->first ? $line : ''))
            <tr>
                <td colspan="2" align="{{ $start }}" style="{{ $cell }}color:{{ Color::TEXT_SOFT }};">{{ $row['label'] }}@if ($row['coupon']) ({{ Text::value($row['coupon']) }})@endif</td>
                <td align="{{ $end }}" style="{{ $cell }}font-weight:bold;color:{{ $row['saving'] ? Color::GREEN : Color::NAVY }};">{{ Text::value($row['amount']) }}</td>
            </tr>
        @endforeach
        <tr>
            <td colspan="2" align="{{ $start }}" style="padding:14px 0;border-top:2px solid {{ Color::GOLD }};line-height:1.45;">
                <strong style="font-size:18px;color:{{ Color::NAVY }};">{{ __('emails.invoice.order_total') }}</strong>
                <div style="{{ $soft }}">{{ __($shippingInTotal ? 'emails.invoice.with_shipping' : 'emails.invoice.without_shipping') }}</div>
            </td>
            <td align="{{ $end }}" valign="top" style="padding:12px 0 14px;border-top:2px solid {{ Color::GOLD }};font-size:23px;line-height:1.4;font-weight:bold;color:{{ Color::NAVY }};white-space:nowrap;">{{ Text::value($total) }}</td>
        </tr>
        <tr><td colspan="3" style="padding:12px 0;{{ $line }}font-weight:bold;color:{{ Color::NAVY }};">{{ $payment['short'] ?? $payment['title'] }}</td></tr>
        <tr>
            <td colspan="3" style="padding:12px 0 14px;{{ $line }}">
                <span style="{{ $soft }}">{{ __('emails.invoice.deliver_to') }}</span><br>
                <x-email.address :recipient="$recipient" :address="$address" :phone="$phone" />
            </td>
        </tr>
    </table>

    <x-slot:after><x-email.d.button :href="$orderUrl">{{ __('emails.invoice.view_order') }}</x-email.d.button></x-slot:after>
</x-email.d.layout>
