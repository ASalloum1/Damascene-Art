{{--
    The head of every email: the store's original logo and its name, which stays when pictures are off. The name is
    "Damascene Art" in both languages, as in the sender.
--}}
@use('App\Support\EmailColors', 'Color')
@props(['message'])
<a href="{{ \App\Support\Storefront::url() }}" style="display:block;color:{{ Color::INK }};text-decoration:none;">
    <img src="{{ $message->embed(resource_path('email/logo.png')) }}" alt="" width="84" style="display:block;width:84px;height:auto;margin:0 auto 10px;border:0;">
    <span dir="ltr" lang="en" style="display:block;font-family:Georgia,'Times New Roman',serif;font-size:28px;line-height:1.2;font-weight:bold;">{{ config('mail.from.name') }}</span>
</a>
