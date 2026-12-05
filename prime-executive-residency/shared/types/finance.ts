export type AccountType =
  | 'cash_in_hand'
  | 'bank_account'
  | 'security_deposit_liability'
  | 'other_account';

export type LedgerEntryType =
  | 'rent_receipt'
  | 'security_deposit_receipt'
  | 'security_refund'
  | 'security_deduction'
  | 'operating_expense'
  | 'account_transfer'
  | 'other_income';

export type ApprovalState = 'not_required' | 'pending_approval' | 'approved' | 'rejected';

export interface FinancialAccount {
  id: number;
  code: string;
  name: string;
  accountType: AccountType;
  isLiabilityAccount: boolean;
  bankName: string | null;
  accountNumberMasked: string | null;
  currentBalancePkr: number;
  isActive: boolean;
}

export interface LedgerTransaction {
  id: number;
  transactionRef: string;
  idempotencyKey: string;
  entryType: LedgerEntryType;
  accountId: number;
  accountName: string;
  counterAccountId: number | null;
  amountPkr: number;
  direction: 'credit' | 'debit';
  isLiabilityMovement: boolean;
  customerCode: string | null;
  bookingCode: string | null;
  securityCode: string | null;
  description: string;
  approvalState: ApprovalState;
  approvedByEmail: string | null;
  createdByEmail: string;
  occurredAt: string;
}

export type SecurityDepositStatus =
  | 'held_liability'
  | 'refund_pending_approval'
  | 'partially_refunded'
  | 'fully_refunded'
  | 'forfeited_to_revenue';

export interface SecurityDepositRecord {
  id: number;
  securityCode: string; // e.g., PER-SEC-2026-00001
  bookingCode: string;
  customerCode: string;
  customerName: string;
  propertyName: string;
  receivedAmountPkr: number;
  deductionAmountPkr: number;
  refundedAmountPkr: number;
  refundableBalancePkr: number;
  status: SecurityDepositStatus;
  deductionReason: string | null;
  refundApprovalState: ApprovalState;
  receivedAccountId: number;
  createdAt: string;
}

export interface VendorRecord {
  id: number;
  name: string;
  category: string;
  phone: string;
  bankDetails: string | null;
  isActive: boolean;
  createdAt: string;
}

export interface FinanceReportsSummary {
  rentIncomePkr: number;
  otherIncomePkr: number;
  totalOperatingRevenuePkr: number;
  operatingExpensesPkr: number;
  netOperatingProfitPkr: number;
  operationalCashBankPkr: number;
  securityLiabilityBalancePkr: number;
  heldRefundableDepositsPkr: number;
  outstandingReceivablesPkr: number;
}
