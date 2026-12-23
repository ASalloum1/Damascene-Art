<?php

namespace Tests\Feature\Email;

use App\Mail\AccountExistsMail;
use App\Mail\ActivationMail;
use App\Mail\EmailChangeMail;
use App\Mail\PasswordResetMail;
use App\Mail\StoreMail;
use App\Services\Auth\PasswordResetLink;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/** What the four account emails show (#383, #384, #385). When each is sent is in tests/Feature/Auth. */
class AccountEmailsTest extends TestCase
{
    /** @return array<string, array{class-string<StoreMail>, string, string, list<string>}> email, language, its page, its words in order */
    public static function emails(): array
    {
        return [
            'activation, Arabic' => [ActivationMail::class, 'ar', 'activate#', ['فعّل حسابك على Damascene Art', 'تفعيل الحساب', 'الرابط صالح لمدة 24 ساعة، ويُستخدم مرة واحدة.', 'إن لم تطلب إنشاء حساب، فتجاهل هذه الرسالة.']],
            'activation, English' => [ActivationMail::class, 'en', 'activate#', ['Activate your Damascene Art account', 'Activate account', 'This link is valid for 24 hours and can be used once.', 'If you did not request an account, ignore this email.']],
            'new address, Arabic' => [EmailChangeMail::class, 'ar', 'confirm-email#', ['أكّد بريدك الجديد لحسابك على Damascene Art', 'وصلنا طلب استخدام هذا البريد', 'تأكيد البريد', '24 ساعة، ويُستخدم مرة واحدة.', 'فتجاهل هذه الرسالة']],
            'new address, English' => [EmailChangeMail::class, 'en', 'confirm-email#', ['Confirm your new Damascene Art email', 'We received a request to use this email', 'Confirm email', '24 hours and can be used once.', 'ignore this email']],
            'password, Arabic' => [PasswordResetMail::class, 'ar', 'reset-password#', ['اختر كلمة مرور جديدة لحسابك على Damascene Art', 'وصلنا طلب تعيين كلمة مرور جديدة', 'اختيار كلمة مرور جديدة', 'لمدة ساعة، ويُستخدم مرة واحدة.', 'فتجاهل هذه الرسالة']],
            'password, English' => [PasswordResetMail::class, 'en', 'reset-password#', ['Choose a new password for your Damascene Art account', 'We received a request for a new password', 'Choose a new password', 'one hour and can be used once.', 'ignore this email']],
            'account exists, Arabic' => [AccountExistsMail::class, 'ar', 'login"', ['لديك حساب على Damascene Art', 'وصلنا طلب إنشاء حساب بهذا البريد', 'تسجيل الدخول', 'هل نسيت كلمة المرور؟', 'لم يتغيّر شيء في حسابك.']],
            'account exists, English' => [AccountExistsMail::class, 'en', 'login"', ['You already have a Damascene Art account', 'We received a request for an account', 'Sign in', 'Forgot your password?', 'Nothing has changed in your account.']],
        ];
    }

    /** @param list<string> $words */
    #[DataProvider('emails')]
    public function test_a_title_then_one_button_then_what_to_know(string $email, string $language, string $page, array $words): void
    {
        config(['app.storefront_url' => 'https://shop.test']);
        $mail = match ($email) {
            AccountExistsMail::class => new AccountExistsMail(7),
            PasswordResetMail::class => new PasswordResetMail(new PasswordResetLink(7, 'secret')),
            default => new $email(7, 'secret'),
        };

        $html = $mail->locale($language)->render();

        // The Latin name keeps its own direction and stays on one line inside the title. A subject has no
        // markup: it needs none, because each one ends with the name, or is in English.
        $title = str_replace('Damascene Art', '<span dir="ltr" style="white-space:nowrap;">Damascene Art</span>', $words[0], $names);
        $this->assertSame(1, $names);
        $this->assertStringContainsString('<span dir="'.($language === 'ar' ? 'rtl' : 'ltr').'">'.$title.'</span></h1>', $html);
        // Smaller in this one, so that it takes one line on a phone (owner, 23 Dec 2026).
        $size = [$email, $language] === [ActivationMail::class, 'ar'] ? 19 : 24;
        $this->assertMatchesRegularExpression("~<h1 style=\"[^\"]*font-size:{$size}px;~", $html);
        $this->assertSame($words[0], $mail->subject);
        $this->assertDoesNotMatchRegularExpression('/[\x{200E}\x{200F}\x{202A}-\x{202E}\x{2066}-\x{2069}]/u', $words[0]);
        $this->assertMatchesRegularExpression($language === 'ar' ? '/^\p{Arabic}.* Damascene Art$/u' : '/^[ -~]+$/', $words[0]);
        $body = html_entity_decode(strip_tags(strstr($html, '<h1')));
        $this->assertMatchesRegularExpression('/'.implode('.*', array_map(fn (string $text): string => preg_quote($text, '/'), $words)).'/su', $body);
        $this->assertStringContainsString('href="https://shop.test/'.$page, $html);
        // Its one gold button; the store's name, the contact page and a forgotten password are plain links.
        $this->assertSame(1, substr_count($html, 'display:block;padding:14px 20px;'));
    }
}
