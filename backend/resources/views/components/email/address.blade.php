{{-- Where an order goes, in designs D, E and F: the name, the street, then the rest with the phone. --}}
@use('App\Support\EmailColors', 'Color')
@use('App\Support\EmailText', 'Text')
@props(['recipient', 'address', 'phone'])
<strong style="color:{{ Color::NAVY }};">{{ Text::value($recipient) }}</strong><br>
@foreach ($address as $part){{ Text::value($part) }}@if ($loop->first)<br>@elseif (! $loop->last){{ __('emails.invoice.comma') }}@endif @endforeach
&nbsp;&nbsp;<span style="white-space:nowrap;">{{ Text::value($phone) }}</span>
