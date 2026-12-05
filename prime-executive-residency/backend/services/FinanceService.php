<?php

declare(strict_types=1);

namespace Per\Services;

use PDO;
use RuntimeException;

final class FinanceService
{
    public function __construct(
        private readonly PDO $pdo,
        private readonly SequenceGenerator $sequences
    ) {}

    public function listAccounts(): array
    {
        return $this->pdo->query('SELECT * FROM financial_accounts ORDER BY id ASC')->fetchAll();
    }

    public function createAccount(array $payload): array
    {
        $code = strtoupper(trim((string) ($payload['code'] ?? '')));
        $name = trim((string) ($payload['name'] ?? ''));
        $type = (string) ($payload['accountType'] ?? 'bank_account');

        if (!preg_match('/^[A-Z0-9-]{3,32}$/', $code)) {
            throw new RuntimeException('Account code must contain 3-32 uppercase letters, numbers, or hyphens.');
        }
        if (strlen($name) < 2) {
            throw new RuntimeException('Account name is required.');
        }
        if (!in_array($type, ['cash_in_hand', 'bank_account', 'security_deposit_liability', 'other_account'], true)) {
            throw new RuntimeException('Invalid financial account type.');
        }

        $isLiability = $type === 'security_deposit_liability' ? 1 : 0;
        $opening = max(0.0, (float) ($payload['openingBalancePkr'] ?? 0));

        $stmt = $this->pdo->prepare(
            'INSERT INTO financial_accounts (code, name, account_type, is_liability_account, bank_name, account_number_masked, current_balance_pkr, is_active)
             VALUES (:code, :name, :atype, :liab, :bank, :mask, :bal, 1)'
        );
        $stmt->execute([
            ':code' => $code,
            ':name' => substr($name, 0, 150),
            ':atype' => $type,
            ':liab' => $isLiability,
            ':bank' => !empty($payload['bankName']) ? substr(trim((string) $payload['bankName']), 0, 120) : null,
            ':mask' => !empty($payload['accountNumberMasked']) ? substr(trim((string) $payload['accountNumberMasked']), 0, 64) : null,
            ':bal' => $opening,
        ]);

        return [
            'id' => (int) $this->pdo->lastInsertId(),
            'code' => $code,
        ];
    }

    public function listLedger(array $filters = [], int $limit = 100, int $offset = 0): array
    {
        $limit = max(1, min(300, $limit));
        $offset = max(0, $offset);

        $where = ['1=1'];
        $params = [];

        if (!empty($filters['accountId'])) {
            $where[] = 'lt.account_id = :accId';
            $params[':accId'] = (int) $filters['accountId'];
        }
        if (!empty($filters['entryType'])) {
            $where[] = 'lt.entry_type = :etype';
            $params[':etype'] = (string) $filters['entryType'];
        }
        if (!empty($filters['search'])) {
            $like = '%' . trim((string) $filters['search']) . '%';
            $where[] = '(lt.transaction_ref LIKE :s1 OR lt.description LIKE :s2 OR b.booking_code LIKE :s3 OR c.customer_code LIKE :s4)';
            $params[':s1'] = $like;
            $params[':s2'] = $like;
            $params[':s3'] = $like;
            $params[':s4'] = $like;
        }

        $whereSql = implode(' AND ', $where);
        $cntSql = "SELECT COUNT(*)
                   FROM ledger_transactions lt
                   LEFT JOIN customers c ON c.id = lt.customer_id
                   LEFT JOIN bookings b ON b.id = lt.booking_id
                   WHERE {$whereSql}";
        $cntStmt = $this->pdo->prepare($cntSql);
        $cntStmt->execute($params);
        $total = (int) $cntStmt->fetchColumn();

        $sql = "SELECT lt.*, fa.name AS account_name, c.customer_code, b.booking_code, sd.security_code,
                       u.email AS created_by_email, au.email AS approved_by_email
                FROM ledger_transactions lt
                JOIN financial_accounts fa ON fa.id = lt.account_id
                LEFT JOIN customers c ON c.id = lt.customer_id
                LEFT JOIN bookings b ON b.id = lt.booking_id
                LEFT JOIN security_deposits sd ON sd.id = lt.security_deposit_id
                LEFT JOIN users u ON u.id = lt.created_by_user_id
                LEFT JOIN users au ON au.id = lt.approved_by_user_id
                WHERE {$whereSql}
                ORDER BY lt.occurred_at DESC, lt.id DESC
                LIMIT :lim OFFSET :off";
        $stmt = $this->pdo->prepare($sql);
        foreach ($params as $k => $v) {
            $stmt->bindValue($k, $v);
        }
        $stmt->bindValue(':lim', $limit, PDO::PARAM_INT);
        $stmt->bindValue(':off', $offset, PDO::PARAM_INT);
        $stmt->execute();

        return [
            'transactions' => $stmt->fetchAll(),
            'total' => $total,
        ];
    }

