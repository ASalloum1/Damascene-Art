@use('App\Support\EmailText', 'Text')
<x-email.layout :message="$message" :title="$emailSubject">
    <x-email.part>
        <x-email.text>مرحباً {{ $customerName ? Text::value($customerName) : 'عزيزنا العميل' }}،</x-email.text>
        {{ Text::paragraph($reply) }}
    </x-email.part>
</x-email.layout>
