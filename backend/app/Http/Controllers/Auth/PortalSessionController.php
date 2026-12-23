<?php

namespace App\Http\Controllers\Auth;

use App\Http\Controllers\Concerns\OpensPortalSessions;
use App\Http\Controllers\Controller;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Validator;
use Symfony\Component\HttpFoundation\Response;

class PortalSessionController extends Controller
{
    use OpensPortalSessions;

    public function login(Request $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            $scope = $request->attributes->get('portal.scope');
            if ($current = Auth::guard($scope)->user()) {
                if (is_string($request->input('email')) && $current->hasEmail($request->input('email'))) {
                    return $this->identity($request, $current, $scope);
                }

                return $this->alreadySignedIn();
            }

            $validation = Validator::make($request->all(), [
                'email' => ['required', 'string', 'email', 'max:255'],
                'password' => ['required', 'string'],
                'remember' => ['sometimes', 'boolean'],
            ]);
            if ($validation->fails()) {
                return response()->json(['message' => 'Validation failed.', 'errors' => $validation->errors()], 422);
            }
            $data = $validation->validated();
            $user = User::whoseEmailIs($data['email'])->lockForUpdate()->first();
            if (! $user?->password) {
                // As long as the check below, so the time does not tell who has an account, or one that only
                // Google opens (ADR 0057). A fixed text: PHP refuses to hash a typed password with a NUL byte
                // (ext/standard/password.c).
                Hash::make('unknown address');
            }
            if (! $user || ! Hash::check($data['password'], $user->password)) {
                return response()->json(['message' => 'Invalid credentials.'], 401);
            }

            return $this->openSession($request, $user, $data['remember'] ?? false);
        }, 'Unable to log in right now.', 'PortalSessionController.login', translateHttpExceptions: true);
    }

    public function me(Request $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            $scope = $request->attributes->get('portal.scope');
            $user = Auth::guard($scope)->user();

            return $user ? $this->identity($request, $user, $scope) : response()->json(['message' => 'Unauthenticated.'], 401);
        }, 'Unable to retrieve session right now.', 'PortalSessionController.me', translateHttpExceptions: true);
    }

    public function logout(Request $request): Response
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            Auth::guard($request->attributes->get('portal.scope'))->logoutCurrentDevice();
            $request->session()->getHandler()->destroy($request->session()->getId());
            $request->attributes->set('portal.ended', true);

            return response()->json(null, 204);
        }, 'Unable to log out right now.', 'PortalSessionController.logout', translateHttpExceptions: true);
    }
}