    public function getReports(?string $fromDate = null, ?string $toDate = null): array
    {
        $dateWhere = ['1=1'];
        $params = [];
        if ($fromDate && preg_match('/^\d{4}-\d{2}-\d{2}$/', $fromDate)) {
            $dateWhere[] = 'occurred_at >= :fromDate';
            $params[':fromDate'] = $fromDate . ' 00:00:00';
        }
        if ($toDate && preg_match('/^\d{4}-\d{2}-\d{2}$/', $toDate)) {
            $dateWhere[] = 'occurred_at <= :toDate';
            $params[':toDate'] = $toDate . ' 23:59:59';
        }
        $dw = implode(' AND ', $dateWhere);

        $stmt = $this->pdo->prepare(
            "SELECT
               COALESCE(SUM(CASE WHEN entry_type = 'rent_receipt' AND is_liability_movement = 0 THEN amount_pkr ELSE 0 END), 0) AS rent_income,
               COALESCE(SUM(CASE WHEN entry_type IN ('other_income','security_deduction') AND direction = 'credit' AND is_liability_movement = 0 THEN amount_pkr ELSE 0 END), 0) AS other_income,
               COALESCE(SUM(CASE WHEN entry_type = 'operating_expense' AND is_liability_movement = 0 THEN amount_pkr ELSE 0 END), 0) AS operating_expenses
             FROM ledger_transactions
             WHERE {$dw}"
        );
        $stmt->execute($params);
        $ledgerTotals = $stmt->fetch() ?: [];

        $rentIncome = (float) ($ledgerTotals['rent_income'] ?? 0);
        $otherIncome = (float) ($ledgerTotals['other_income'] ?? 0);
        $totalOpRev = $rentIncome + $otherIncome;
        $opExpenses = (float) ($ledgerTotals['operating_expenses'] ?? 0);
        $netProfit = $totalOpRev - $opExpenses;

        $accTotals = $this->pdo->query(
            'SELECT
               COALESCE(SUM(CASE WHEN is_liability_account = 0 AND is_active = 1 THEN current_balance_pkr ELSE 0 END), 0) AS op_cash_bank,
               COALESCE(SUM(CASE WHEN is_liability_account = 1 AND is_active = 1 THEN current_balance_pkr ELSE 0 END), 0) AS sec_liability
             FROM financial_accounts'
        )->fetch() ?: [];

        $heldDeposits = (float) $this->pdo->query(
            "SELECT COALESCE(SUM(refundable_balance_pkr), 0)
             FROM security_deposits
             WHERE status IN ('held_liability','refund_pending_approval','partially_refunded')"
        )->fetchColumn();

        $receivables = (float) $this->pdo->query(
            "SELECT COALESCE(SUM(outstanding_balance_pkr), 0)
             FROM bookings
             WHERE status IN ('pending_approval','approved_awaiting_payment','confirmed','checked_in')"
        )->fetchColumn();

        return [
            'rentIncomePkr' => round($rentIncome, 2),
            'otherIncomePkr' => round($otherIncome, 2),
            'totalOperatingRevenuePkr' => round($totalOpRev, 2),
            'operatingExpensesPkr' => round($opExpenses, 2),
            'netOperatingProfitPkr' => round($netProfit, 2),
            'operationalCashBankPkr' => round((float) ($accTotals['op_cash_bank'] ?? 0), 2),
            'securityLiabilityBalancePkr' => round((float) ($accTotals['sec_liability'] ?? 0), 2),
            'heldRefundableDepositsPkr' => round($heldDeposits, 2),
            'outstandingReceivablesPkr' => round($receivables, 2),
        ];
    }

