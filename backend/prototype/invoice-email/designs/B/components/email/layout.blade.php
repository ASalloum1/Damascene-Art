{{--
    Design B, the gallery: no frame and no band, everything centred on white like a printed
    catalogue, with a serif face. Georgia has no Arabic, so Arabic takes the next name a device has:
    Times New Roman (Windows, Apple) or Noto Naskh Arabic (Android, Linux), both naskh faces.
--}}
@use('App\Support\EmailColors', 'Color')
@use('App\Support\Storefront')
@props(['title' => null, 'preview' => null])
@php
    $dir = app()->getLocale() === 'ar' ? 'rtl' : 'ltr';
    $font = "Georgia,'Times New Roman','Noto Naskh Arabic',serif";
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
<body style="margin:0;padding:0;background:{{ Color::WHITE }};">
@if ($preview)<div style="display:none;max-height:0;overflow:hidden;">{{ $preview }}</div>@endif
<div lang="{{ app()->getLocale() }}" dir="{{ $dir }}" style="text-align:center;">
<table role="presentation" dir="{{ $dir }}" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="{{ Color::WHITE }}" style="background:{{ Color::WHITE }};">
<tr><td align="center" style="padding:28px 16px 32px;">
    <table role="presentation" dir="{{ $dir }}" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:568px;font-family:{{ $font }};font-size:17px;line-height:1.7;color:{{ Color::TEXT }};text-align:center;">
        <tr>
            <td align="center">
                <a href="{{ Storefront::url() }}" style="color:{{ Color::NAVY }};text-decoration:none;">
                    <span lang="ar" dir="rtl" style="display:block;font-size:30px;line-height:1.3;font-weight:bold;">{{ __('emails.store_name', locale: 'ar') }}</span>
                    <span lang="en" dir="ltr" style="display:block;font-size:15px;line-height:1.5;color:{{ Color::GOLD_DARK }};">{{ __('emails.store_name', locale: 'en') }}</span>
                </a>
            </td>
        </tr>
        <tr>
            <td align="center" style="padding:18px 0 22px;">
                <table role="presentation" width="72" cellpadding="0" cellspacing="0" border="0"><tr><td height="2" bgcolor="{{ Color::GOLD }}" style="height:2px;line-height:2px;font-size:0;background:{{ Color::GOLD }};">&nbsp;</td></tr></table>
            </td>
        </tr>
        <tr>
            <td align="center" style="text-align:center;">
                @if ($title)<h1 style="margin:0 0 12px;font-size:28px;line-height:1.35;font-weight:bold;color:{{ Color::NAVY }};">{{ $title }}</h1>@endif
                {{ $slot }}
            </td>
        </tr>
        <tr>
            <td align="center" style="padding:32px 0 0;font-size:15px;color:{{ Color::TEXT_SOFT }};">
                <a href="{{ Storefront::url('contact') }}" style="color:{{ Color::GOLD_DARK }};">{{ __('emails.contact') }}</a>
            </td>
        </tr>
    </table>
</td></tr>
</table>
</div>
</body>
</html>
