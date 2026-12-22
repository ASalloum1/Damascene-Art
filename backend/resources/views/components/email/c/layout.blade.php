{{--
    Design C, the parcel: the whole email is navy, the title is written on it, and the content is
    a cream label stuck on the parcel.
--}}
@use('App\Support\EmailColors', 'Color')
@use('App\Support\Storefront')
@props(['title' => null, 'preview' => null])
@php
    $rtl = app()->getLocale() === 'ar';
    [$dir, $start] = $rtl ? ['rtl', 'right'] : ['ltr', 'left'];
    $font = "'Segoe UI',-apple-system,Roboto,Tahoma,Arial,sans-serif";
@endphp
<!doctype html>
<html lang="{{ app()->getLocale() }}" dir="{{ $dir }}">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="color-scheme" content="light">
    <meta name="format-detection" content="telephone=no,date=no,address=no,email=no">
    @if ($title)<title>{{ $title }}</title>@endif
</head>
<body style="margin:0;padding:0;background:{{ Color::NAVY }};">
@if ($preview)<div style="display:none;max-height:0;overflow:hidden;">{{ $preview }}</div>@endif
<div lang="{{ app()->getLocale() }}" dir="{{ $dir }}" style="text-align:{{ $start }};">
<table role="presentation" dir="{{ $dir }}" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="{{ Color::NAVY }}" style="background:{{ Color::NAVY }};">
<tr><td align="center" style="padding:24px 12px 28px;">
    <table role="presentation" dir="{{ $dir }}" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:576px;font-family:{{ $font }};font-size:16px;line-height:1.6;color:{{ Color::TEXT }};text-align:{{ $start }};">
        <tr>
            <td style="padding:0 8px;">
                <a href="{{ Storefront::url() }}" style="color:{{ Color::GOLD }};font-size:18px;font-weight:bold;text-decoration:none;">{{ __('emails.store_name') }}</a>
                @if ($title)<h1 style="margin:14px 0 22px;font-size:30px;line-height:1.3;font-weight:bold;color:{{ Color::CREAM }};">{{ $title }}</h1>@endif
            </td>
        </tr>
        <tr>
            <td bgcolor="{{ Color::CREAM }}" style="background:{{ Color::CREAM }};border-radius:14px;padding:22px 20px 26px;text-align:{{ $start }};">
                {{ $slot }}
            </td>
        </tr>
        <tr>
            <td style="padding:18px 8px 0;font-size:14px;color:{{ Color::GOLD_LIGHT }};">
                <a href="{{ Storefront::url('contact') }}" style="color:{{ Color::GOLD_LIGHT }};">{{ __('emails.contact') }}</a>
            </td>
        </tr>
    </table>
</td></tr>
</table>
</div>
</body>
</html>