    public function recordIncome(array $payload, int $actorUserId): array
    {
        $accountId = (int) ($payload['accountId'] ?? 0);
        $amount = (float) ($payload['amountPkr'] ?? 0);
        $entryType = ($payload['entryType'] ?? 'other_income') === 'rent_receipt' ? 'rent_receipt' : 'other_income';
        $description = trim((string) ($payload['description'] ?? ''));

        if ($amount <= 0) {
            throw new RuntimeException('Income amount must be greater than zero.');
        }
        if (strlen($description) < 3) {
            throw new RuntimeException('Income description is required.');
        }

        $this->pdo->beginTransaction();
        try {
            $acc = $this->lockActiveAccount($accountId);
            if ((int) $acc['is_liability_account'] === 1) {
                throw new RuntimeException('Operating income cannot be posted to a Security Deposit Liability account.');
            }

            $ref = $this->sequences->nextCode('PER-TXN');
            $this->pdo->prepare('UPDATE financial_accounts SET current_balance_pkr = current_balance_pkr + :amt WHERE id = :id')
                ->execute([':amt' => $amount, ':id' => $accountId]);

            $this->insertLedgerEntry([
                'transaction_ref' => $ref,
                'idempotency_key' => 'INC-' . $ref,
                'entry_type' => $entryType,
                'account_id' => $accountId,
                'counter_account_id' => null,
                'amount_pkr' => $amount,
                'direction' => 'credit',
                'is_liability_movement' => 0,
                'customer_id' => !empty($payload['customerId']) ? (int) $payload['customerId'] : null,
                'booking_id' => !empty($payload['bookingId']) ? (int) $payload['bookingId'] : null,
                'security_deposit_id' => null,
                'vendor_id' => null,
                'description' => substr($description, 0, 255),
                'approval_state' => 'not_required',
                'approved_by_user_id' => null,
                'created_by_user_id' => $actorUserId,
            ]);

            $this->pdo->commit();
            return ['transactionRef' => $ref];
        } catch (\Throwable $e) {
            if ($this->pdo->inTransaction()) {
                $this->pdo->rollBack();
            }
            throw $e;
        }
    }

    public function recordExpense(array $payload, int $actorUserId): array
    {
        $accountId = (int) ($payload['accountId'] ?? 0);
        $amount = (float) ($payload['amountPkr'] ?? 0);
        $vendorId = !empty($payload['vendorId']) ? (int) $payload['vendorId'] : null;
        $description = trim((string) ($payload['description'] ?? ''));

        if ($amount <= 0) {
            throw new RuntimeException('Expense amount must be greater than zero.');
        }
        if (strlen($description) < 3) {
            throw new RuntimeException('Expense description is required.');
        }

        $this->pdo->beginTransaction();
        try {
            $acc = $this->lockActiveAccount($accountId);
            if ((int) $acc['is_liability_account'] === 1) {
                throw new RuntimeException('Security deposit liability accounts cannot be used to pay operating expenses.');
            }
            if ((float) $acc['current_balance_pkr'] < $amount) {
                throw new RuntimeException('Insufficient balance in selected operating account.');
            }

            $ref = $this->sequences->nextCode('PER-TXN');
            $this->pdo->prepare('UPDATE financial_accounts SET current_balance_pkr = current_balance_pkr - :amt WHERE id = :id')
                ->execute([':amt' => $amount, ':id' => $accountId]);

            $this->insertLedgerEntry([
                'transaction_ref' => $ref,
                'idempotency_key' => 'EXP-' . $ref,
                'entry_type' => 'operating_expense',
                'account_id' => $accountId,
                'counter_account_id' => null,
                'amount_pkr' => $amount,
                'direction' => 'debit',
                'is_liability_movement' => 0,
                'customer_id' => null,
                'booking_id' => null,
                'security_deposit_id' => null,
                'vendor_id' => $vendorId,
                'description' => substr($description, 0, 255),
                'approval_state' => 'not_required',
                'approved_by_user_id' => null,
                'created_by_user_id' => $actorUserId,
            ]);

            $this->pdo->commit();
            return ['transactionRef' => $ref];
        } catch (\Throwable $e) {
            if ($this->pdo->inTransaction()) {
                $this->pdo->rollBack();
            }
            throw $e;
        }
    }

