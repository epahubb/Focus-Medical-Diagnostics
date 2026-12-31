import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useApp } from './AppContext';
import { getAuthToken } from '../utils/authTokenStore';
import type {
  ProcedureAssignment,
  StaffCompensationOverview,
  StaffCompensationProfile,
  StaffEarning,
  StaffPaymentApproval,
  StaffProcedureRate,
  StaffSalaryPayment
} from '../types/staffCompensation';
import type { User } from '../types';

interface ApiResult<T> {
  ok: boolean;
  data?: T;
  error?: string;
  code?: string;
  message?: string;
  awaitingApproval?: boolean;
  pending?: boolean;
}

interface StaffCompensationContextType {
  profiles: StaffCompensationProfile[];
  rates: StaffProcedureRate[];
  assignments: ProcedureAssignment[];
  earnings: StaffEarning[];
  salaryPayments: StaffSalaryPayment[];
  paymentApprovals: StaffPaymentApproval[];
  staffDirectory: User[];
  loading: boolean;
  error: string;
  refresh: () => Promise<void>;
  saveProfile: (
    userId: string,
    payload: Partial<StaffCompensationProfile>
  ) => Promise<ApiResult<StaffCompensationProfile>>;
  saveRate: (payload: Partial<StaffProcedureRate>) => Promise<ApiResult<StaffProcedureRate>>;
  saveRates: (
    payloads: Partial<StaffProcedureRate>[]
  ) => Promise<ApiResult<StaffProcedureRate[]>>;
  deleteRate: (id: string) => Promise<ApiResult<null>>;
  createAssignment: (
    payload: Partial<ProcedureAssignment>
  ) => Promise<ApiResult<ProcedureAssignment>>;
  updateAssignmentStatus: (
    id: string,
    status: ProcedureAssignment['status']
  ) => Promise<ApiResult<null>>;
  payoutEarning: (
    id: string,
    payload?: {
      reference?: string;
      provider?: 'manual' | 'paystack' | 'hubtel';
      payoutNetwork?: string;
      payoutAccount?: string;
    }
  ) => Promise<ApiResult<StaffEarning>>;
  bulkPayoutEarnings: (
    earningIds: string[],
    payload?: {
      reference?: string;
      provider?: 'manual' | 'paystack' | 'hubtel';
      payoutNetwork?: string;
      payoutAccount?: string;
    }
  ) => Promise<
    ApiResult<{
      requestedCount: number;
      existingCount: number;
      failedCount: number;
      requestedEarnings: number;
      existingEarnings: number;
      message?: string;
      results: Array<{
        earningId: string;
        userId?: string;
        ok: boolean;
        code?: string;
        message?: string;
        earning?: StaffEarning;
        approval?: StaffPaymentApproval;
        existing?: boolean;
      }>;
    }>
  >;
  confirmPayout: (
    id: string,
    outcome: 'paid' | 'failed'
  ) => Promise<ApiResult<StaffEarning>>;
  runDuePayouts: () => Promise<
    ApiResult<{
      profilesDue: number;
      procedurePayments: number;
      salaryPayments: number;
      paidAmount: number;
      pendingAmount: number;
      manualDueAmount: number;
      skipped: number;
      approvalRequests?: number;
      requestedAmount?: number;
    }>
  >;
  approvePaymentApproval: (
    id: string,
    note?: string
  ) => Promise<
    ApiResult<{
      approval: StaffPaymentApproval;
      message: string;
      payoutStatus: 'paid' | 'pending';
    }>
  >;
  rejectPaymentApproval: (
    id: string,
    note?: string
  ) => Promise<ApiResult<StaffPaymentApproval>>;
  bulkApprovePaymentApprovals: (
    ids: string[],
    note?: string
  ) => Promise<
    ApiResult<{
      approved: number;
      failed: number;
      results: Array<{
        id: string;
        ok: boolean;
        code?: string;
        message?: string;
        approval?: StaffPaymentApproval;
        payoutStatus?: 'paid' | 'pending';
      }>;
    }>
  >;
  reconcilePayouts: () => Promise<
    ApiResult<{
      configured: boolean;
      checked: number;
      paid: number;
      failed: number;
      pending: number;
      notFound: number;
      errors: string[];
    }>
  >;
  runSalaryPayroll: () => Promise<ApiResult<{ created: StaffSalaryPayment[]; skipped: number }>>;
  createSalaryAdjustment: (payload: {
    userId: string;
    kind: 'bonus' | 'deduction';
    amount: number;
    notes?: string;
  }) => Promise<ApiResult<StaffSalaryPayment>>;
  payoutSalaryPayment: (
    id: string,
    payload?: {
      reference?: string;
      provider?: 'manual' | 'paystack' | 'hubtel';
      payoutNetwork?: string;
      payoutAccount?: string;
    }
  ) => Promise<ApiResult<StaffSalaryPayment>>;
  requestSalaryPayout: (
    userId: string,
    payload?: {
      reference?: string;
      provider?: 'manual' | 'paystack' | 'hubtel';
      payoutNetwork?: string;
      payoutAccount?: string;
    }
  ) => Promise<ApiResult<StaffSalaryPayment>>;
  bulkRequestSalaryPayout: (
    userIds: string[],
    payload?: {
      reference?: string;
      provider?: 'manual' | 'paystack' | 'hubtel';
      payoutNetwork?: string;
      payoutAccount?: string;
    }
  ) => Promise<
    ApiResult<{
      requestedCount: number;
      existingCount: number;
      failedCount: number;
      message?: string;
      results: Array<{
        userId: string;
        ok: boolean;
        code?: string;
        message?: string;
        salaryPayment?: StaffSalaryPayment;
        approval?: StaffPaymentApproval;
        existing?: boolean;
      }>;
    }>
  >;
  confirmSalaryPayout: (
    id: string,
    outcome: 'paid' | 'failed'
  ) => Promise<ApiResult<StaffSalaryPayment>>;
  voidSalaryPayment: (id: string) => Promise<ApiResult<StaffSalaryPayment>>;
}

