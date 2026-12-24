export type EmploymentType = 'permanent' | 'contract';
export type PayBasis = 'salary' | 'per_procedure' | 'salary_plus_per_procedure';
export type CompensationModule = 'lab' | 'radiology';
export type AssignmentStatus = 'assigned' | 'in_progress' | 'completed' | 'cancelled';
export type EarningStatus = 'accrued' | 'earned' | 'paid' | 'void';
export type PayFrequency = 'daily' | 'weekly' | 'monthly';
export type PayoutProvider = 'manual' | 'paystack' | 'hubtel';
export type PayoutStatus = 'pending' | 'paid' | 'failed';
export type SalaryPaymentKind = 'salary' | 'bonus' | 'deduction';
export type SalaryPaymentStatus = 'pending' | 'paid' | 'applied' | 'void';

export interface StaffCompensationProfile {
  id: string;
  tenantId: string;
  userId: string;
  employmentType: EmploymentType;
  payBasis: PayBasis;
  baseSalary: number;
  salaryFrequency: 'monthly' | 'biweekly';
  /** How often procedure earnings are settled: daily, weekly or monthly. */
  payoutFrequency: PayFrequency;
  /** Default gateway for this staff member's payouts. */
  payoutProvider: PayoutProvider;
  payoutNetwork?: string | null;
  payoutAccount?: string | null;
  defaultProcedureFee: number;
  currency: string;
  contractStart?: string | null;
  contractEnd?: string | null;
  active: boolean;
  notes?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface StaffProcedureRate {
  id: string;
  tenantId: string;
  userId?: string | null;
  role?: string | null;
  module: CompensationModule;
  serviceCode: string;
  serviceName: string;
  feeAmount: number;
  effectiveFrom?: string | null;
  effectiveTo?: string | null;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ProcedureAssignment {
  id: string;
  tenantId: string;
  branchId: string;
  module: CompensationModule;
  orderId: string;
  serviceCode: string;
  serviceName: string;
  patientId?: string | null;
  assignedUserId: string;
  assignmentRole: string;
  assignedByUserId: string;
  assignedAt: string;
  status: AssignmentStatus;
  completedAt?: string | null;
  feeAmount: number;
  rateId?: string | null;
  invoiceId?: string | null;
  notes?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface StaffEarning {
  id: string;
  tenantId: string;
  assignmentId: string;
  userId: string;
  amount: number;
  earningType: 'procedure' | 'salary_adjustment';
  status: EarningStatus;
  earnedAt?: string | null;
  paidAt?: string | null;
  payoutReference?: string | null;
  payoutProvider?: PayoutProvider | null;
  payoutStatus?: PayoutStatus | null;
  reversalOf?: string | null;
  notes?: string | null;
  createdAt: string;
}

export interface StaffSalaryPayment {
  id: string;
  tenantId: string;
  userId: string;
  kind: SalaryPaymentKind;
  amount: number;
  periodStart?: string | null;
  periodEnd?: string | null;
  status: SalaryPaymentStatus;
  payoutReference?: string | null;
  payoutProvider?: PayoutProvider | null;
  payoutStatus?: PayoutStatus | null;
  notes?: string | null;
  createdAt: string;
  paidAt?: string | null;
}

export interface StaffCompensationOverview {
  profiles: StaffCompensationProfile[];
  rates: StaffProcedureRate[];
  assignments: ProcedureAssignment[];
  earnings: StaffEarning[];
  salaryPayments: StaffSalaryPayment[];
  paymentApprovals: StaffPaymentApproval[];
}

export type StaffPaymentApprovalType = 'earning' | 'earning_batch' | 'salary';
export type StaffPaymentApprovalStatus =
  | 'pending'
  | 'processing'
  | 'approved'
  | 'rejected'
  | 'failed'
  | 'cancelled';

export interface StaffPaymentApproval {
  id: string;
  tenantId: string;
  paymentType: StaffPaymentApprovalType;
  targetIds: string[];
  userId: string;
  amount: number;
  currency: string;
  provider: PayoutProvider;
  payoutNetwork?: string | null;
  payoutAccount?: string | null;
  reference?: string | null;
  status: StaffPaymentApprovalStatus;
  requestedByUserId: string;
  requestedByName: string;
  requestedByRole?: string | null;
  requestedAt: string;
  reviewedByUserId?: string | null;
  reviewedByName?: string | null;
  reviewedByRole?: string | null;
  reviewedAt?: string | null;
  decisionNote?: string | null;
  resultReference?: string | null;
  resultMessage?: string | null;
  dedupeKey: string;
  createdAt: string;
  updatedAt: string;
}