    public function transferBetweenAccounts(array $payload, int $actorUserId): array
    {
        $fromId = (int) ($payload['fromAccountId'] ?? 0);
        $toId = (int) ($payload['toAccountId'] ?? 0);
        $amount = (float) ($payload['amountPkr'] ?? 0);
        $description = trim((string) ($payload['description'] ?? 'Account transfer'));

        if ($fromId <= 0 || $toId <= 0 || $fromId === $toId) {
            throw new RuntimeException('Source and destination accounts must be distinct.');
        }
        if ($amount <= 0) {
            throw new RuntimeException('Transfer amount must be greater than zero.');
        }

        $this->pdo->beginTransaction();
        try {
            // Lock in deterministic ascending ID order to avoid deadlocks
            $firstId = min($fromId, $toId);
            $secondId = max($fromId, $toId);
            $first = $this->lockActiveAccount($firstId);
            $second = $this->lockActiveAccount($secondId);

            $fromAcc = $fromId === $firstId ? $first : $second;
            $toAcc = $toId === $firstId ? $first : $second;

            if ((int) $fromAcc['is_liability_account'] !== (int) $toAcc['is_liability_account']) {
                throw new RuntimeException('Transfers cannot cross between operating cash/bank and security deposit liability accounts directly.');
            }
            if ((float) $fromAcc['current_balance_pkr'] < $amount) {
                throw new RuntimeException('Insufficient balance in source account.');
            }

            $isLiability = (int) $fromAcc['is_liability_account'];
            $debitRef = $this->sequences->nextCode('PER-TXN');
            $creditRef = $this->sequences->nextCode('PER-TXN');

            $this->pdo->prepare('UPDATE financial_accounts SET current_balance_pkr = current_balance_pkr - :amt WHERE id = :id')
                ->execute([':amt' => $amount, ':id' => $fromId]);
            $this->pdo->prepare('UPDATE financial_accounts SET current_balance_pkr = current_balance_pkr + :amt WHERE id = :id')
                ->execute([':amt' => $amount, ':id' => $toId]);

            $this->insertLedgerEntry([
                'transaction_ref' => $debitRef,
                'idempotency_key' => 'XFR-D-' . $debitRef,
                'entry_type' => 'account_transfer',
                'account_id' => $fromId,
                'counter_account_id' => $toId,
                'amount_pkr' => $amount,
                'direction' => 'debit',
                'is_liability_movement' => $isLiability,
                'customer_id' => null,
                'booking_id' => null,
                'security_deposit_id' => null,
                'vendor_id' => null,
                'description' => substr("{$description} -> {$toAcc['name']}", 0, 255),
                'approval_state' => 'not_required',
                'approved_by_user_id' => null,
                'created_by_user_id' => $actorUserId,
            ]);

            $this->insertLedgerEntry([
                'transaction_ref' => $creditRef,
                'idempotency_key' => 'XFR-C-' . $creditRef,
                'entry_type' => 'account_transfer',
                'account_id' => $toId,
                'counter_account_id' => $fromId,
                'amount_pkr' => $amount,
                'direction' => 'credit',
                'is_liability_movement' => $isLiability,
                'customer_id' => null,
                'booking_id' => null,
                'security_deposit_id' => null,
                'vendor_id' => null,
                'description' => substr("{$description} <- {$fromAcc['name']}", 0, 255),
                'approval_state' => 'not_required',
                'approved_by_user_id' => null,
                'created_by_user_id' => $actorUserId,
            ]);

            $this->pdo->commit();
            return ['debitRef' => $debitRef, 'creditRef' => $creditRef];
        } catch (\Throwable $e) {
            if ($this->pdo->inTransaction()) {
                $this->pdo->rollBack();
            }
            throw $e;
        }
    }

    public function reconcileAccount(int $accountId, float $actualBalancePkr, string $notes, int $actorUserId): array
    {
        if ($actualBalancePkr < 0) {
            throw new RuntimeException('Actual reconciled balance cannot be negative.');
        }

        $this->pdo->beginTransaction();
        try {
            $acc = $this->lockActiveAccount($accountId);
            $expected = (float) $acc['current_balance_pkr'];
            $variance = round($actualBalancePkr - $expected, 2);

            if (abs($variance) >= 0.01) {
                $ref = $this->sequences->nextCode('PER-TXN');
                $this->pdo->prepare('UPDATE financial_accounts SET current_balance_pkr = :bal WHERE id = :id')
                    ->execute([':bal' => $actualBalancePkr, ':id' => $accountId]);

                $this->insertLedgerEntry([
                    'transaction_ref' => $ref,
                    'idempotency_key' => 'REC-' . $ref,
                    'entry_type' => $variance > 0 ? 'other_income' : 'operating_expense',
                    'account_id' => $accountId,
                    'counter_account_id' => null,
                    'amount_pkr' => abs($variance),
                    'direction' => $variance > 0 ? 'credit' : 'debit',
                    'is_liability_movement' => (int) $acc['is_liability_account'],
                    'customer_id' => null,
                    'booking_id' => null,
                    'security_deposit_id' => null,
                    'vendor_id' => null,
                    'description' => substr('Reconciliation adjustment: ' . ($notes !== '' ? $notes : 'Statement match'), 0, 255),
                    'approval_state' => 'approved',
                    'approved_by_user_id' => $actorUserId,
                    'created_by_user_id' => $actorUserId,
                ]);
            }

            $this->pdo->commit();
            return [
                'accountId' => $accountId,
                'previousBalancePkr' => $expected,
                'actualBalancePkr' => $actualBalancePkr,
                'variancePkr' => $variance,
            ];
        } catch (\Throwable $e) {
            if ($this->pdo->inTransaction()) {
                $this->pdo->rollBack();
            }
            throw $e;
        }
    }

