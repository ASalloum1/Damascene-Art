{{--
    Design E, the sign-in panel: one rounded frame whose upper part is the site's navy panel with its
    inlay pattern, and whose lower part is white. The title stands on the navy; `panel` is what else
    belongs there, such as the total of an invoice.
--}}
@use('App\Support\EmailColors', 'Color')
@use('App\Support\Storefront')
@props(['message', 'title' => null, 'preview' => null, 'panel' => null])
<x-email.shell :title="$title" :preview="$preview">
    <tr>
        <td align="center" style="padding:12px 12px 28px;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;">
                <tr>
                    <td bgcolor="{{ Color::NAVY }}" style="background:{{ Color::NAVY }};border-radius:16px 16px 0 0;color:{{ Color::CREAM }};">
                        <img src="{{ $message->embed(resource_path('email/pattern-e.png')) }}" alt="" width="600" style="display:block;width:100%;height:auto;border:0;border-radius:16px 16px 0 0;">
                        <div style="padding:14px 22px 26px;">
                        <x-email.brand :size="30" />
                        @if ($title)<h1 style="margin:18px 0 0;font-size:23px;line-height:1.4;font-weight:bold;color:{{ Color::CREAM }};">{{ $title }}</h1>@endif
                        {{ $panel }}
                        </div>
                    </td>
                </tr>
                <tr>
                    <td bgcolor="{{ Color::WHITE }}" style="background:{{ Color::WHITE }};border:1px solid {{ Color::LINE }};border-top:0;border-radius:0 0 16px 16px;padding:8px 22px 14px;">{{ $slot }}</td>
                </tr>
                <tr>
                    <td style="padding:16px 22px 0;font-size:15px;"><a href="{{ Storefront::url('contact') }}" style="color:{{ Color::GOLD_DARK }};">{{ __('emails.contact') }}</a></td>
                </tr>
            </table>
        </td>
    </tr>
</x-email.shell>
