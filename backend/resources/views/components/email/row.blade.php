{{-- What it is on one side and its value on the other. A long value goes on under itself, and the label stays in one line. --}}
@use('App\Support\EmailColors', 'Color')
@props(['label', 'coupon' => null, 'color' => Color::INK])
@php([$start, $end] = \App\Support\EmailText::sides())
<tr>
    <td valign="top" align="{{ $start }}" style="padding:2px 0;font-size:15px;white-space:nowrap;">{{ $label }}@if ($coupon) ({{ \App\Support\EmailText::value($coupon) }})@endif</td>
    <td valign="top" align="{{ $end }}" style="padding:2px 0;padding-{{ $start }}:14px;font-weight:bold;color:{{ $color }};">{{ $slot }}</td>
</tr>