    public function listVendors(): array
    {
        return $this->pdo->query('SELECT * FROM vendors ORDER BY id DESC')->fetchAll();
    }

    public function createVendor(array $payload): array
    {
        $name = trim((string) ($payload['name'] ?? ''));
        $category = trim((string) ($payload['category'] ?? 'Maintenance'));
        $phone = trim((string) ($payload['phone'] ?? ''));

        if (strlen($name) < 2 || strlen($phone) < 7) {
            throw new RuntimeException('Vendor name and valid phone are required.');
        }

        $stmt = $this->pdo->prepare(
            'INSERT INTO vendors (name, category, phone, bank_details, is_active) VALUES (:name, :cat, :phone, :bank, 1)'
        );
        $stmt->execute([
            ':name' => substr($name, 0, 150),
            ':cat' => substr($category, 0, 80),
            ':phone' => substr($phone, 0, 32),
            ':bank' => !empty($payload['bankDetails']) ? substr(trim((string) $payload['bankDetails']), 0, 255) : null,
        ]);

        return ['id' => (int) $this->pdo->lastInsertId()];
    }

    public function updateVendor(int $id, array $payload): void
    {
        $stmt = $this->pdo->prepare('SELECT * FROM vendors WHERE id = :id LIMIT 1');
        $stmt->execute([':id' => $id]);
        $existing = $stmt->fetch();
        if (!$existing) {
            throw new RuntimeException('Vendor record not found.');
        }

        $upd = $this->pdo->prepare(
            'UPDATE vendors SET name = :name, category = :cat, phone = :phone, bank_details = :bank, is_active = :active WHERE id = :id'
        );
        $upd->execute([
            ':name' => trim((string) ($payload['name'] ?? $existing['name'])),
            ':cat' => trim((string) ($payload['category'] ?? $existing['category'])),
            ':phone' => trim((string) ($payload['phone'] ?? $existing['phone'])),
            ':bank' => array_key_exists('bankDetails', $payload)
                ? ($payload['bankDetails'] ? trim((string) $payload['bankDetails']) : null)
                : $existing['bank_details'],
            ':active' => array_key_exists('isActive', $payload) ? (!empty($payload['isActive']) ? 1 : 0) : (int) $existing['is_active'],
            ':id' => $id,
        ]);
    }

    public function listDeposits(): array
    {
        return $this->pdo->query(
            'SELECT sd.*, b.booking_code, c.customer_code, c.full_name AS customer_name, p.name AS property_name
             FROM security_deposits sd
             JOIN bookings b ON b.id = sd.booking_id
             JOIN customers c ON c.id = sd.customer_id
             JOIN properties p ON p.id = b.property_id
             ORDER BY sd.id DESC'
        )->fetchAll();
    }

    public function getCustomerDepositStatement(string $customerCode): array
    {
        $custStmt = $this->pdo->prepare('SELECT * FROM customers WHERE customer_code = :code LIMIT 1');
        $custStmt->execute([':code' => $customerCode]);
        $customer = $custStmt->fetch();
        if (!$customer) {
            throw new RuntimeException("Customer {$customerCode} not found.");
        }

        $depStmt = $this->pdo->prepare(
            'SELECT sd.*, b.booking_code, c.customer_code, c.full_name AS customer_name, p.name AS property_name
             FROM security_deposits sd
             JOIN bookings b ON b.id = sd.booking_id
             JOIN customers c ON c.id = sd.customer_id
             JOIN properties p ON p.id = b.property_id
             WHERE sd.customer_id = :cid
             ORDER BY sd.id DESC'
        );
        $depStmt->execute([':cid' => $customer['id']]);

        return [
            'customer' => $customer,
            'deposits' => $depStmt->fetchAll(),
        ];
    }

