<?php

/** What a customer reads when a request about a restoration is refused, by its code (App\Exceptions\RestorationRefused). */
return [
    'photo_required' => 'Choose a photo of the box first.',
    'photo_too_large' => 'The photo is larger than :max MB. Choose a smaller one.',
    'photo_unsupported' => 'We could not read the photo. Accepted types: JPG, PNG and WebP.',
    'photo_too_many_pixels' => 'The photo has too many pixels. Choose one of up to :megapixels megapixels.',
    'mask_required' => 'Paint the damaged area on the photo first.',
    'mask_unreadable' => 'We could not read your drawing. Paint the damaged area again.',
    'mask_size_mismatch' => 'Your drawing does not fit the photo. Paint the damaged area on this photo.',
    'mask_empty' => 'Nothing is painted on the photo. Paint the damaged area, then send it again.',
    'mask_covers_too_much' => 'The painted area covers more than :percent% of the photo. Paint the damaged area only, or send the photo to the store as it is.',
    'restoration_in_progress' => 'One of your pictures is still being prepared. You can send another when it is done.',
    'daily_limit_reached' => 'You have sent :count pictures today, the daily limit. You can send new ones tomorrow, or send this photo to the store as it is.',
    'corners_invalid' => 'These points do not outline the lid of the box. Put one point on each of its 4 or 8 corners.',
    'corners_not_expected' => 'This picture is not waiting for its corners.',
    'retry_not_possible' => 'This picture cannot be repeated now. You can repeat one that could not be prepared.',
    'note_required' => 'Write where the box is broken.',
    'note_too_long' => 'The note is longer than :max characters. Shorten it.',
    'request_invalid' => 'We could not send this request. Refresh the page, then try again.',
    'restoration_not_finished' => 'This picture is still being prepared. You can send it to the store when it is done.',
    'rate_limited' => 'Too many attempts in a short time. Wait a minute, then try again.',
    'store_busy' => 'The store is busy right now. Try again in a moment.',
    'not_found' => 'We could not find this picture.',
];
