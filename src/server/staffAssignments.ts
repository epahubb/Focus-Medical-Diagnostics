import crypto from 'node:crypto';
import { and, eq, inArray, ne } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  auditLogs,
  procedureAssignments,
  staffCompensationProfiles,
  staffEarnings,
  staffProcedureRates,
  users
} from '../db/schema.ts';
import { checkContractWindow, resolveProcedureFee } from './staffCompensation.ts';
import { postStaffEarningReversed } from './accounting.ts';

export type ProcedureAssignmentRow = typeof procedureAssignments.$inferSelect;

export interface CreateProcedureAssignmentInput {
  tenantId: string;
  branchId: string;
  module: 'lab' | 'radiology';
  orderId: string;
  serviceCode: string;
  serviceName: string;
  patientId?: string | null;
  assignedUserId: string;
  assignmentRole: string;
  assignedByUserId: string;
  assignedByName: string;
  assignedByRole?: string;
  invoiceId?: string | null;
  notes?: string | null;
}

export type CreateProcedureAssignmentResult =
  | { ok: true; assignment: ProcedureAssignmentRow }
  | { ok: false; status: number; code: string; message: string };

function isUniqueViolation(err: unknown): boolean {
  return Boolean(
    err && typeof err === 'object' && 'code' in err && (err as { code?: string }).code === '23505'
  );
}

/**
 * Single source of truth for creating a procedure assignment and its accrued
 * earning. Used by the manual assignment endpoint and by automatic assignment
 * when a radiologist is attached to a study.
 */
