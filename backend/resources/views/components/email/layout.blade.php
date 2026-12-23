{{--
    The one look of every store email (ADR 0054): a white card on the site's cream page under a navy
    header with the store's name and a row of inlay stars. `title` opens the card; `preview` is the
    line an inbox shows beside the subject. A view passes its $message on, for the picture.

    Gmail drops <style> on its mobile web page and in its apps for accounts outside Google
    (https://www.caniemail.com/features/html-style/): every style is inline, the direction stands on
    the wrapper too, and `bgcolor` repeats each background. "light only" keeps
    Gmail's phone apps from turning the colours over for Google accounts
    (https://developers.google.com/workspace/gmail/design/css); elsewhere they stay readable.
    The fonts are those of Windows, Apple and Android. Pictures have no fixed height, which would
    leave an empty box when they are off.
--}}
@use('App\Support\EmailColors', 'Color')
@use('App\Support\EmailText', 'Text')
@use('App\Support\Storefront')
@props(['message', 'title', 'titleSize' => 24, 'preview' => null])
@php
    [$dir, $start] = app()->getLocale() === 'ar' ? ['rtl', 'right'] : ['ltr', 'left'];
    $font = "'Segoe UI',-apple-system,BlinkMacSystemFont,Roboto,'Noto Sans Arabic',Tahoma,Arial,sans-serif";
@endphp
<!doctype html>
<html lang="{{ app()->getLocale() }}" dir="{{ $dir }}">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="color-scheme" content="light only">
    <meta name="supported-color-schemes" content="light only">
    <meta name="format-detection" content="telephone=no,date=no,address=no,email=no">
    <title>{{ $title }}</title>
</head>
<body style="margin:0;padding:0;background:{{ Color::CREAM }};">
@if ($preview)<div style="display:none;max-height:0;overflow:hidden;">{{ $preview }}</div>@endif
<div lang="{{ app()->getLocale() }}" dir="{{ $dir }}" style="text-align:{{ $start }};">
    <table role="presentation" dir="{{ $dir }}" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="{{ Color::CREAM }}" style="background:{{ Color::CREAM }};font-family:{{ $font }};font-size:16px;line-height:1.6;color:{{ Color::TEXT }};text-align:{{ $start }};">
        <tr>
            <td align="center" style="padding:12px 12px 28px;">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;">
                    <tr>
                        <td bgcolor="{{ Color::NAVY }}" style="background:{{ Color::NAVY }};border-radius:16px 16px 0 0;">
                            <x-email.brand />
                            <img src="{{ $message->embed(resource_path('email/pattern.png')) }}" alt="" width="600" style="display:block;width:100%;height:auto;border:0;">
                        </td>
                    </tr>
                    <tr>
                        <td bgcolor="{{ Color::WHITE }}" style="background:{{ Color::WHITE }};border:1px solid {{ Color::LINE }};border-top:0;border-radius:0 0 16px 16px;padding:22px 19px 20px;">
                            <h1 style="margin:0 0 16px;font-size:{{ $titleSize }}px;line-height:1.35;font-weight:bold;color:{{ Color::NAVY }};">{{ Text::title($title) }}</h1>
                            {{ $slot }}
                        </td>
                    </tr>
                    <tr>
                        <td style="padding:16px 20px 0;font-size:15px;"><a href="{{ Storefront::url('contact') }}" style="color:{{ Color::GOLD_DARK }};">{{ __('emails.contact') }}</a></td>
                    </tr>
                </table>
            </td>
        </tr>
    </table>
</div>
</body>
</html>
