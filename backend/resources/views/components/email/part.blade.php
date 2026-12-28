{{-- One part of the receipt, under a dashed line. --}}
<tr>
    <td style="border-top:2px dashed {{ \App\Support\EmailColors::DASH }};padding:14px 0;">
        {{ $slot }}
    </td>
</tr>
