@use('App\Support\EmailColors', 'Color')
@use('App\Support\EmailText', 'Text')
@php
    [$start, $end] = app()->getLocale() === 'ar' ? ['right', 'left'] : ['left', 'right'];
    $soft = 'font-size:15px;color:'.Color::TEXT_SOFT.';';
    $line = 'border-top:1px solid '.Color::LINE.';';
@endphp
<x-email.e.layout :message="$message" :title="__('emails.invoice.title')" :preview="__('emails.invoice.preview', ['total' => Text::plain($total)])">
    <x-slot:panel>
        {{-- What the customer owes and how it is paid, before anything else. --}}
        <div style="margin-top:12px;color:{{ Color::GOLD_LIGHT }};">{{ __('emails.invoice.order_total') }}</div>
        <div style="font-size:44px;line-height:1.25;font-weight:bold;color:{{ Color::GOLD }};">{{ Text::value($total) }}</div>
        <div style="color:{{ Color::GOLD_LIGHT }};">{{ __($shippingInTotal ? 'emails.invoice.with_shipping' : 'emails.invoice.without_shipping') }}</div>
        <div style="margin-top:10px;font-size:18px;font-weight:bold;">{{ $payment['short'] ?? $payment['title'] }}</div>
        <x-email.e.button :href="$orderUrl">{{ __('emails.invoice.view_order') }}</x-email.e.button>
        <div style="color:{{ Color::GOLD_LIGHT }};">{{ __('emails.invoice.invoice') }} <strong style="color:{{ Color::CREAM }};">{{ Text::value($number) }}</strong><br>{{ Text::value($date) }}</div>
    </x-slot:panel>

    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
        @foreach ($products as $product)
            @php($cell = 'padding:14px 0;'.($loop->first ? '' : $line))
            <tr>
                @if ($product['picture'])
                    <td width="92" valign="middle" style="{{ $cell }}padding-{{ $end }}:16px;">
                        <img src="{{ $message->embedData($product['picture'], 'product-'.$loop->iteration.'.jpg', 'image/jpeg') }}" alt="" width="92" style="display:block;width:92px;height:auto;border:0;border-radius:10px;">
                    </td>
                @endif
                <td valign="middle" align="{{ $start }}" @if (! $product['picture']) colspan="2" @endif style="{{ $cell }}line-height:1.55;">
                    <span style="font-size:17px;font-weight:bold;color:{{ Color::NAVY }};">{{ Text::value($product['name']) }}</span>
                    <div style="{{ $soft }}">{{ Text::value($product['quantity'].' × '.$product['unit_price']) }}</div>
                    <span style="font-size:17px;font-weight:bold;color:{{ Color::GOLD_DARK }};">{{ Text::value($product['total']) }}</span>
                </td>
            </tr>
        @endforeach
    </table>
    @if ($totalRows)
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="{{ $line }}">
            @foreach ([...$totalRows, ['label' => __('emails.invoice.order_total'), 'coupon' => null, 'amount' => $total, 'saving' => false]] as $row)
                @php($cell = 'padding:'.($loop->first ? '14px' : '4px').' 0 '.($loop->last ? '14px' : '4px').';font-weight:'.($loop->last ? 'bold' : 'normal').';')
                <tr>
                    <td align="{{ $start }}" style="{{ $cell }}color:{{ $loop->last ? Color::NAVY : Color::TEXT_SOFT }};">{{ $row['label'] }}@if ($row['coupon']) ({{ Text::value($row['coupon']) }})@endif</td>
                    <td align="{{ $end }}" style="{{ $cell }}font-weight:bold;color:{{ $row['saving'] ? Color::GREEN : Color::NAVY }};">{{ Text::value($row['amount']) }}</td>
                </tr>
            @endforeach
        </table>
    @endif
    <div style="padding:14px 0 8px;{{ $line }}">
        <span style="{{ $soft }}">{{ __('emails.invoice.deliver_to') }}</span>
        <x-email.address :recipient="$recipient" :address="$address" :phone="$phone" />
        <div style="padding-top:8px;{{ $soft }}">{{ __('emails.invoice.check_address') }}</div>
    </div>
</x-email.e.layout>
