{{--
    The frame of every store email (ADR 0054): header, content, footer, in the email's language.
    Email programs drop <style> blocks and the attributes of <html>, so the styles are inline and
    the direction is repeated on the wrapper.
--}}
@php($rtl = app()->getLocale() === 'ar')
<!doctype html>
<html lang="{{ app()->getLocale() }}" dir="{{ $rtl ? 'rtl' : 'ltr' }}">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
</head>
<body style="margin:0;padding:0;background:#ffffff;">
<div lang="{{ app()->getLocale() }}" dir="{{ $rtl ? 'rtl' : 'ltr' }}" style="text-align:{{ $rtl ? 'right' : 'left' }};">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
        <tr>
            <td align="center" style="padding:16px;">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;font-family:Tahoma,Arial,sans-serif;font-size:16px;line-height:1.7;color:#222222;text-align:{{ $rtl ? 'right' : 'left' }};">
                    <tr>
                        <td style="padding:0 0 16px;border-bottom:1px solid #dddddd;font-size:20px;font-weight:bold;">
                            <a href="{{ \App\Support\Storefront::url() }}" style="color:#222222;text-decoration:none;">{{ __('emails.store_name') }}</a>
                        </td>
                    </tr>
                    <tr>
                        <td style="padding:16px 0;">
                            {{ $slot }}
                        </td>
                    </tr>
                    <tr>
                        <td style="padding:16px 0 0;border-top:1px solid #dddddd;font-size:13px;color:#666666;">
                            {{ __('emails.store_name') }}
                        </td>
                    </tr>
                </table>
            </td>
        </tr>
    </table>
</div>
</body>
</html>
