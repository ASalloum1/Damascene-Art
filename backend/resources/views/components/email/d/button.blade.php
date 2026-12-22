@use('App\Support\EmailColors', 'Color')
@props(['href'])
<table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0" style="margin:20px auto;">
    <tr>
        <td align="center" bgcolor="{{ Color::GOLD }}" style="background:{{ Color::GOLD }};border-radius:10px;">
            <a href="{{ $href }}" style="display:inline-block;padding:13px 40px; color:{{ Color::NAVY }};font-size:17px;font-weight:bold;text-align:center;text-decoration:none;">{{ $slot }}</a>
        </td>
    </tr>
</table>