    public function refundDeposit(string $securityCode, array $payload, int $actorUserId): array
    {
        $amount = (float) ($payload['amountPkr'] ?? 0);
        $reason = trim((string) ($payload['reason'] ?? 'Security deposit refund on checkout'));
        if ($amount <= 0) {
            throw new RuntimeException('Refund amount must be greater than zero.');
        }

        $this->pdo->beginTransaction();
        try {
            $stmt = $this->pdo->prepare('SELECT * FROM security_deposits WHERE security_code = :code FOR UPDATE');
            $stmt->execute([':code' => $securityCode]);
            $dep = $stmt->fetch();
            if (!$dep) {
                throw new RuntimeException('Security deposit record not found.');
            }
            $remaining = (float) $dep['refundable_balance_pkr'];
            if ($amount > $remaining) {
                throw new RuntimeException('Refund amount exceeds remaining refundable balance.');
            }

            $liabAccId = (int) $dep['received_account_id'];
            $acc = $this->lockActiveAccount($liabAccId);
            if ((float) $acc['current_balance_pkr'] < $amount) {
                throw new RuntimeException('Security liability account balance is insufficient; verify deposit payment first.');
            }

            $newRefunded = (float) $dep['refunded_amount_pkr'] + $amount;
            $newRemaining = max(0.0, $remaining - $amount);
            $newStatus = $newRemaining <= 0.009 ? 'fully_refunded' : 'partially_refunded';

            $this->pdo->prepare(
                "UPDATE security_deposits
                 SET refunded_amount_pkr = :ref,
                     refundable_balance_pkr = :rem,
                     status = :st,
                     refund_approval_state = 'approved',
                     approved_by_user_id = :uid
                 WHERE id = :id"
            )->execute([
                ':ref' => $newRefunded,
                ':rem' => $newRemaining,
                ':st' => $newStatus,
                ':uid' => $actorUserId,
                ':id' => $dep['id'],
            ]);

            $this->pdo->prepare('UPDATE financial_accounts SET current_balance_pkr = current_balance_pkr - :amt WHERE id = :id')
                ->execute([':amt' => $amount, ':id' => $liabAccId]);

            $ref = $this->sequences->nextCode('PER-TXN');
            $this->insertLedgerEntry([
                'transaction_ref' => $ref,
                'idempotency_key' => 'SEC-REF-' . $ref,
                'entry_type' => 'security_refund',
                'account_id' => $liabAccId,
                'counter_account_id' => null,
                'amount_pkr' => $amount,
                'direction' => 'debit',
                'is_liability_movement' => 1,
                'customer_id' => (int) $dep['customer_id'],
                'booking_id' => (int) $dep['booking_id'],
                'security_deposit_id' => (int) $dep['id'],
                'vendor_id' => null,
                'description' => substr("Security refund ({$securityCode}): {$reason}", 0, 255),
                'approval_state' => 'approved',
                'approved_by_user_id' => $actorUserId,
                'created_by_user_id' => $actorUserId,
            ]);

            $this->pdo->commit();
            return [
                'securityCode' => $securityCode,
                'status' => $newStatus,
                'refundableBalancePkr' => $newRemaining,
                'transactionRef' => $ref,
            ];
        } catch (\Throwable $e) {
            if ($this->pdo->inTransaction()) {
                $this->pdo->rollBack();
            }
            throw $e;
        }
    }

