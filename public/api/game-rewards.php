<?php
/**
 * Premios que no son descuento: el ticket de la mochila de Argus (juego de
 * esferas) y el ticket oxidado (la terminal de la Cintiq de la Renderbox).
 *
 * Una sola fuente para las reglas; la usan el juego (profile.php, que los
 * otorga y dice el estado), el checkout (shop-checkout.php, que pone la línea
 * en 0), el pago (Shop::markPaid, que quema el ticket) y el reembolso
 * (shop-orders.php, que lo regresa).
 *
 * El ticket de la mochila (2026-11-29):
 *   - Se gana con `score` puntos en una partida limpia, si la cuenta ya vio la
 *     cinemática del final de la ofrenda (logro `requires`) y todavía no tiene
 *     el objeto (logro `unlocks`). Uno por cuenta, para siempre: no es mensual
 *     y no toca a Silver ni a Golden (se pueden ganar los dos en la misma
 *     partida).
 *   - Deja llevarse gratis (precio 0, una pieza) el producto de la tienda cuyo
 *     `reward` es esta llave. El producto otorga el logro de su `unlocks` al
 *     pagarse (o al pedirse gratis).
 *   - Vive en game_rewards: una fila por cuenta y premio. `used_at` NULL = vivo;
 *     con fecha = ya se usó en el pedido `order_id`.
 */

declare(strict_types=1);

const GAME_REWARDS = [
    'mochila' => [
        'score' => 1000,
        // Logro que hay que tener: vio la cinemática del final de la ofrenda.
        'requires' => 'of_final',
        // Logro del objeto: si ya lo tiene, no gana el ticket.
        'unlocks' => 'prop_mochila',
        'name' => 'Ticket de la mochila de Argus',
    ],
    // El ticket oxidado (Oscar, 2026-12-02): no se juega, se gana en la terminal de
    // la Cintiq junto a la Renderbox con la contraseña, que se revela al picar
    // "The Ethereans" en el About. Deja llevarse gratis la skin Cyborg (el
    // producto cuyo `reward` es 'cyborg'), sin los archivos: esos se pagan
    // (Shop::fulfill). Uno por cuenta, para siempre.
    'cyborg' => [
        'score' => 0,
        'requires' => '',
        'unlocks' => 'skin_cyborg',
        'name' => 'Ticket oxidado',
        'source' => 'terminal',
        // Se compara en minúsculas, solo letras y un espacio entre palabras.
        'password' => 'long live the etherean empire',
    ],
];