const StaffCompensationContext = createContext<StaffCompensationContextType | undefined>(undefined);

async function request<T>(
  path: string,
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  body?: unknown
): Promise<ApiResult<T>> {
  try {
    const token = getAuthToken();
    const headers: Record<string, string> = {
      'X-Requested-With': 'TeapCare-SPA'
    };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (token) headers.Authorization = `Bearer ${token}`;
    const response = await fetch(path, {
      method,
      credentials: 'include',
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined
    });
    const json = await response.json().catch(() => ({}));
    if (!response.ok) {
      return {
        ok: false,
        error: (json as { error?: string }).error || `Request failed (${response.status})`,
        code: (json as { code?: string }).code
      };
    }
    return { ok: true, data: json as T };
  } catch {
    return { ok: false, error: 'Unable to reach the staff compensation service.' };
  }
}

export const StaffCompensationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { currentTenant, authenticatedUser } = useApp();
  const [profiles, setProfiles] = useState<StaffCompensationProfile[]>([]);
  const [rates, setRates] = useState<StaffProcedureRate[]>([]);
  const [assignments, setAssignments] = useState<ProcedureAssignment[]>([]);
  const [earnings, setEarnings] = useState<StaffEarning[]>([]);
  const [salaryPayments, setSalaryPayments] = useState<StaffSalaryPayment[]>([]);
  const [paymentApprovals, setPaymentApprovals] = useState<StaffPaymentApproval[]>([]);
  const [staffDirectory, setStaffDirectory] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const apply = useCallback((data: StaffCompensationOverview | undefined) => {
    setProfiles(data?.profiles || []);
    setRates(data?.rates || []);
    setAssignments(data?.assignments || []);
    setEarnings(data?.earnings || []);
    setSalaryPayments(data?.salaryPayments || []);
    setPaymentApprovals(data?.paymentApprovals || []);
  }, []);

  const refresh = useCallback(async () => {
    if (!authenticatedUser) {
      apply(undefined);
      setStaffDirectory([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    const [result, directory] = await Promise.all([
      request<StaffCompensationOverview>('/api/staff-compensation', 'GET'),
      request<{ users: User[] }>('/api/users', 'GET')
    ]);
    if (directory.ok && directory.data?.users) {
      setStaffDirectory(directory.data.users);
    }
    if (!result.ok || !result.data) {
      setError(result.error || 'Could not load staff compensation.');
      setLoading(false);
      return;
    }
    apply(result.data);
    setLoading(false);
  }, [apply, authenticatedUser]);

  useEffect(() => {
    void refresh();
  }, [refresh, currentTenant.id]);

  const saveProfile: StaffCompensationContextType['saveProfile'] = async (userId, payload) => {
    const result = await request<{ ok: boolean; profile: StaffCompensationProfile }>(
      `/api/staff-compensation/profiles/${encodeURIComponent(userId)}`,
      'PUT',
      payload
    );
    if (!result.ok || !result.data?.profile) {
      return { ok: false, error: result.error || 'Compensation profile could not be saved.' };
    }
    const profile = result.data.profile;
    setProfiles((prev) => {
      const exists = prev.some((item) => item.id === profile.id);
      return exists ? prev.map((item) => (item.id === profile.id ? profile : item)) : [profile, ...prev];
    });
    return { ok: true, data: profile };
  };

  const saveRate: StaffCompensationContextType['saveRate'] = async (payload) => {
    const result = await request<{ ok: boolean; rate: StaffProcedureRate }>(
      '/api/staff-compensation/rates',
      'POST',
      payload
    );
    if (!result.ok || !result.data?.rate) {
      return { ok: false, error: result.error || 'Procedure rate could not be saved.' };
    }
    const rate = result.data.rate;
    setRates((prev) => {
      const exists = prev.some((item) => item.id === rate.id);
      return exists ? prev.map((item) => (item.id === rate.id ? rate : item)) : [rate, ...prev];
    });
    return { ok: true, data: rate };
  };

  const saveRates: StaffCompensationContextType['saveRates'] = async (payloads) => {
    const result = await request<{ ok: boolean; rates: StaffProcedureRate[] }>(
      '/api/staff-compensation/rates/bulk',
      'POST',
      { rates: payloads }
    );
    if (!result.ok || !Array.isArray(result.data?.rates)) {
      return { ok: false, error: result.error || 'Procedure rates could not be saved.' };
    }
    const saved = result.data.rates;
    setRates((prev) => {
      const byId = new Map(prev.map((rate) => [rate.id, rate]));
      saved.forEach((rate) => byId.set(rate.id, rate));
      return Array.from(byId.values());
    });
    return { ok: true, data: saved };
  };

  const deleteRate: StaffCompensationContextType['deleteRate'] = async (id) => {
    const result = await request<null>(`/api/staff-compensation/rates/${encodeURIComponent(id)}`, 'DELETE');
    if (!result.ok) return { ok: false, error: result.error || 'Procedure rate could not be deleted.' };
    setRates((prev) => prev.filter((item) => item.id !== id));
    return { ok: true };
  };

  const createAssignment: StaffCompensationContextType['createAssignment'] = async (payload) => {
    const result = await request<{ ok: boolean; assignment: ProcedureAssignment }>(
      '/api/staff-compensation/assignments',
      'POST',
      payload
    );
    if (!result.ok || !result.data?.assignment) {
      return { ok: false, error: result.error || 'Procedure could not be assigned.', code: result.code };
    }
    const assignment = result.data.assignment;
    setAssignments((prev) => [assignment, ...prev]);
    await refresh();
    return { ok: true, data: assignment };
  };

  const updateAssignmentStatus: StaffCompensationContextType['updateAssignmentStatus'] = async (
    id,
    status
  ) => {
    const result = await request<null>(
      `/api/staff-compensation/assignments/${encodeURIComponent(id)}/status`,
      'PATCH',
      { status }
    );
    if (!result.ok) return { ok: false, error: result.error || 'Assignment status could not be updated.' };
    setAssignments((prev) =>
      prev.map((item) => (item.id === id ? { ...item, status } : item))
    );
    await refresh();
    return { ok: true };
  };

  const payoutEarning: StaffCompensationContextType['payoutEarning'] = async (id, payload) => {
    const result = await request<{
      ok: boolean;
      earning: StaffEarning;
      pending?: boolean;
      awaitingApproval?: boolean;
      message?: string;
    }>(
      `/api/staff-compensation/earnings/${encodeURIComponent(id)}/payout`,
      'POST',
      payload || {}
    );
    if (!result.ok || !result.data?.earning) {
      return { ok: false, error: result.error || 'Earning could not be paid out.' };
    }
    const earning = result.data.earning;
    setEarnings((prev) => prev.map((item) => (item.id === earning.id ? earning : item)));
    if (result.data.awaitingApproval) {
      await refresh();
    }
    return {
      ok: true,
      data: earning,
      message: result.data.message,
      awaitingApproval: Boolean(result.data.awaitingApproval)
    };
  };

  const bulkPayoutEarnings: StaffCompensationContextType['bulkPayoutEarnings'] = async (
    earningIds,
    payload
  ) => {
    const result = await request<{
      requestedCount: number;
      existingCount: number;
      failedCount: number;
      requestedEarnings: number;
      existingEarnings: number;
      message?: string;
      results: Array<{
        earningId: string;
        userId?: string;
        ok: boolean;
        code?: string;
        message?: string;
        earning?: StaffEarning;
        approval?: StaffPaymentApproval;
        existing?: boolean;
      }>;
    }>('/api/staff-compensation/earnings/bulk-payout', 'POST', {
      earningIds,
      ...(payload || {})
    });
    if (!result.ok || !result.data) {
      return { ok: false, error: result.error || 'Bulk procedure payouts could not be requested.' };
    }
    await refresh();
    return { ok: true, data: result.data, message: result.data.message };
  };

  const confirmPayout: StaffCompensationContextType['confirmPayout'] = async (id, outcome) => {
    const result = await request<{ ok: boolean; earning: StaffEarning }>(
      `/api/staff-compensation/earnings/${encodeURIComponent(id)}/confirm-payout`,
      'POST',
      { outcome }
    );
    if (!result.ok || !result.data?.earning) {
      await refresh();
      return { ok: false, error: result.error || 'Payout could not be confirmed.' };
    }
    const earning = result.data.earning;
    setEarnings((prev) => prev.map((item) => (item.id === earning.id ? earning : item)));
    return { ok: true, data: earning };
  };

  const runDuePayouts: StaffCompensationContextType['runDuePayouts'] = async () => {
    const result = await request<{
      ok: boolean;
      profilesDue: number;
      procedurePayments: number;
      salaryPayments: number;
      paidAmount: number;
      pendingAmount: number;
      manualDueAmount: number;
      skipped: number;
      approvalRequests?: number;
      requestedAmount?: number;
    }>('/api/staff-compensation/payouts/run-due', 'POST', {});
    if (!result.ok || !result.data) {
      return { ok: false, error: result.error || 'Due payouts could not be processed.' };
    }
    await refresh();
    return { ok: true, data: result.data };
  };

  const approvePaymentApproval: StaffCompensationContextType['approvePaymentApproval'] = async (
    id,
    note
  ) => {
    const result = await request<{
      ok: boolean;
      approval: StaffPaymentApproval;
      message?: string;
      payoutStatus?: 'paid' | 'pending';
    }>(
      `/api/staff-compensation/payment-approvals/${encodeURIComponent(id)}/approve`,
      'POST',
      note ? { note } : {}
    );
    if (!result.ok || !result.data?.approval) {
      await refresh();
      return { ok: false, error: result.error || 'Staff payment approval could not be processed.' };
    }
    await refresh();
    return {
      ok: true,
      data: {
        approval: result.data.approval,
        message: result.data.message || 'Payment approved and processed.',
        payoutStatus: result.data.payoutStatus === 'pending' ? 'pending' : 'paid'
      }
    };
  };

  const rejectPaymentApproval: StaffCompensationContextType['rejectPaymentApproval'] = async (
    id,
    note
  ) => {
    const result = await request<{ ok: boolean; approval: StaffPaymentApproval }>(
      `/api/staff-compensation/payment-approvals/${encodeURIComponent(id)}/reject`,
      'POST',
      note ? { note } : {}
    );
    if (!result.ok || !result.data?.approval) {
      await refresh();
      return { ok: false, error: result.error || 'Staff payment request could not be rejected.' };
    }
    await refresh();
    return { ok: true, data: result.data.approval };
  };

  const reconcilePayouts: StaffCompensationContextType['reconcilePayouts'] = async () => {
    const result = await request<{
      ok: boolean;
      configured: boolean;
      checked: number;
      paid: number;
      failed: number;
      pending: number;
      notFound: number;
      errors: string[];
    }>('/api/staff-compensation/payouts/reconcile', 'POST', {});
    if (!result.ok || !result.data) {
      return { ok: false, error: result.error || 'Pending payout statuses could not be checked.' };
    }
    await refresh();
    return { ok: true, data: result.data };
  };

  const runSalaryPayroll: StaffCompensationContextType['runSalaryPayroll'] = async () => {
    const result = await request<{ ok: boolean; created: StaffSalaryPayment[]; skipped: number }>(
      '/api/staff-compensation/salary/run',
      'POST',
      {}
    );
    if (!result.ok || !result.data) {
      return { ok: false, error: result.error || 'Salary payroll could not be run.' };
    }
    await refresh();
    return { ok: true, data: result.data };
  };

  const createSalaryAdjustment: StaffCompensationContextType['createSalaryAdjustment'] = async (payload) => {
    const result = await request<{ ok: boolean; salaryPayment: StaffSalaryPayment }>(
      '/api/staff-compensation/salary/adjustments',
      'POST',
      payload
    );
    if (!result.ok || !result.data?.salaryPayment) {
      return { ok: false, error: result.error || 'Salary adjustment could not be saved.' };
    }
    const payment = result.data.salaryPayment;
    setSalaryPayments((prev) => [payment, ...prev]);
    return { ok: true, data: payment };
  };

  const payoutSalaryPayment: StaffCompensationContextType['payoutSalaryPayment'] = async (id, payload) => {
    const result = await request<{
      ok: boolean;
      salaryPayment: StaffSalaryPayment;
      pending?: boolean;
      awaitingApproval?: boolean;
      message?: string;
    }>(`/api/staff-compensation/salary-payments/${encodeURIComponent(id)}/payout`, 'POST', payload || {});
    if (!result.ok || !result.data?.salaryPayment) {
      return { ok: false, error: result.error || 'Salary payment could not be paid.' };
    }
    const payment = result.data.salaryPayment;
    setSalaryPayments((prev) => prev.map((item) => (item.id === payment.id ? payment : item)));
    if (result.data.awaitingApproval) {
      await refresh();
    }
    return {
      ok: true,
      data: payment,
      message: result.data.message,
      awaitingApproval: Boolean(result.data.awaitingApproval)
    };
  };

  const requestSalaryPayout: StaffCompensationContextType['requestSalaryPayout'] = async (userId, payload) => {
    const result = await request<{
      ok: boolean;
      salaryPayment: StaffSalaryPayment;
      pending?: boolean;
      awaitingApproval?: boolean;
      message?: string;
    }>(`/api/staff-compensation/profiles/${encodeURIComponent(userId)}/salary-payout`, 'POST', payload || {});
    if (!result.ok || !result.data?.salaryPayment) {
      return { ok: false, error: result.error || 'Salary payout could not be requested.' };
    }
    const payment = result.data.salaryPayment;
    setSalaryPayments((prev) =>
      prev.some((item) => item.id === payment.id)
        ? prev.map((item) => (item.id === payment.id ? payment : item))
        : [payment, ...prev]
    );
    if (result.data.awaitingApproval) {
      await refresh();
    }
    return {
      ok: true,
      data: payment,
      message: result.data.message,
      awaitingApproval: Boolean(result.data.awaitingApproval)
    };
  };

  const bulkRequestSalaryPayout: StaffCompensationContextType['bulkRequestSalaryPayout'] = async (
    userIds,
    payload
  ) => {
    const result = await request<{
      requestedCount: number;
      existingCount: number;
      failedCount: number;
      message?: string;
      results: Array<{
        userId: string;
        ok: boolean;
        code?: string;
        message?: string;
        salaryPayment?: StaffSalaryPayment;
        approval?: StaffPaymentApproval;
        existing?: boolean;
      }>;
    }>('/api/staff-compensation/salary-payouts/bulk', 'POST', { userIds, ...(payload || {}) });
    if (!result.ok || !result.data) {
      return { ok: false, error: result.error || 'Bulk salary payouts could not be requested.' };
    }
    await refresh();
    return { ok: true, data: result.data, message: result.data.message };
  };

  const bulkApprovePaymentApprovals: StaffCompensationContextType['bulkApprovePaymentApprovals'] = async (
    ids,
    note
  ) => {
    const result = await request<{
      approved: number;
      failed: number;
      results: Array<{
        id: string;
        ok: boolean;
        code?: string;
        message?: string;
        approval?: StaffPaymentApproval;
        payoutStatus?: 'paid' | 'pending';
      }>;
    }>('/api/staff-compensation/payment-approvals/bulk-approve', 'POST', { ids, note });
    if (!result.ok || !result.data) {
      return { ok: false, error: result.error || 'Selected payment requests could not be approved.' };
    }
    await refresh();
    return { ok: true, data: result.data };
  };

  const confirmSalaryPayout: StaffCompensationContextType['confirmSalaryPayout'] = async (id, outcome) => {
    const result = await request<{ ok: boolean; salaryPayment: StaffSalaryPayment }>(
      `/api/staff-compensation/salary-payments/${encodeURIComponent(id)}/confirm-payout`,
      'POST',
      { outcome }
    );
    if (!result.ok || !result.data?.salaryPayment) {
      await refresh();
      return { ok: false, error: result.error || 'Salary payout could not be confirmed.' };
    }
    const payment = result.data.salaryPayment;
    setSalaryPayments((prev) => prev.map((item) => (item.id === payment.id ? payment : item)));
    return { ok: true, data: payment };
  };

  const voidSalaryPayment: StaffCompensationContextType['voidSalaryPayment'] = async (id) => {
    const result = await request<{ ok: boolean; salaryPayment: StaffSalaryPayment }>(
      `/api/staff-compensation/salary-payments/${encodeURIComponent(id)}/void`,
      'POST',
      {}
    );
    if (!result.ok || !result.data?.salaryPayment) {
      return { ok: false, error: result.error || 'Salary payment could not be voided.' };
    }
    const payment = result.data.salaryPayment;
    setSalaryPayments((prev) => prev.map((item) => (item.id === payment.id ? payment : item)));
    await refresh();
    return { ok: true, data: payment };
  };

  return (
    <StaffCompensationContext.Provider
      value={{
        profiles,
        rates,
        assignments,
        earnings,
        salaryPayments,
        paymentApprovals,
        staffDirectory,
        loading,
        error,
        refresh,
        saveProfile,
        saveRate,
        saveRates,
        deleteRate,
        createAssignment,
        updateAssignmentStatus,
        payoutEarning,
        bulkPayoutEarnings,
        confirmPayout,
        runDuePayouts,
        approvePaymentApproval,
        rejectPaymentApproval,
        bulkApprovePaymentApprovals,
        reconcilePayouts,
        runSalaryPayroll,
        createSalaryAdjustment,
        payoutSalaryPayment,
        requestSalaryPayout,
        bulkRequestSalaryPayout,
        confirmSalaryPayout,
        voidSalaryPayment
      }}
    >
      {children}
    </StaffCompensationContext.Provider>
  );
};

export const useStaffCompensation = (): StaffCompensationContextType => {
  const context = useContext(StaffCompensationContext);
  if (!context) {
    throw new Error('useStaffCompensation must be used inside StaffCompensationProvider');
  }
  return context;
};
