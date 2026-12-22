<x-email.layout>
    <p>sample content</p>
    @if ($picture)
        <img src="{{ $message->embed($picture) }}" alt="">
    @endif
    <x-email.button :href="\App\Support\Storefront::url('orders/12?from=email')">{{ $label }}</x-email.button>
</x-email.layout>
