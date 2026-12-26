<!doctype html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="robots" content="noindex">
    <title>Damascene Art API</title>
    <link rel="icon" href="data:,">
    <style>
        body { margin: 0; font-family: system-ui, sans-serif; color-scheme: light; }
        #state { max-width: 40rem; margin: 4rem auto; padding: 0 1.5rem; line-height: 1.6; }
    </style>
</head>
<body>
    <main id="state" role="status">
        <h1>Damascene Art API</h1>
        <p>Reading the code. The first time after a change this takes about 15 seconds.</p>
    </main>
    <div id="reference"></div>
    <script type="module" nonce="{{ $nonce }}" src="{{ route('api-docs.viewer', absolute: false) }}"></script>
    <script type="module" nonce="{{ $nonce }}">
        const state = document.getElementById('state');
        try {
            const answer = await fetch(@json(route('api-docs.document', absolute: false)));
            if (! answer.ok) throw new Error(`The server answered ${answer.status}. Its log (storage/logs) says why.`);
            const reference = await answer.json();
            state.remove();
            window.Redoc.init(reference, { disableTelemetry: true }, document.getElementById('reference'));
        } catch (error) {
            state.querySelector('p').textContent = `The reference could not be made. ${error.message}`;
        }
    </script>
</body>
</html>
