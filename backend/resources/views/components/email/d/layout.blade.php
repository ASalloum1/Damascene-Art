{{--
    Design D, the document in the store's look: one white card on the cream page. Its letterhead is
    navy, with the store's gold name over a row of inlay stars. The title and everything else stand
    in the card.
--}}
@use('App\Support\EmailColors', 'Color')
@use('App\Support\Storefront')
@props(['message', 'title' => null, 'preview' => null])
<x-email.shell :title="$title" :preview="$preview">
    <tr>
        <td align="center" style="padding:12px 12px 28px;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;">
                <tr>
                    <td bgcolor="{{ Color::NAVY }}" style="background:{{ Color::NAVY }};border-radius:16px 16px 0 0;">
                        <div style="padding:16px 20px 14px;"><x-email.brand :size="26" /></div>
                        <img src="{{ $message->embed(resource_path('email/pattern-d.png')) }}" alt="" width="600" style="display:block;width:100%;height:auto;border:0;">
                    </td>
                </tr>
                <tr>
                    <td bgcolor="{{ Color::WHITE }}" style="background:{{ Color::WHITE }};border:1px solid {{ Color::LINE }};border-top:0;border-radius:0 0 16px 16px;padding:22px 19px 20px;">
                        @if ($title)<h1 style="margin:0 0 16px;font-size:24px;line-height:1.35;font-weight:bold;color:{{ Color::NAVY }};">{{ $title }}</h1>@endif
                        {{ $slot }}
                    </td>
                </tr>
                <tr>
                    <td style="padding:16px 20px 0;font-size:15px;"><a href="{{ Storefront::url('contact') }}" style="color:{{ Color::GOLD_DARK }};">{{ __('emails.contact') }}</a></td>
                </tr>
            </table>
        </td>
    </tr>
</x-email.shell>
