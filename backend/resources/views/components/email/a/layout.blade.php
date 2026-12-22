{{--
    Design A, the document: a white sheet with a navy letterhead, read from the start edge.
    Email programs drop <style> blocks, so every style is inline; `bgcolor` repeats each background
    for the programs that ignore the style.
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
<body style="margin:0;padding:0;background:{{ Color::CREAM_DARK }};">
@if ($preview)<div style="display:none;max-height:0;overflow:hidden;">{{ $preview }}</div>@endif
<div lang="{{ app()->getLocale() }}" dir="{{ $dir }}" style="text-align:{{ $start }};">
<table role="presentation" dir="{{ $dir }}" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="{{ Color::CREAM_DARK }}" style="background:{{ Color::CREAM_DARK }};">
<tr><td align="center" style="padding:16px 8px 24px;">
    <table role="presentation" dir="{{ $dir }}" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="{{ Color::WHITE }}" style="max-width:600px;background:{{ Color::WHITE }};border:1px solid {{ Color::LINE }};font-family:{{ $font }};font-size:16px;line-height:1.6;color:{{ Color::TEXT }};text-align:{{ $start }};">
        <tr>
            <td bgcolor="{{ Color::NAVY }}" style="background:{{ Color::NAVY }};border-bottom:4px solid {{ Color::GOLD }};padding:18px 20px;">
                <a href="{{ Storefront::url() }}" style="color:{{ Color::WHITE }};font-size:20px;font-weight:bold;text-decoration:none;">{{ __('emails.store_name') }}</a>
            </td>
        </tr>
        <tr>
            <td style="padding:24px 20px 28px;text-align:{{ $start }};">
                @if ($title)<h1 style="margin:0 0 16px;font-size:24px;line-height:1.35;font-weight:bold;color:{{ Color::NAVY }};">{{ $title }}</h1>@endif
                {{ $slot }}
            </td>
        </tr>
    </table>
    <table role="presentation" dir="{{ $dir }}" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;font-family:{{ $font }};font-size:14px;line-height:1.6;text-align:{{ $start }};">
        <tr><td style="padding:14px 21px 0;color:{{ Color::TEXT_SOFT }};">
            {{ __('emails.store_name') }} &nbsp;&nbsp; <a href="{{ Storefront::url('contact') }}" style="color:{{ Color::NAVY }};">{{ __('emails.contact') }}</a>
        </td></tr>
    </table>
</td></tr>
</table>
</div>
</body>
</html>
