{{--
    The store's name in the emails: "Damascene Art" large, «الفن الدمشقي» small under it, in both
    languages (the owner, 2026-12-23). The only place that writes it; the real logo replaces what is
    inside the link.
--}}
@use('App\Support\EmailColors', 'Color')
@props(['size' => 28, 'align' => app()->getLocale() === 'ar' ? 'right' : 'left'])
<a href="{{ \App\Support\Storefront::url() }}" style="display:inline-block;text-align:{{ $align }};color:{{ Color::GOLD }};text-decoration:none;">
    <span lang="en" dir="ltr" style="display:block;font-size:{{ $size }}px;line-height:1.3;font-weight:bold;">{{ __('emails.store_name', locale: 'en') }}</span>
    <span lang="ar" dir="rtl" style="display:block;padding-top:2px;font-size:{{ round($size * 0.57) }}px;line-height:1.5;color:{{ Color::GOLD_LIGHT }};">{{ __('emails.store_name', locale: 'ar') }}</span>
</a>
