<?php

namespace App\Http\Controllers\Auth;

use App\Http\Controllers\Concerns\OpensPortalSessions;
use App\Http\Controllers\Controller;
use App\Http\Requests\Auth\LoginRequest;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Symfony\Component\HttpFoundation\Response;

class PortalSessionController extends Controller
{
    use OpensPortalSessions;

    /**
     * The session is opened on the request that BootstrapPortalSession reads; the checked one is a copy.
     * The plain request comes first: Laravel leaves it out behind a form request, which is a request too
     * (Illuminate\Routing\ResolvesRouteDependencies::alreadyInParameters()).
     */
    public function login(Request $request, LoginRequest $login): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($login, $request): JsonResponse {
            $scope = $request->attributes->get('portal.scope');
            if ($current = Auth::guard($scope)->user()) {
                if (is_string($request->input('email')) && $current->hasEmail($request->input('email'))) {
                    return $this->identity($request, $current, $scope);
                }

                return $this->alreadySignedIn();
            }

            $data = $login->validated();
            $user = User::whoseEmailIs($data['email'])->lockForUpdate()->first();
            if (! $this->isPasswordOf($user, $data['password'])) {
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