export async function createProcedureAssignment(
  input: CreateProcedureAssignmentInput
): Promise<CreateProcedureAssignmentResult> {
  const module = input.module === 'radiology' ? 'radiology' : 'lab';
  const orderId = input.orderId.trim();
  const serviceCode = input.serviceCode.trim().toUpperCase();
  const serviceName = input.serviceName.trim() || serviceCode;
  const assignedUserId = input.assignedUserId.trim();
  if (!orderId || !serviceCode || !assignedUserId) {
    return {
      ok: false,
      status: 400,
      code: 'invalid_request',
      message: 'Order, procedure code and assigned staff member are required.'
    };
  }

  const staffRows = await db
    .select()
    .from(users)
    .where(and(eq(users.id, assignedUserId), eq(users.tenantId, input.tenantId)))
    .limit(1);
  const staff = staffRows[0];
  if (!staff) {
    return {
      ok: false,
      status: 404,
      code: 'not_found',
      message: 'Assigned staff member not found in this facility.'
    };
  }

  const profileRows = await db
    .select()
    .from(staffCompensationProfiles)
    .where(
      and(
        eq(staffCompensationProfiles.tenantId, input.tenantId),
        eq(staffCompensationProfiles.userId, assignedUserId),
        eq(staffCompensationProfiles.active, true)
      )
    )
    .limit(1);
  const profile = profileRows[0];
  if (!profile) {
    return {
      ok: false,
      status: 400,
      code: 'profile_required',
      message: 'Configure an active compensation profile for this staff member first.'
    };
  }

  const contractCheck = checkContractWindow(profile);
  if (!contractCheck.ok) {
    return {
      ok: false,
      status: 400,
      code: contractCheck.reason === 'not_started' ? 'contract_not_started' : 'contract_ended',
      message: contractCheck.message
    };
  }
  if (profile.payBasis === 'salary') {
    return {
      ok: false,
      status: 400,
      code: 'not_eligible_for_procedure_pay',
      message:
        'This staff member is on salary only. Change their pay basis to per-procedure or salary plus procedure fees before assigning contract work.'
    };
  }

  const rateRows = await db
    .select()
    .from(staffProcedureRates)
    .where(
      and(
        eq(staffProcedureRates.tenantId, input.tenantId),
        eq(staffProcedureRates.module, module),
        eq(staffProcedureRates.serviceCode, serviceCode),
        eq(staffProcedureRates.active, true)
      )
    );
  const resolved = resolveProcedureFee({
    module,
    serviceCode,
    userId: assignedUserId,
    userRole: staff.role,
    defaultProcedureFee: profile.defaultProcedureFee,
    rates: rateRows
  });
  const feeAmount = resolved.feeAmount;
  if (!Number.isFinite(feeAmount) || feeAmount <= 0) {
    return {
      ok: false,
      status: 400,
      code: 'rate_required',
      message:
        'No procedure fee is configured for this staff member and procedure. Add a rate before assigning.'
    };
  }

  const duplicate = await db
    .select({ id: procedureAssignments.id })
    .from(procedureAssignments)
    .where(
      and(
        eq(procedureAssignments.tenantId, input.tenantId),
        eq(procedureAssignments.orderId, orderId),
        eq(procedureAssignments.module, module),
        eq(procedureAssignments.serviceCode, serviceCode),
        eq(procedureAssignments.assignedUserId, assignedUserId),
        ne(procedureAssignments.status, 'cancelled')
      )
    )
    .limit(1);
  if (duplicate[0]) {
    return {
      ok: false,
      status: 409,
      code: 'assignment_exists',
      message: 'This procedure is already assigned to that staff member.'
    };
  }

  const now = new Date().toISOString();
  const assignment: ProcedureAssignmentRow = {
    id: `asg-${crypto.randomUUID()}`,
    tenantId: input.tenantId,
    branchId: input.branchId || 'br-main',
    module,
    orderId,
    serviceCode,
    serviceName,
    patientId: input.patientId || null,
    assignedUserId,
    assignmentRole: input.assignmentRole.trim() || 'Performer',
    assignedByUserId: input.assignedByUserId,
    assignedAt: now,
    status: 'assigned',
    completedAt: null,
    feeAmount: Number(feeAmount.toFixed(2)),
    rateId: resolved.rateId,
    invoiceId: input.invoiceId || null,
    notes: input.notes || null,
    createdAt: now,
    updatedAt: now
  };

  try {
    await db.transaction(async (tx) => {
      await tx.insert(procedureAssignments).values(assignment);
      await tx.insert(staffEarnings).values({
        id: `earn-${crypto.randomUUID()}`,
        tenantId: input.tenantId,
        assignmentId: assignment.id,
        userId: assignedUserId,
        amount: assignment.feeAmount,
        earningType: 'procedure',
        status: 'accrued',
        earnedAt: null,
        paidAt: null,
        payoutReference: null,
        reversalOf: null,
        notes: null,
        createdAt: now
      });
      await tx.insert(auditLogs).values({
        id: `log-assign-${crypto.randomUUID()}`,
        tenantId: input.tenantId,
        userName: input.assignedByName,
        role: input.assignedByRole || 'Staff Compensation',
        module: 'Staff Compensation',
        action: 'Procedure Assigned',
        details: `${serviceName} (${serviceCode}) assigned to ${staff.name} as ${
          assignment.assignmentRole
        }; fee ${assignment.feeAmount} via ${
          resolved.source === 'staff'
            ? 'staff rate'
            : resolved.source === 'role'
            ? 'role rate'
            : 'profile default'
        }.`,
        timestamp: now
      });
    });
  } catch (err) {
    if (isUniqueViolation(err)) {
      return {
        ok: false,
        status: 409,
        code: 'assignment_exists',
        message: 'This procedure is already assigned to that staff member.'
      };
    }
    throw err;
  }

  return { ok: true, assignment };
}

export async function cancelOpenAssignmentsForOrder(params: {
  tenantId: string;
  module: 'lab' | 'radiology';
  orderId: string;
  assignedUserId?: string | null;
  reason: string;
  actorName: string;
  /** Void earned-but-unpaid fees as well. Paid earnings are never reversed. */
  includeEarned?: boolean;
}): Promise<number> {
  const conditions = [
    eq(procedureAssignments.tenantId, params.tenantId),
    eq(procedureAssignments.module, params.module),
    eq(procedureAssignments.orderId, params.orderId),
    ne(procedureAssignments.status, 'cancelled')
  ];
  if (params.assignedUserId) {
    conditions.push(eq(procedureAssignments.assignedUserId, params.assignedUserId));
  }
  const rows = await db
    .select()
    .from(procedureAssignments)
    .where(and(...conditions));
  if (rows.length === 0) return 0;

  const earningRows = await db
    .select()
    .from(staffEarnings)
    .where(
      and(
        eq(staffEarnings.tenantId, params.tenantId),
        inArray(
          staffEarnings.assignmentId,
          rows.map((row) => row.id)
        )
      )
    );
  const earningsByAssignment = new Map(earningRows.map((earning) => [earning.assignmentId, earning]));
  const now = new Date().toISOString();
  let cancelled = 0;

  for (const assignment of rows) {
    const earning = earningsByAssignment.get(assignment.id);
    if (earning?.status === 'paid') continue;
    if (earning?.status === 'earned' && !params.includeEarned) continue;

    await db
      .update(procedureAssignments)
      .set({ status: 'cancelled', updatedAt: now })
      .where(eq(procedureAssignments.id, assignment.id));
    cancelled += 1;

    if (earning) {
      if (earning.status === 'earned') {
        await postStaffEarningReversed({
          tenantId: params.tenantId,
          earningId: earning.id,
          staffName: assignment.assignedUserId,
          amount: Number(earning.amount || 0),
          createdBy: params.actorName,
          entryDate: now
        });
      }
      await db
        .update(staffEarnings)
        .set({ status: 'void' })
        .where(eq(staffEarnings.id, earning.id));
    }
  }

  if (cancelled > 0) {
    await db.insert(auditLogs).values({
      id: `log-asg-cancel-${crypto.randomUUID()}`,
      tenantId: params.tenantId,
      userName: params.actorName,
      role: 'System',
      module: 'Staff Compensation',
      action: 'Procedure Assignments Cancelled',
      details: `${cancelled} open ${params.module} assignment(s) for order ${params.orderId} cancelled. Reason: ${params.reason}.`,
      timestamp: now
    });
  }
  return cancelled;
}

