{{--
    What designs D, E and F share: the document, the font and the language. Email programs drop
    <style> blocks, so every style is inline; `bgcolor` repeats each background for the programs that
    ignore the style. "light only" keeps Gmail's phone apps from turning the colours over (Google
    accounts; the others still do, and the designs stay readable there).
    The font names cover Windows, Apple and Android in that order. Android has one Arabic face for
    every name, Noto Naskh Arabic.
    Pictures have no fixed height: with pictures off, one would leave an empty box.
--}}
@use('App\Support\EmailColors', 'Color')
@props(['title' => null, 'preview' => null])
@php
    $rtl = app()->getLocale() === 'ar';
    [$dir, $start] = $rtl ? ['rtl', 'right'] : ['ltr', 'left'];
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
    @if ($title)<title>{{ $title }}</title>@endif
</head>
<body style="margin:0;padding:0;background:{{ Color::CREAM }};">
@if ($preview)<div style="display:none;max-height:0;overflow:hidden;">{{ $preview }}</div>@endif
<div lang="{{ app()->getLocale() }}" dir="{{ $dir }}" style="text-align:{{ $start }};">
<table role="presentation" dir="{{ $dir }}" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="{{ Color::CREAM }}" style="background:{{ Color::CREAM }};font-family:{{ $font }};font-size:16px;line-height:1.6;color:{{ Color::TEXT }};text-align:{{ $start }};">
{{ $slot }}
</table>
</div>
</body>
</html>
