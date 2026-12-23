@use('App\Support\EmailColors', 'Color')
@props(['href'])
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:14px 0 16px;">
    <tr>
        <td align="center" bgcolor="{{ Color::GOLD }}" style="background:{{ Color::GOLD }};border-radius:10px;">
            <a href="{{ $href }}" style="display:block;padding:14px 20px; color:{{ Color::NAVY }};font-size:17px;font-weight:bold;text-align:center;text-decoration:none;">{{ $slot }}</a>
        </td>
    </tr>
</table>
