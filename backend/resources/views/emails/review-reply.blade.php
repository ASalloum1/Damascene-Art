<!doctype html>
<html lang="ar" dir="rtl">
<body>
    <p>مرحباً @if ($customerName)<bdi>{{ $customerName }}</bdi>@else{{ 'عزيزنا العميل' }}@endif،</p>
    <p dir="auto">{{ $reply }}</p>
    <p>الفن الدمشقي</p>
</body>
</html>
