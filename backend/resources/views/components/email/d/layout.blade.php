{{--
    Design D, the confirmation page: the page the customer saw after confirming, as an email. The
    site's slim navy bar, the title in the middle of the cream page, one white card, navy footer.
    `lead` stands under the title and `after` under the card. No picture of its own.
--}}
@use('App\Support\EmailColors', 'Color')
@use('App\Support\Storefront')
@props(['message' => null, 'title' => null, 'preview' => null, 'lead' => null, 'after' => null])
<x-email.shell :title="$title" :preview="$preview">
    <tr>
        <td align="center" bgcolor="{{ Color::NAVY }}" style="background:{{ Color::NAVY }};border-bottom:1px solid {{ Color::GOLD }};padding:0 20px;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;"><tr><td style="padding:13px 0 12px;"><x-email.brand /></td></tr></table>
        </td>
    </tr>
    <tr>
        <td align="center" style="padding:32px 16px 28px;">
            @if ($title)<h1 style="margin:0 0 10px;font-size:26px;line-height:1.35;font-weight:bold;color:{{ Color::NAVY }};text-align:center;">{{ $title }}</h1>@endif
            @if ($lead)<div style="text-align:center;color:{{ Color::TEXT_SOFT }};">{{ $lead }}</div>@endif
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;margin-top:{{ $title ? 22 : 0 }}px;">
                <tr><td bgcolor="{{ Color::WHITE }}" style="background:{{ Color::WHITE }};border:1px solid {{ Color::LINE }};border-radius:16px;padding:8px 20px;">{{ $slot }}</td></tr>
            </table>
            {{ $after }}
        </td>
    </tr>
    <tr>
        <td align="center" bgcolor="{{ Color::NAVY }}" style="background:{{ Color::NAVY }};padding:20px 16px 22px;text-align:center;">
            <a href="{{ Storefront::url('contact') }}" style="color:{{ Color::GOLD_LIGHT }};font-size:15px;">{{ __('emails.contact') }}</a>
        </td>
    </tr>
</x-email.shell>
