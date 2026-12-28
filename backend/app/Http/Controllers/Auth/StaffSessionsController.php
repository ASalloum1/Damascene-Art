<?php

namespace App\Http\Controllers\Auth;

use App\Http\Controllers\Controller;
use App\Services\Auth\StaffSessions;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** «الأجهزة» on the staff profile page. */
class StaffSessionsController extends Controller
{
    public function __construct(private readonly StaffSessions $sessions) {}

    public function index(Request $request): JsonResponse
    {
        return $this->handleRequestFailure(fn (): JsonResponse => response()->json([
            'message' => 'Devices retrieved successfully.',
            'data' => ['sessions' => $this->sessions->of($request->user(), $request->session()->getId())],
        ]), 'Unable to retrieve your devices right now.', 'StaffSessionsController.index');
    }

    public function endOthers(Request $request): JsonResponse
    {
        return $this->handleRequestFailure(fn (): JsonResponse => response()->json([
            'message' => 'The other devices were signed out successfully.',
            'data' => ['ended' => $this->sessions->endOthers($request->user(), $request->session()->getId())],
        ]), 'Unable to sign out your other devices right now.', 'StaffSessionsController.endOthers');
    }
}
