<x-email.layout :message="$message" title="Sample title" preview="Sample preview">
    <x-email.part>
        <x-email.text>sample content</x-email.text>
        @if ($picture)
            <img src="{{ $message->embed($picture) }}" alt="">
        @endif
        <x-email.button :href="\App\Support\Storefront::url('orders/12?from=email')">{{ $label }}</x-email.button>
    </x-email.part>
</x-email.layout>
