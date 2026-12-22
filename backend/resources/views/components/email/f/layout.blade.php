{{--
    Design F, the shop window: the name in the middle of a navy band, a row of inlay stars under it
    like the border of a box, and a white sheet that rises over the band's lower edge.
--}}
@use('App\Support\EmailColors', 'Color')
@use('App\Support\Storefront')
@props(['message', 'title' => null, 'preview' => null])
<x-email.shell :title="$title" :preview="$preview">
    <tr>
        <td align="center" style="padding:0 0 28px;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;">
                <tr>
                    <td align="center" bgcolor="{{ Color::NAVY }}" style="background:{{ Color::NAVY }};padding:22px 16px 16px;text-align:center;"><x-email.brand :size="30" align="center" /></td>
                </tr>
                <tr>
                    <td bgcolor="{{ Color::NAVY }}" style="background:{{ Color::NAVY }};font-size:0;line-height:0;">
                        <img src="{{ $message->embed(resource_path('email/pattern-f.png')) }}" alt="" width="600" style="display:block;width:100%;height:auto;border:0;">
                    </td>
                </tr>
                <tr>
                    <td bgcolor="{{ Color::NAVY }}" style="background:{{ Color::NAVY }};padding:16px 12px 0;font-size:0;line-height:0;">
                        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td height="20" bgcolor="{{ Color::WHITE }}" style="height:20px;background:{{ Color::WHITE }};border-radius:16px 16px 0 0;font-size:0;line-height:0;">&nbsp;</td></tr></table>
                    </td>
                </tr>
                <tr>
                    <td style="padding:0 12px;">
                        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td bgcolor="{{ Color::WHITE }}" style="background:{{ Color::WHITE }};border:1px solid {{ Color::LINE }};border-top:0;border-radius:0 0 16px 16px;padding:4px 18px 18px;">
                            @if ($title)<h1 style="margin:0;font-size:23px;line-height:1.4;font-weight:bold;color:{{ Color::NAVY }};">{{ $title }}</h1>@endif
                            {{ $slot }}
                        </td></tr></table>
                    </td>
                </tr>
                <tr>
                    <td align="center" style="padding:18px 16px 0;font-size:15px;text-align:center;"><a href="{{ Storefront::url('contact') }}" style="color:{{ Color::GOLD_DARK }};">{{ __('emails.contact') }}</a></td>
                </tr>
            </table>
        </td>
    </tr>
</x-email.shell>
