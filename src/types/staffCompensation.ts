export type EmploymentType = 'permanent' | 'contract';
export type PayBasis = 'salary' | 'per_procedure' | 'salary_plus_per_procedure';
export type CompensationModule = 'lab' | 'radiology';
export type AssignmentStatus = 'assigned' | 'in_progress' | 'completed' | 'cancelled';
export type EarningStatus = 'accrued' | 'earned' | 'paid' | 'void';

export interface StaffCompensationProfile {
  id: string;
  tenantId: string;
  userId: string;
  employmentType: EmploymentType;
  payBasis: PayBasis;
  baseSalary: number;
  salaryFrequency: 'monthly' | 'biweekly';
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
  reversalOf?: string | null;
  notes?: string | null;
  createdAt: string;
}

export interface StaffCompensationOverview {
  profiles: StaffCompensationProfile[];
  rates: StaffProcedureRate[];
  assignments: ProcedureAssignment[];
  earnings: StaffEarning[];
}
