@use('App\Support\EmailColors', 'Color')
@props(['href'])
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:20px 0 0;">
    <tr>
        <td align="center" bgcolor="{{ Color::GOLD }}" style="background:{{ Color::GOLD }};border-radius:10px;">
            <a href="{{ $href }}" style="display:block;padding:14px 20px;color:{{ Color::NAVY }};font-size:17px;font-weight:bold;text-decoration:none;text-align:center;">{{ $slot }}</a>
        </td>
    </tr>
</table>
