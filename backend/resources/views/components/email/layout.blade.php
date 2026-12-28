{{--
    The one look of every store email (ADR 0054): the store's paper receipt on the page. The logo, the store's name and
    `title` stand in the middle of its head; `under` holds short lines below the title. The rest is one or more
    <x-email.part>, each under a dashed line. `preview` is the line an inbox shows beside the subject. A view passes
    its $message on, for the pictures.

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
@props(['message', 'title', 'preview' => null, 'under' => null])
@php
    [$start] = Text::sides();
    $dir = $start === 'right' ? 'rtl' : 'ltr';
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
<body style="margin:0;padding:0;background:{{ Color::PAGE }};">
@if ($preview)<div style="display:none;max-height:0;overflow:hidden;">{{ $preview }}</div>@endif
<div lang="{{ app()->getLocale() }}" dir="{{ $dir }}" style="text-align:{{ $start }};">
    <table role="presentation" dir="{{ $dir }}" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="{{ Color::PAGE }}" style="background:{{ Color::PAGE }};font-family:{{ $font }};font-size:16px;line-height:1.6;color:{{ Color::INK_SOFT }};">
        <tr>
            <td align="center" style="padding:22px 12px 28px;">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:460px;text-align:{{ $start }};">
                    <tr>
                        <td bgcolor="{{ Color::SHEET }}" style="background:{{ Color::SHEET }};padding:0 24px;">
                            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                                <tr>
                                    <td align="center" style="padding:28px 0 16px;font-size:15px;text-align:center;">
                                        <x-email.brand :message="$message" />
                                        <h1 style="margin:0;padding-top:14px;font-size:19px;line-height:1.6;font-weight:bold;color:{{ Color::INK }};">{{ Text::title($title) }}</h1>
                                        {{ $under }}
                                    </td>
                                </tr>
                                {{ $slot }}
                            </table>
                        </td>
                    </tr>
                    <tr>
                        <td style="font-size:0;line-height:0;"><img src="{{ $message->embed(resource_path('email/foot.png')) }}" alt="" width="460" style="display:block;width:100%;height:auto;border:0;"></td>
                    </tr>
                    <tr>
                        <td align="center" style="padding:16px 0 0;font-size:15px;text-align:center;"><a href="{{ Storefront::url('contact') }}" style="color:{{ Color::INK }};">{{ __('emails.contact') }}</a></td>
                    </tr>
                </table>
            </td>
        </tr>
    </table>
</div>
</body>
</html>
