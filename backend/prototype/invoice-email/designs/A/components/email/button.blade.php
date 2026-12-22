@use('App\Support\EmailColors', 'Color')
@props(['href'])
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:24px 0 0;">
    <tr>
        <td bgcolor="{{ Color::NAVY }}" style="background:{{ Color::NAVY }};border-radius:6px;">
            <a href="{{ $href }}" style="display:inline-block;padding:13px 28px;color:{{ Color::WHITE }};font-size:16px;font-weight:bold;text-decoration:none;">{{ $slot }}</a>
        </td>
    </tr>
</table>
