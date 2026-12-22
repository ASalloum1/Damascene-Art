@props(['href'])
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:16px 0;">
    <tr>
        <td style="background:#222222;border-radius:6px;">
            <a href="{{ $href }}" style="display:inline-block;padding:12px 24px;color:#ffffff;font-weight:bold;text-decoration:none;">{{ $slot }}</a>
        </td>
    </tr>
</table>