/**
 * Keeps the radiologist's compensation assignment in step with the study's
 * clinical assignment. Creating the assignment early only accrues the fee; the
 * ledger is untouched until the report is submitted or verified.
 */
export async function syncRadiologistCompensationAssignment(params: {
  tenantId: string;
  branchId: string;
  orderId: string;
  patientId: string | null;
  examId: string;
  examName: string;
  serviceCode: string;
  serviceName: string;
  previousAssignedUserId?: string | null;
  assignedRadiologistId?: string | null;
  assignedRadiologistName?: string | null;
  actorUserId: string;
  actorName: string;
  actorRole?: string;
  previousAssignedName?: string | null;
}): Promise<void> {
  const previous = params.previousAssignedUserId?.trim() || null;
  const next = params.assignedRadiologistId?.trim() || null;

  if (previous && previous !== next) {
    await cancelOpenAssignmentsForOrder({
      tenantId: params.tenantId,
      module: 'radiology',
      orderId: params.orderId,
      assignedUserId: previous,
      reason: `Radiologist reassigned to ${
        params.assignedRadiologistName || next || 'unassigned'
      }${params.previousAssignedName ? ` from ${params.previousAssignedName}` : ''}`,
      actorName: params.actorName,
      includeEarned: false
    });
  }
  if (!next) return;

  const existing = await db
    .select({ id: procedureAssignments.id })
    .from(procedureAssignments)
    .where(
      and(
        eq(procedureAssignments.tenantId, params.tenantId),
        eq(procedureAssignments.module, 'radiology'),
        eq(procedureAssignments.orderId, params.orderId),
        eq(procedureAssignments.serviceCode, params.serviceCode),
        eq(procedureAssignments.assignedUserId, next),
        ne(procedureAssignments.status, 'cancelled')
      )
    )
    .limit(1);
  if (existing[0]) return;

  const result = await createProcedureAssignment({
    tenantId: params.tenantId,
    branchId: params.branchId,
    module: 'radiology',
    orderId: params.orderId,
    serviceCode: params.serviceCode,
    serviceName: params.serviceName,
    patientId: params.patientId,
    assignedUserId: next,
    assignmentRole: 'Radiologist',
    assignedByUserId: params.actorUserId,
    assignedByName: params.actorName,
    assignedByRole: params.actorRole,
    notes: 'Auto-created when the radiologist was assigned to this study.'
  });

  if (!result.ok) {
    if (result.code === 'not_eligible_for_procedure_pay') return;
    // Never block clinical assignment because compensation is incomplete.
    // Surface the gap in the audit trail and the Staff Compensation exception list.
    await db.insert(auditLogs).values({
      id: `log-assign-skip-${crypto.randomUUID()}`,
      tenantId: params.tenantId,
      userName: params.actorName,
      role: 'System',
      module: 'Staff Compensation',
      action: 'Compensation Assignment Skipped',
      details: `Auto-assignment for study ${params.examName} (${params.orderId}) to ${
        params.assignedRadiologistName || next
      } skipped: ${result.message}`,
      timestamp: new Date().toISOString()
    });
  }
}
