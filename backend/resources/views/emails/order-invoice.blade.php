@use('App\Support\EmailColors', 'Color')
@use('App\Support\EmailText', 'Text')
@php
    [$start, $end] = Text::sides();
    $table = 'role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"';
@endphp
<x-email.layout :message="$message" :title="__('emails.invoice.title')" :preview="$preview">
    <x-slot:under>
        <div>{{ __('emails.invoice.number') }} {{ Text::value($number) }}</div>
        <div>{{ Text::value($date) }}</div>
    </x-slot:under>

    <x-email.part>
        <table {!! $table !!}>
            <x-email.row :label="__('emails.invoice.customer_name')">{{ Text::value($recipient) }}</x-email.row>
            {{-- An older order can be without a phone or an address. --}}
            @if ($phone)
                <x-email.row :label="__('emails.invoice.phone')"><span style="white-space:nowrap;">{{ Text::value($phone) }}</span></x-email.row>
            @endif
            @if ($address)
                <x-email.row :label="__('emails.invoice.address')">{!! implode(__('emails.invoice.comma'), array_map(Text::value(...), $address)) !!}</x-email.row>
            @endif
        </table>
    </x-email.part>

    <x-email.part>
        <table {!! $table !!}>
            @foreach ($products as $product)
                @php($cell = 'padding:'.($loop->first ? '0' : '12px').' 0 0;font-weight:bold;color:'.Color::INK.';')
                <tr>
                    <td valign="top" align="{{ $start }}" style="{{ $cell }}">
                        {{ Text::value($product['name']) }}
                        <div style="font-size:15px;font-weight:normal;color:{{ Color::INK_SOFT }};">{{ Text::value("{$product['quantity']} × {$product['unit_price']}") }}</div>
                    </td>
                    <td valign="top" align="{{ $end }}" style="{{ $cell }}padding-{{ $start }}:14px;white-space:nowrap;">{{ Text::value($product['total']) }}</td>
                </tr>
            @endforeach
        </table>
    </x-email.part>

    @if ($totalRows)
        <x-email.part>
            <table {!! $table !!}>
                @foreach ($totalRows as $row)
                    <x-email.row :label="$row['label']" :coupon="$row['coupon']" :color="$row['saving'] ? Color::SAVING : Color::INK"><span style="white-space:nowrap;">{{ Text::value($row['amount']) }}</span></x-email.row>
                @endforeach
            </table>
        </x-email.part>
    @endif

    <x-email.part>
        <table {!! $table !!}>
            <tr>
                <td valign="top" align="{{ $start }}" style="font-size:22px;font-weight:bold;color:{{ Color::INK }};">
                    {{ __('emails.invoice.order_total') }}
                    <div style="font-size:14px;font-weight:normal;color:{{ Color::INK_SOFT }};">{{ __($shippingInTotal ? 'emails.invoice.with_shipping' : 'emails.invoice.without_shipping') }}</div>
                </td>
                <td valign="top" align="{{ $end }}" style="padding-{{ $start }}:14px;font-size:27px;line-height:1.3;font-weight:bold;color:{{ Color::INK }};white-space:nowrap;">{{ Text::value($total) }}</td>
            </tr>
        </table>
    </x-email.part>

    <x-email.part>
        @if ($payment)
            <div style="text-align:center;font-weight:bold;color:{{ Color::INK }};">{{ $payment }}</div>
        @endif
        <x-email.button :href="$orderUrl">{{ __('emails.invoice.view_order') }}</x-email.button>
        <div style="text-align:center;font-size:15px;">{{ __('emails.invoice.check_address') }}</div>
    </x-email.part>
</x-email.layout>