final class GameRewards
{
    public static function ensureSchema(): void
    {
        static $done = false;
        if ($done) return;
        $done = true;

        Database::query("
            CREATE TABLE IF NOT EXISTS game_rewards (
              id          INT AUTO_INCREMENT PRIMARY KEY,
              profile_id  INT NOT NULL,
              reward      VARCHAR(32) NOT NULL,
              score       INT NOT NULL DEFAULT 0,
              won_at      DATETIME NOT NULL,
              used_at     DATETIME NULL,
              order_id    INT NULL,
              UNIQUE KEY uq_profile_reward (profile_id, reward),
              INDEX idx_reward (reward, won_at)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
        ");
    }

    public static function exists(string $reward): bool
    {
        return $reward !== '' && isset(GAME_REWARDS[$reward]);
    }

    /** Lo fijo de cada premio (puntaje y nombre), para el catálogo y el juego. */
    public static function publicRewards(): array
    {
        $out = [];
        foreach (GAME_REWARDS as $key => $r) {
            // el oxidado no se gana jugando (la terminal de la Cintiq): no va en los premios del juego
            if (($r['source'] ?? '') === 'terminal') continue;
            $out[$key] = ['score' => $r['score'], 'name' => $r['name'], 'unlocks' => $r['unlocks']];
        }
        return $out;
    }

    public static function row(int $profileId, string $reward): ?array
    {
        return Database::fetchOne(
            'SELECT * FROM game_rewards WHERE profile_id = ? AND reward = ?',
            [$profileId, $reward]
        );
    }

    /** null (no lo tiene), 'available' (vivo) o 'used' (ya se usó). */
    public static function status(int $profileId, string $reward): ?string
    {
        $row = self::row($profileId, $reward);
        if (!$row) return null;
        return $row['used_at'] === null ? 'available' : 'used';
    }

    public static function hasAchievement(int $profileId, string $key): bool
    {
        if ($key === '') return false;
        return (bool)Database::fetchOne(
            'SELECT 1 FROM user_achievements WHERE user_id = ? AND achievement_key = ?',
            [$profileId, $key]
        );
    }

    /**
     * Otorga un logro a la cuenta (idempotente, como achievements.php). La
     * tabla la crea achievements.php; aquí no se crea porque esto corre dentro
     * de transacciones y un CREATE TABLE las cerraría en MySQL.
     */
    public static function grantAchievement(int $profileId, string $key, array $meta = []): bool
    {
        if (!preg_match('/^[a-z0-9_]{1,64}$/', $key)) return false;
        $stmt = Database::query(
            'INSERT IGNORE INTO user_achievements (user_id, achievement_key, metadata) VALUES (?, ?, ?)',
            [$profileId, $key, $meta ? json_encode($meta) : null]
        );
        return $stmt->rowCount() > 0;
    }

    /**
     * Decide y guarda el premio de una partida ya validada (save_score).
     * Devuelve lo que va en `reward` de la respuesta:
     *   ['kind' => 'mochila', 'awarded' => bool, 'reason' => ?string,
     *    'min_score' => int, 'ticket' => null|'available'|'used']
     * `reason` (solo sin premio): below_score | flagged | already_has | owned | no_ending.
     */
    public static function award(string $reward, array $profile, int $score, bool $clean): array
    {
        $cfg = GAME_REWARDS[$reward];
        $pid = (int)$profile['id'];
        $out = fn(bool $awarded, ?string $reason) => [
            'kind' => $reward,
            'awarded' => $awarded,
            'reason' => $reason,
            'min_score' => $cfg['score'],
            'ticket' => self::status($pid, $reward),
        ];

        if ($score < $cfg['score']) return $out(false, 'below_score');
        // Una partida marcada por la bitácora no da premio, aunque su suma llegue.
        if (!$clean) return $out(false, 'flagged');
        if (self::row($pid, $reward)) return $out(false, 'already_has');
        if (self::hasAchievement($pid, $cfg['unlocks'])) return $out(false, 'owned');
        if (!self::hasAchievement($pid, $cfg['requires'])) return $out(false, 'no_ending');

        // El UNIQUE (profile_id, reward) cuida dos partidas que terminan a la vez.
        $won = Database::query(
            'INSERT IGNORE INTO game_rewards (profile_id, reward, score, won_at) VALUES (?, ?, ?, ?)',
            [$pid, $reward, $score, date('Y-m-d H:i:s')]
        )->rowCount() > 0;
        return $out($won, $won ? null : 'already_has');
    }

    /** Lo que se escribió, en minúsculas, solo letras y un espacio entre palabras. */
    public static function normalizarClave(string $s): string
    {
        $s = mb_strtolower($s, 'UTF-8');
        $s = preg_replace('/[^a-z]+/u', ' ', $s) ?? '';
        return trim(preg_replace('/\s+/', ' ', $s) ?? '');
    }

    /**
     * El ticket que se gana con una contraseña (la terminal de la Cintiq).
     * Devuelve ['kind', 'awarded', 'reason', 'ticket']; `reason` (sin premio):
     * wrong | already_has | owned.
     */
    public static function awardByPassword(string $reward, array $profile, string $password): array
    {
        $cfg = GAME_REWARDS[$reward];
        $pid = (int)$profile['id'];
        $out = fn(bool $awarded, ?string $reason) => [
            'kind' => $reward,
            'awarded' => $awarded,
            'reason' => $reason,
            'ticket' => self::status($pid, $reward),
        ];
        if (($cfg['source'] ?? '') !== 'terminal' || !hash_equals((string)$cfg['password'], self::normalizarClave($password))) {
            return $out(false, 'wrong');
        }
        if (self::row($pid, $reward)) return $out(false, 'already_has');
        if (self::hasAchievement($pid, $cfg['unlocks'])) return $out(false, 'owned');
        $won = Database::query(
            'INSERT IGNORE INTO game_rewards (profile_id, reward, score, won_at) VALUES (?, ?, 0, ?)',
            [$pid, $reward, date('Y-m-d H:i:s')]
        )->rowCount() > 0;
        return $out($won, $won ? null : 'already_has');
    }

    /** Quema el ticket en un pedido. false si no estaba vivo. */
    public static function burn(int $profileId, string $reward, int $orderId): bool
    {
        return Database::query(
            'UPDATE game_rewards SET used_at = ?, order_id = ? WHERE profile_id = ? AND reward = ? AND used_at IS NULL',
            [date('Y-m-d H:i:s'), $orderId, $profileId, $reward]
        )->rowCount() === 1;
    }

    /** Regresa el ticket (reembolso total), solo si lo quemó ese pedido. */
    public static function restore(int $profileId, string $reward, int $orderId): bool
    {
        return Database::query(
            'UPDATE game_rewards SET used_at = NULL, order_id = NULL WHERE profile_id = ? AND reward = ? AND order_id = ? AND used_at IS NOT NULL',
            [$profileId, $reward, $orderId]
        )->rowCount() === 1;
    }
}
