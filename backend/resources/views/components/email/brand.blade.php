{{--
    The store's name on navy, as in the site's header: the only place designs D, E and F write it.
    The real logo replaces what is inside the link.
    The dots under the name's last letter hang into the space above the second line, and how deep
    depends on the phone's Arabic font, so that space is generous.
    Both lines end on the right in either language, as in the site's header.
--}}
@use('App\Support\EmailColors', 'Color')
@props(['size' => 22, 'align' => 'right'])
<a href="{{ \App\Support\Storefront::url() }}" style="display:inline-block;text-align:{{ $align }};color:{{ Color::GOLD }};text-decoration:none;">
    <span lang="ar" dir="rtl" style="display:block;font-size:{{ $size }}px;line-height:1.35;font-weight:bold;">{{ __('emails.store_name', locale: 'ar') }}</span>
    <span lang="en" dir="ltr" style="display:block;padding-top:{{ round($size * 0.27) }}px;font-size:{{ max(12, round($size * 0.5)) }}px;line-height:1.35;letter-spacing:0.08em;color:{{ Color::GOLD_LIGHT }};">{{ __('emails.store_name', locale: 'en') }}</span>
</a>