    public function deductDeposit(string $securityCode, array $payload, int $actorUserId, bool $transferToRevenue = true): array
    {
        $amount = (float) ($payload['amountPkr'] ?? 0);
        $reason = trim((string) ($payload['reason'] ?? 'Property damage / utility deduction'));
        if ($amount <= 0) {
            throw new RuntimeException('Deduction amount must be greater than zero.');
        }

        $this->pdo->beginTransaction();
        try {
            $stmt = $this->pdo->prepare('SELECT * FROM security_deposits WHERE security_code = :code FOR UPDATE');
            $stmt->execute([':code' => $securityCode]);
            $dep = $stmt->fetch();
            if (!$dep) {
                throw new RuntimeException('Security deposit record not found.');
            }
            $remaining = (float) $dep['refundable_balance_pkr'];
            if ($amount > $remaining) {
                throw new RuntimeException('Deduction exceeds remaining refundable balance.');
            }

            $liabAccId = (int) $dep['received_account_id'];
            $liabAcc = $this->lockActiveAccount($liabAccId);
            if ((float) $liabAcc['current_balance_pkr'] < $amount) {
                throw new RuntimeException('Security liability balance is insufficient; verify deposit payment first.');
            }

            $targetAccId = !empty($payload['targetAccountId']) ? (int) $payload['targetAccountId'] : 0;
            if ($targetAccId <= 0) {
                $targetAccId = (int) $this->pdo->query(
                    "SELECT id FROM financial_accounts WHERE is_liability_account = 0 AND is_active = 1 ORDER BY id ASC LIMIT 1"
                )->fetchColumn();
            }
            if ($targetAccId <= 0) {
                throw new RuntimeException('No active operating account found to recognize deducted revenue.');
            }
            $opAcc = $this->lockActiveAccount($targetAccId);
            if ((int) $opAcc['is_liability_account'] === 1) {
                throw new RuntimeException('Target revenue account cannot be a liability account.');
            }

            $newDeducted = (float) $dep['deduction_amount_pkr'] + $amount;
            $newRemaining = max(0.0, $remaining - $amount);
            $newStatus = $newRemaining <= 0.009
                ? ((float) $dep['refunded_amount_pkr'] > 0 ? 'partially_refunded' : 'forfeited_to_revenue')
                : 'partially_refunded';

            $this->pdo->prepare(
                "UPDATE security_deposits
                 SET deduction_amount_pkr = :ded,
                     refundable_balance_pkr = :rem,
                     deduction_reason = :reason,
                     status = :st,
                     refund_approval_state = 'approved',
                     approved_by_user_id = :uid
                 WHERE id = :id"
            )->execute([
                ':ded' => $newDeducted,
                ':rem' => $newRemaining,
                ':reason' => $reason,
                ':st' => $newStatus,
                ':uid' => $actorUserId,
                ':id' => $dep['id'],
            ]);

            $this->pdo->prepare('UPDATE financial_accounts SET current_balance_pkr = current_balance_pkr - :amt WHERE id = :id')
                ->execute([':amt' => $amount, ':id' => $liabAccId]);

            $debitRef = $this->sequences->nextCode('PER-TXN');
            $this->insertLedgerEntry([
                'transaction_ref' => $debitRef,
                'idempotency_key' => 'SEC-DED-D-' . $debitRef,
                'entry_type' => 'security_deduction',
                'account_id' => $liabAccId,
                'counter_account_id' => $targetAccId,
                'amount_pkr' => $amount,
                'direction' => 'debit',
                'is_liability_movement' => 1,
                'customer_id' => (int) $dep['customer_id'],
                'booking_id' => (int) $dep['booking_id'],
                'security_deposit_id' => (int) $dep['id'],
                'vendor_id' => null,
                'description' => substr("Security deduction from {$securityCode}: {$reason}", 0, 255),
                'approval_state' => 'approved',
                'approved_by_user_id' => $actorUserId,
                'created_by_user_id' => $actorUserId,
            ]);

            $creditRef = null;
            if ($transferToRevenue) {
                $this->pdo->prepare('UPDATE financial_accounts SET current_balance_pkr = current_balance_pkr + :amt WHERE id = :id')
                    ->execute([':amt' => $amount, ':id' => $targetAccId]);
                $creditRef = $this->sequences->nextCode('PER-TXN');
                $this->insertLedgerEntry([
                    'transaction_ref' => $creditRef,
                    'idempotency_key' => 'SEC-DED-C-' . $creditRef,
                    'entry_type' => 'security_deduction',
                    'account_id' => $targetAccId,
                    'counter_account_id' => $liabAccId,
                    'amount_pkr' => $amount,
                    'direction' => 'credit',
                    'is_liability_movement' => 0,
                    'customer_id' => (int) $dep['customer_id'],
                    'booking_id' => (int) $dep['booking_id'],
                    'security_deposit_id' => (int) $dep['id'],
                    'vendor_id' => null,
                    'description' => substr("Revenue recognized from {$securityCode}: {$reason}", 0, 255),
                    'approval_state' => 'approved',
                    'approved_by_user_id' => $actorUserId,
                    'created_by_user_id' => $actorUserId,
                ]);
            }

            $this->pdo->commit();
            return [
                'securityCode' => $securityCode,
                'status' => $newStatus,
                'refundableBalancePkr' => $newRemaining,
                'transactionRef' => $creditRef ?? $debitRef,
            ];
        } catch (\Throwable $e) {
            if ($this->pdo->inTransaction()) {
                $this->pdo->rollBack();
            }
            throw $e;
        }
    }

