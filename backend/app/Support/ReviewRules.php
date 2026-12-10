<?php

namespace App\Support;

/**
 * The review limits and periods, read by the validation rules that enforce them
 * and sent to the screens that show them, so neither side keeps its own copy (#96).
 */
final class ReviewRules
{
    public const PRODUCT_TEXT_MAX = 2000;

    public const STORE_TEXT_MAX = 500;

    public const PUBLIC_REPLY_MAX = 1000;

    public const EMAIL_REPLY_MIN = 10;

    /**
     * What a customer's review forms need.
     *
     * @return array{product_text_max: int, store_text_max: int, decision_hours: int, auto_publish_days: int}
     */
    public static function forCustomers(): array
    {
        return [
            'product_text_max' => self::PRODUCT_TEXT_MAX,
            'store_text_max' => self::STORE_TEXT_MAX,
            'decision_hours' => ReviewVisibility::DECISION_HOURS,
            'auto_publish_days' => ReviewVisibility::AUTO_PUBLISH_DAYS,
        ];
    }

    /**
     * What the staff review moderation board needs.
     *
     * @return array{public_reply_max: int, email_reply_min: int, conversation_subject_max: int, conversation_body_max: int, auto_publish_days: int}
     */
    public static function forStaff(): array
    {
        return [
            'public_reply_max' => self::PUBLIC_REPLY_MAX,
            'email_reply_min' => self::EMAIL_REPLY_MIN,
            'conversation_subject_max' => SupportConversationRules::SUBJECT_MAX,
            'conversation_body_max' => SupportConversationRules::BODY_MAX,
            'auto_publish_days' => ReviewVisibility::AUTO_PUBLISH_DAYS,
        ];
    }
}
