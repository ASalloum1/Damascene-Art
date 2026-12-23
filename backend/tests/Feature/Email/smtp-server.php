<?php

// A one-connection-at-a-time SMTP server for EmailDeliveryTest. It writes each accepted message to
// <folder>/<n>.eml. While <folder>/reject exists it refuses every recipient the way a real
// server does: with the address, and a link, in its answer.
//
//   php smtp-server.php <folder>    prints the port it listens on
[, $folder] = $argv;
$server = stream_socket_server('tcp://127.0.0.1:0');
echo parse_url('tcp://'.stream_socket_get_name($server, false), PHP_URL_PORT), "\n";
$received = 0;
while ($client = stream_socket_accept($server, -1)) {
    $say = fn (string $line) => fwrite($client, $line."\r\n");
    $say('220 test server');
    while (($line = fgets($client)) !== false) {
        $line = rtrim($line);
        if (str_starts_with($line, 'RCPT') && file_exists($folder.'/reject')) {
            $say('550 5.1.1 '.substr($line, 8).' refused, see https://mail.test/help?user='.substr($line, 8));
        } elseif ($line === 'DATA') {
            $say('354 go on');
            $message = '';
            while (($part = fgets($client)) !== false && rtrim($part) !== '.') {
                $message .= $part;
            }
            file_put_contents($folder.'/'.(++$received).'.eml', $message);
            $say('250 accepted');
        } elseif ($line === 'QUIT') {
            $say('221 bye');
            break;
        } else {
            $say('250 ok');
        }
    }
    fclose($client);
}
