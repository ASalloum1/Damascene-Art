<?php

namespace App\Services\admins;

use App\Exceptions\SpecialOrderTransitionRefused;
use App\Models\SpecialOrder;
use App\Models\User;
use App\Support\SpecialOrderStatus;
use Illuminate\Support\Facades\DB;

/**
 * The admin moves a custom order or wholesale request through its stages (spec #245, #260).
 *
 * - Follow-up stages (SpecialOrderStatus::OPEN) move freely among themselves.
 * - From any follow-up stage: accept at the agreed price («قيد التجهيز»), reject («مرفوض»)
 *   or close («مغلق»). Each records when and by whom.
 * - After acceptance: «قيد التجهيز» → «تم الشحن» → «تم التسليم», one step at a time, or
 *   cancel («ملغي») before delivery. Delivery is the end: no return.
 *
 * A follow-up move or a decision also reads the request (its unread dot goes), as in the
 * prototype; an execution step leaves it as it is.
 *
 * The accepted request stays a special order handled by the admin; it never becomes a
 * Cart and no branch takes part (ADR 0035). A refused move throws
 * SpecialOrderTransitionRefused (409 with a code). Each move locks the row, so two tabs
 * cannot both apply a step.
 */
class SpecialRequestStageService
{
    /**
     * The admin opens a request: it is read, and a new one moves to «قيد المعالجة»
     * (round 4, #245: the stages before the decision move by themselves, never backward).
     */
    public function open(SpecialOrder $order): SpecialOrder
    {
        return $this->locked($order, function (SpecialOrder $order): void {
            $isNew = SpecialOrderStatus::normalize($order->status) === 'new';
            $order->forceFill(['is_read' => true] + ($isNew ? ['status' => 'in_progress'] : []))->save();
        });
    }

    public function setFollowUpStage(SpecialOrder $order, string $status): SpecialOrder
    {
        return $this->locked($order, function (SpecialOrder $order) use ($status): void {
            $this->assertOpen($order);
            $order->forceFill(['status' => $status, 'is_read' => true])->save();
        });
    }

    public function accept(SpecialOrder $order, float $price, User $admin): SpecialOrder
    {
        return $this->locked($order, function (SpecialOrder $order) use ($price, $admin): void {
            $this->assertOpen($order);
            $order->forceFill([
                'status' => 'processing',
                'is_read' => true,
                'agreed_price' => $price,
                'decided_at' => now(),
                'decided_by' => $admin->id,
                'decision_reason' => null,
            ])->save();
        });
    }

    /** The store declined the order («مرفوض»). */
    public function reject(SpecialOrder $order, ?string $reason, User $admin): SpecialOrder
    {
        return $this->end($order, 'rejected', $reason, $admin);
    }

    /** The inquiry ended, or the customer chose not to go on, before acceptance («مغلق»). */
    public function close(SpecialOrder $order, ?string $note, User $admin): SpecialOrder
    {
        return $this->end($order, 'closed', $note, $admin);
    }

    /**
     * The next execution step. `$status` names the step the admin saw, so a repeated
     * click or a stale tab is refused instead of moving the request twice.
     * The step to «تم التسليم» records the amount actually collected (`$collected`, USD,
     * #263), with when and by whom, inside the same lock; the log counts it by that date.
     */
    public function advance(SpecialOrder $order, string $status, User $admin, ?float $collected = null): SpecialOrder
    {
        return $this->locked($order, function (SpecialOrder $order) use ($status, $admin, $collected): void {
            $next = SpecialOrderStatus::nextExecutionStep($order->status);
            if ($next === null) {
                throw new SpecialOrderTransitionRefused(SpecialOrderTransitionRefused::NOT_IN_EXECUTION);
            }
            if ($status !== $next) {
                throw new SpecialOrderTransitionRefused(SpecialOrderTransitionRefused::STAGE_SKIPPED);
            }
            if ($next === 'completed' && $collected === null) {
                throw new \InvalidArgumentException('Delivery needs the collected amount.');
            }
            $order->forceFill(['status' => $next] + ($next === 'completed' ? [
                'collected_amount' => $collected,
                'collected_at' => now(),
                'collected_by' => $admin->id,
            ] : []))->save();
        });
    }

    /** Stops an accepted request before delivery («ملغي»). The acceptance record stays. */
    public function cancel(SpecialOrder $order, ?string $reason, User $admin): SpecialOrder
    {
        return $this->locked($order, function (SpecialOrder $order) use ($reason, $admin): void {
            if (SpecialOrderStatus::nextExecutionStep($order->status) === null) {
                throw new SpecialOrderTransitionRefused(SpecialOrderTransitionRefused::NOT_IN_EXECUTION);
            }
            $order->forceFill([
                'status' => 'cancelled',
                'cancelled_at' => now(),
                'cancelled_by' => $admin->id,
                'cancellation_reason' => $reason,
            ])->save();
        });
    }

    private function end(SpecialOrder $order, string $status, ?string $reason, User $admin): SpecialOrder
    {
        return $this->locked($order, function (SpecialOrder $order) use ($status, $reason, $admin): void {
            $this->assertOpen($order);
            $order->forceFill([
                'status' => $status,
                'is_read' => true,
                'decided_at' => now(),
                'decided_by' => $admin->id,
                'decision_reason' => $reason,
            ])->save();
        });
    }

    private function assertOpen(SpecialOrder $order): void
    {
        if (! SpecialOrderStatus::isOpen($order->status)) {
            throw new SpecialOrderTransitionRefused(SpecialOrderTransitionRefused::REQUEST_DECIDED);
        }
    }

    /** Runs the change on a fresh, locked copy of the row and returns it. */
    private function locked(SpecialOrder $order, callable $change): SpecialOrder
    {
        return DB::transaction(function () use ($order, $change): SpecialOrder {
            $fresh = SpecialOrder::query()->lockForUpdate()->findOrFail($order->id);
            $change($fresh);

            return $fresh;
        }, attempts: 3);
    }
}
