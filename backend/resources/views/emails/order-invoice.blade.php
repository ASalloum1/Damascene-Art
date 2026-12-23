@use('App\Support\EmailColors', 'Color')
@use('App\Support\EmailText', 'Text')
@php
    [$start, $end] = app()->getLocale() === 'ar' ? ['right', 'left'] : ['left', 'right'];
    $soft = 'font-size:15px;color:'.Color::TEXT_SOFT.';';
    $line = 'border-top:1px solid '.Color::LINE.';';
    $head = 'padding:9px 6px;font-size:15px;font-weight:bold;color:'.Color::NAVY.';';
@endphp
<x-email.layout :message="$message" :title="__('emails.invoice.title')" :preview="$preview">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
        <tr>
            <td width="52%" valign="top" style="padding:12px 0;{{ $line }}">
                <div style="{{ $soft }}">{{ __('emails.invoice.number') }}</div>
                <strong style="white-space:nowrap;color:{{ Color::GOLD_DARK }};">{{ Text::value($number) }}</strong>
            </td>
            <td width="48%" valign="top" style="padding:12px 0;padding-{{ $start }}:10px;{{ $line }}">
                <div style="{{ $soft }}">{{ __('emails.invoice.date') }}</div>
                <strong style="color:{{ Color::NAVY }};">{{ Text::value($date) }}</strong>
            </td>
        </tr>
    </table>
    {{-- Its own table: an order number and a phone never break, and in one table their widths would add up. --}}
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
        <tr>
            <td width="52%" valign="top" style="padding:12px 0 8px;{{ $line }}">
                <div style="{{ $soft }}">{{ __('emails.invoice.customer_name') }}</div>
                <strong style="color:{{ Color::NAVY }};">{{ Text::value($recipient) }}</strong>
            </td>
            {{-- An older order can be without a phone or an address. --}}
            <td width="48%" valign="top" style="padding:12px 0 8px;padding-{{ $start }}:10px;{{ $line }}">
                @if ($phone)
                    <div style="{{ $soft }}">{{ __('emails.invoice.phone') }}</div>
                    <strong style="white-space:nowrap;color:{{ Color::NAVY }};">{{ Text::value($phone) }}</strong>
                @endif
            </td>
        </tr>
        <tr>
            <td colspan="2" style="padding:0 0 18px;">
                @if ($address)
                    <div style="{{ $soft }}">{{ __('emails.invoice.address') }}</div>
                    <strong style="color:{{ Color::NAVY }};">{!! implode(__('emails.invoice.comma'), array_map(Text::value(...), $address)) !!}</strong>
                @endif
            </td>
        </tr>
    </table>

    <table width="100%" cellpadding="0" cellspacing="0" border="0">
        <tr>
            <th scope="col" align="{{ $start }}" colspan="2" bgcolor="{{ Color::CREAM_DARK }}" style="{{ $head }}background:{{ Color::CREAM_DARK }};border-radius:{{ $start === 'right' ? '0 10px 10px 0' : '10px 0 0 10px' }};padding-{{ $start }}:12px;">{{ __('emails.invoice.product') }}</th>
            <th scope="col" align="center" bgcolor="{{ Color::CREAM_DARK }}" style="{{ $head }}background:{{ Color::CREAM_DARK }};">{{ __('emails.invoice.quantity') }}</th>
            <th scope="col" align="{{ $end }}" bgcolor="{{ Color::CREAM_DARK }}" style="{{ $head }}background:{{ Color::CREAM_DARK }};border-radius:{{ $start === 'right' ? '10px 0 0 10px' : '0 10px 10px 0' }};padding-{{ $end }}:12px;">{{ __('emails.invoice.line_total') }}</th>
        </tr>
        @foreach ($products as $product)
            @php($cell = 'padding:12px 0;'.($loop->first ? '' : $line))
            <tr>
                @if ($product['picture'])
                    <td width="60" valign="middle" style="{{ $cell }}padding-{{ $end }}:12px;">
                        <img src="{{ $message->embedData($product['picture'], 'product-'.$loop->iteration.'.jpg', 'image/jpeg') }}" alt="" width="60" style="display:block;width:60px;height:auto;border:0;border-radius:10px;">
                    </td>
                @endif
                <td valign="middle" align="{{ $start }}" @if (! $product['picture']) colspan="2" @endif style="{{ $cell }}line-height:1.5;">
                    <strong style="color:{{ Color::NAVY }};">{{ Text::value($product['name']) }}</strong>
                    <div style="{{ $soft }}">{{ Text::value($product['unit_price']) }}</div>
                </td>
                <td valign="middle" align="center" style="{{ $cell }}padding-left:6px;padding-right:6px;">{{ $product['quantity'] }}</td>
                <td valign="middle" align="{{ $end }}" style="{{ $cell }}font-weight:bold;color:{{ Color::NAVY }};white-space:nowrap;">{{ Text::value($product['total']) }}</td>
            </tr>
        @endforeach
    </table>

    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
        @foreach ($totalRows as $row)
            @php($cell = 'padding:'.($loop->first ? '12px' : '4px').' 0 '.($loop->last ? '14px' : '4px').';'.($loop->first ? $line : ''))
            <tr>
                <td align="{{ $start }}" style="{{ $cell }}color:{{ Color::TEXT_SOFT }};">{{ $row['label'] }}@if ($row['coupon']) ({{ Text::value($row['coupon']) }})@endif</td>
                <td align="{{ $end }}" style="{{ $cell }}font-weight:bold;color:{{ $row['saving'] ? Color::GREEN : Color::NAVY }};">{{ Text::value($row['amount']) }}</td>
            </tr>
        @endforeach
        <tr>
            <td bgcolor="{{ Color::NAVY }}" align="{{ $start }}" style="background:{{ Color::NAVY }};border-radius:{{ $start === 'right' ? '0 10px 10px 0' : '10px 0 0 10px' }};padding:13px 16px;line-height:1.45;color:{{ Color::CREAM }};">
                <strong style="font-size:18px;">{{ __('emails.invoice.order_total') }}</strong>
                <div style="font-size:15px;color:{{ Color::GOLD_LIGHT }};">{{ __($shippingInTotal ? 'emails.invoice.with_shipping' : 'emails.invoice.without_shipping') }}</div>
            </td>
            <td bgcolor="{{ Color::NAVY }}" align="{{ $end }}" valign="middle" style="background:{{ Color::NAVY }};border-radius:{{ $start === 'right' ? '10px 0 0 10px' : '0 10px 10px 0' }};padding:13px 16px;font-size:25px;font-weight:bold;color:{{ Color::GOLD }};white-space:nowrap;">{{ Text::value($total) }}</td>
        </tr>
    </table>
    <x-email.button :href="$orderUrl">{{ __('emails.invoice.view_order') }}</x-email.button>
    @if ($payment)
        {{-- The sentence of an order abroad is one line on a phone only when smaller and not bold. --}}
        <div style="padding-bottom:6px;{{ $abroad ? 'font-size:14px;' : 'font-size:15px;font-weight:bold;' }}color:{{ Color::RED }};">{{ $payment }}</div>
    @endif
    <div style="{{ $soft }}">{{ __('emails.invoice.check_address') }}</div>
</x-email.layout>
