{{--
    The store's name in every email: "Damascene Art", as in the sender, at the left edge in both
    languages, so it does not follow the page's direction. It is not the store's logo; the real one
    will stand here.
--}}
@use('App\Support\EmailColors', 'Color')
<div dir="ltr" lang="en" style="padding:16px 20px 14px;text-align:left;font-size:28px;line-height:1.3;font-weight:bold;color:{{ Color::GOLD }};">
    <a href="{{ \App\Support\Storefront::url() }}" style="color:{{ Color::GOLD }};text-decoration:none;">{{ config('mail.from.name') }}</a>
</div>
