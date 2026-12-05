<?php

declare(strict_types=1);

namespace Per\Services;

use PDO;
use InvalidArgumentException;

final class SequenceGenerator
{
    private const ALLOWED_PREFIXES = ['PER-CUS', 'PER-BKG', 'PER-SEC', 'PER-TXN', 'PER-INV', 'PER-INQ'];

    public function __construct(private readonly PDO $pdo) {}

    public function nextCode(string $prefix, ?int $year = null): string
    {
        if (!in_array($prefix, self::ALLOWED_PREFIXES, true)) {
            throw new InvalidArgumentException("Invalid sequence prefix: {$prefix}");
        }

        $targetYear = $year ?? (int) gmdate('Y');
        $ownsTx = !$this->pdo->inTransaction();
        if ($ownsTx) {
            $this->pdo->beginTransaction();
        }

        try {
            $init = $this->pdo->prepare(
                'INSERT IGNORE INTO id_sequences (sequence_key, sequence_year, last_number)
                 VALUES (:key, :yr, 0)'
            );
            $init->execute([':key' => $prefix, ':yr' => $targetYear]);

            $lock = $this->pdo->prepare(
                'SELECT last_number FROM id_sequences
                 WHERE sequence_key = :key AND sequence_year = :yr
                 FOR UPDATE'
            );
            $lock->execute([':key' => $prefix, ':yr' => $targetYear]);
            $current = (int) ($lock->fetchColumn() ?: 0);
            $next = $current + 1;

            $upd = $this->pdo->prepare(
                'UPDATE id_sequences SET last_number = :next
                 WHERE sequence_key = :key AND sequence_year = :yr'
            );
            $upd->execute([':next' => $next, ':key' => $prefix, ':yr' => $targetYear]);

            if ($ownsTx) {
                $this->pdo->commit();
            }

            return sprintf('%s-%04d-%05d', $prefix, $targetYear, $next);
        } catch (\Throwable $e) {
            if ($ownsTx && $this->pdo->inTransaction()) {
                $this->pdo->rollBack();
            }
            throw $e;
        }
    }
}
