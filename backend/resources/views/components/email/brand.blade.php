{{--
    The store's name in every email, and the only place that writes it: "Damascene Art" at the left
    edge and «الفن الدمشقي» under it at the right edge, in both languages, so neither follows the
    page's direction. These names are not the store's logo; the real one will stand here.
--}}
@use('App\Support\EmailColors', 'Color')
<div style="padding:16px 20px 14px;">
    <div dir="ltr" lang="en" style="text-align:left;font-size:28px;line-height:1.3;font-weight:bold;color:{{ Color::GOLD }};">
        <a href="{{ \App\Support\Storefront::url() }}" style="color:{{ Color::GOLD }};text-decoration:none;">{{ __('emails.store_name', locale: 'en') }}</a>
    </div>
    <div dir="rtl" lang="ar" style="text-align:right;padding-top:2px;font-size:16px;line-height:1.5;color:{{ Color::GOLD_LIGHT }};">
        {{ __('emails.store_name', locale: 'ar') }}
    </div>
</div>