    /**
     * Called inside an active BookingService transaction when verifying a customer payment.
     * Splits verified payment into Operating Cash/Bank (rent portion) + Security Liability Account (deposit portion).
     */
    public function postVerifiedBookingPayment(
        int $bookingId,
        int $customerId,
        string $bookingCode,
        int $operatingAccountId,
        float $rentAmountPkr,
        float $depositAmountPkr,
        int $actorUserId,
        ?int $securityDepositId = null
    ): array {
        $opAcc = $this->lockActiveAccount($operatingAccountId);
        if ((int) $opAcc['is_liability_account'] === 1) {
            throw new RuntimeException('Rent payments must be deposited to an operating Cash or Bank account.');
        }

        $refs = [];
        if ($rentAmountPkr > 0) {
            $rentRef = $this->sequences->nextCode('PER-TXN');
            $this->pdo->prepare('UPDATE financial_accounts SET current_balance_pkr = current_balance_pkr + :amt WHERE id = :id')
                ->execute([':amt' => $rentAmountPkr, ':id' => $operatingAccountId]);

            $this->insertLedgerEntry([
                'transaction_ref' => $rentRef,
                'idempotency_key' => 'BKG-RENT-' . $rentRef,
                'entry_type' => 'rent_receipt',
                'account_id' => $operatingAccountId,
                'counter_account_id' => null,
                'amount_pkr' => $rentAmountPkr,
                'direction' => 'credit',
                'is_liability_movement' => 0,
                'customer_id' => $customerId,
                'booking_id' => $bookingId,
                'security_deposit_id' => null,
                'vendor_id' => null,
                'description' => "Verified rent receipt for {$bookingCode}",
                'approval_state' => 'approved',
                'approved_by_user_id' => $actorUserId,
                'created_by_user_id' => $actorUserId,
            ]);
            $refs['rentTransactionRef'] = $rentRef;
        }

        if ($depositAmountPkr > 0) {
            $liabAccId = (int) $this->pdo->query(
                "SELECT id FROM financial_accounts WHERE account_type = 'security_deposit_liability' AND is_active = 1 ORDER BY id ASC LIMIT 1"
            )->fetchColumn();
            if ($liabAccId <= 0) {
                throw new RuntimeException('Security deposit liability account is not configured.');
            }
            $this->lockActiveAccount($liabAccId);
            $secRef = $this->sequences->nextCode('PER-TXN');

            $this->pdo->prepare('UPDATE financial_accounts SET current_balance_pkr = current_balance_pkr + :amt WHERE id = :id')
                ->execute([':amt' => $depositAmountPkr, ':id' => $liabAccId]);

            $this->insertLedgerEntry([
                'transaction_ref' => $secRef,
                'idempotency_key' => 'BKG-SEC-' . $secRef,
                'entry_type' => 'security_deposit_receipt',
                'account_id' => $liabAccId,
                'counter_account_id' => null,
                'amount_pkr' => $depositAmountPkr,
                'direction' => 'credit',
                'is_liability_movement' => 1,
                'customer_id' => $customerId,
                'booking_id' => $bookingId,
                'security_deposit_id' => $securityDepositId,
                'vendor_id' => null,
                'description' => "Security deposit liability held for {$bookingCode}",
                'approval_state' => 'approved',
                'approved_by_user_id' => $actorUserId,
                'created_by_user_id' => $actorUserId,
            ]);
            $refs['securityTransactionRef'] = $secRef;
        }

        return $refs;
    }

    private function lockActiveAccount(int $accountId): array
    {
        $stmt = $this->pdo->prepare('SELECT * FROM financial_accounts WHERE id = :id AND is_active = 1 FOR UPDATE');
        $stmt->execute([':id' => $accountId]);
        $acc = $stmt->fetch();
        if (!$acc) {
            throw new RuntimeException("Financial account #{$accountId} not found or inactive.");
        }
        return $acc;
    }

    private function insertLedgerEntry(array $row): void
    {
        $stmt = $this->pdo->prepare(
            'INSERT INTO ledger_transactions (
                transaction_ref, idempotency_key, entry_type, account_id, counter_account_id,
                amount_pkr, direction, is_liability_movement, customer_id, booking_id,
                security_deposit_id, vendor_id, description, approval_state, approved_by_user_id, created_by_user_id
             ) VALUES (
                :tref, :ikey, :etype, :acc, :cacc,
                :amt, :dir, :liab, :cid, :bid,
                :sdid, :vid, :descr, :appstate, :appuid, :cuid
             )'
        );
        $stmt->execute([
            ':tref' => $row['transaction_ref'],
            ':ikey' => $row['idempotency_key'],
            ':etype' => $row['entry_type'],
            ':acc' => $row['account_id'],
            ':cacc' => $row['counter_account_id'],
            ':amt' => $row['amount_pkr'],
            ':dir' => $row['direction'],
            ':liab' => $row['is_liability_movement'],
            ':cid' => $row['customer_id'],
            ':bid' => $row['booking_id'],
            ':sdid' => $row['security_deposit_id'],
            ':vid' => $row['vendor_id'],
            ':descr' => $row['description'],
            ':appstate' => $row['approval_state'],
            ':appuid' => $row['approved_by_user_id'],
            ':cuid' => $row['created_by_user_id'],
        ]);
    }
}
