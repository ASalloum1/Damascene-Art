@use('App\Support\EmailColors', 'Color')
@props(['href'])
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:14px 0;">
    <tr>
        <td align="center" bgcolor="{{ Color::BUTTON }}" style="background:{{ Color::BUTTON }};border-radius:10px;">
            <a href="{{ $href }}" style="display:block;padding:13px 20px;color:{{ Color::ON_BUTTON }};font-size:17px;font-weight:bold;text-align:center;text-decoration:none;">{{ $slot }}</a>
        </td>
    </tr>
</table>
