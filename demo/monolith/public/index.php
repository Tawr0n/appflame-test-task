<?php

declare(strict_types=1);

// A stand-in for the PHP monolith. It does the two things the Orders service
// relies on (ADR 0008): it keeps the browser's session, and it tells nginx
// who that session is with a short-lived ES256 token.

use Jose\Component\Core\AlgorithmManager;
use Jose\Component\Core\JWK;
use Jose\Component\Signature\Algorithm\ES256;
use Jose\Component\Signature\JWSBuilder;
use Jose\Component\Signature\Serializer\CompactSerializer;

require __DIR__ . '/../vendor/autoload.php';

// The service accepts at most 5 minutes. This only has to outlive the 60 s
// nginx caches the token for.
const TOKEN_LIFETIME_SECONDS = 120;

// Demo users: logging in takes a click, not a password.
const USERS = [
    'c-1' => ['id' => 'c-1', 'role' => 'customer'],
    'c-2' => ['id' => 'c-2', 'role' => 'customer'],
    's-1' => ['id' => 's-1', 'role' => 'staff'],
];

function env(string $name): string
{
    $value = getenv($name);
    if ($value === false || $value === '') {
        throw new RuntimeException("$name is not set");
    }
    return $value;
}

function sendJson(int $status, mixed $body): void
{
    http_response_code($status);
    header('Content-Type: application/json');
    echo json_encode($body, JSON_THROW_ON_ERROR);
}

/** @return array{id: string, role: string}|null */
function currentUser(): ?array
{
    session_start(['read_and_close' => true]);
    return USERS[$_SESSION['user_id'] ?? ''] ?? null;
}

/** @param array{id: string, role: string} $user */
function identityToken(array $user): string
{
    $key = JWK::createFromJson((string) file_get_contents(env('PRIVATE_KEY_FILE')));
    $now = time();
    $claims = [
        'iss' => env('AUTH_ISSUER'),
        'aud' => env('AUTH_AUDIENCE'),
        'sub' => $user['id'],
        'role' => $user['role'],
        'iat' => $now,
        'exp' => $now + TOKEN_LIFETIME_SECONDS,
    ];

    $jws = (new JWSBuilder(new AlgorithmManager([new ES256()])))
        ->create()
        ->withPayload(json_encode($claims, JSON_THROW_ON_ERROR))
        ->addSignature($key, ['alg' => 'ES256', 'kid' => $key->get('kid')])
        ->build();

    return (new CompactSerializer())->serialize($jws, 0);
}

function logIn(): void
{
    $body = json_decode((string) file_get_contents('php://input'), true);
    $userId = is_array($body) ? ($body['userId'] ?? null) : null;
    $user = is_string($userId) ? (USERS[$userId] ?? null) : null;
    if ($user === null) {
        sendJson(422, ['error' => 'Unknown demo user']);
        return;
    }

    session_start();
    // A new id on every login prevents session fixation. It is also nginx's
    // cache key, so the previous user's token is never served to this one.
    session_regenerate_id(true);
    $_SESSION['user_id'] = $user['id'];
    sendJson(200, $user);
}

function logOut(): void
{
    session_start();
    $_SESSION = [];
    session_destroy();
    http_response_code(204);
}

function sendCurrentUser(): void
{
    $user = currentUser();
    $user === null ? sendJson(401, ['error' => 'Not logged in']) : sendJson(200, $user);
}

/** Answers nginx's `auth_request`; no browser can reach this route. */
function sendIdentityToken(): void
{
    $user = currentUser();
    if ($user === null) {
        http_response_code(401);
        return;
    }
    header('X-Identity-Token: ' . identityToken($user));
    http_response_code(200);
}

match ($_SERVER['REQUEST_METHOD'] . ' ' . $_SERVER['DOCUMENT_URI']) {
    'GET /auth/me' => sendCurrentUser(),
    'POST /auth/login' => logIn(),
    'POST /auth/logout' => logOut(),
    'GET /internal/identity-token' => sendIdentityToken(),
    default => sendJson(404, ['error' => 'Not found']),
};
