import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Edit3,
  History,
  Printer,
  Save,
  ShieldCheck,
  UserCheck
} from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { isStudyAssignedToClinician, useRadiology } from '../../../context/RadiologyContext';
import type {
  RadiologyOrder,
  RadiologyReportTemplate,
  ReportTemplateHeadings
} from '../../../types';
import { RichTextEditor } from '../../common/RichTextEditor';
import { MedicalReportPrintModal } from '../../common/MedicalReportPrintModal';
import {
  buildTemplateFieldValues,
  getActiveTemplatesForProcedure,
  getTemplateHeadings,
  hasExistingReportDraft,
  resolveDefaultReportTemplate,
  resolveReportHeadings
} from '../../../utils/radiologyReportTemplates';
import { getReportingStatus } from '../../../utils/radiologyReporting';
import {
  hasNarrativeContent,
  splitLegacyCombinedFindings
} from '../../../utils/richText';

interface ProcedureDraft {
  clinicalIndication: string;
  technique: string;
  findings: string;
  impression: string;
  recommendations: string;
  isCriticalFinding: boolean;
  templateId?: string;
  templateVersion?: number;
  sectionHeadings?: ReportTemplateHeadings;
}

interface Props {
  groupOrders: RadiologyOrder[];
  selectedOrder: RadiologyOrder;
}

const STATUS_STYLES: Record<string, string> = {
  awaiting_images: 'border-slate-200 bg-slate-100 text-slate-600',
  ready_to_report: 'border-sky-200 bg-sky-50 text-sky-700',
  draft: 'border-amber-200 bg-amber-50 text-amber-800',
  pending_verification: 'border-violet-200 bg-violet-50 text-violet-700',
  signed: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  released: 'border-teal-200 bg-teal-50 text-teal-700',
  addendum: 'border-orange-200 bg-orange-50 text-orange-800'
};

const STATUS_LABELS: Record<string, string> = {
  awaiting_images: 'Awaiting Images',
  ready_to_report: 'Ready to Report',
  draft: 'Draft',
  pending_verification: 'Pending Verification',
  signed: 'Signed',
  released: 'Released',
  addendum: 'Addendum'
};

export const CombinedRadiologyReportEditor: React.FC<Props> = ({
  groupOrders,
  selectedOrder
}) => {
  const {
    currentTenant,
    authenticatedUser,
    currentUser,
    patients,
    radiologyReportTemplates,
    updateRadiologyOrder,
    logAudit,
    refreshBootstrap
  } = useApp();
  const { pushToast, setActiveMenu } = useRadiology();
  const activeUser = authenticatedUser || currentUser;
  const patient = patients.find((item) => item.id === selectedOrder.patientId);
  const [drafts, setDrafts] = useState<Record<string, ProcedureDraft>>({});
  const [isAmending, setIsAmending] = useState(false);
  const [amendmentReason, setAmendmentReason] = useState('');
  const [printOpen, setPrintOpen] = useState(false);
  const lastSignatureRef = useRef('');

  const groupSignature = groupOrders
    .map(
      (order) =>
        `${order.id}:${order.status}:${order.reportStatus || ''}:${order.findings || ''}:${
          order.impression || ''
        }:${order.technique || ''}:${order.recommendations || ''}:${
          order.clinicalHistory || ''
        }:${order.reportVersions?.length || 0}`
    )
    .join('|');

  useEffect(() => {
    if (lastSignatureRef.current === groupSignature) return;
    lastSignatureRef.current = groupSignature;
    const nextDrafts: Record<string, ProcedureDraft> = {};
    for (const order of groupOrders) {
      const narrative = splitLegacyCombinedFindings(
        order.findings,
        order.clinicalHistory,
        order.technique
      );
      if (hasExistingReportDraft(order)) {
        const versions = order.reportVersions || [];
        const latestVersion = versions.length > 0 ? versions[versions.length - 1] : undefined;
        const snapshotTemplate = latestVersion?.reportTemplateId
          ? radiologyReportTemplates.templates.find(
              (template) => template.id === latestVersion.reportTemplateId
            ) || null
          : null;
        nextDrafts[order.id] = {
          clinicalIndication: narrative.clinicalHistory || order.clinicalHistory || '',
          technique: narrative.technique || '',
          findings: narrative.findings || '',
          impression: order.impression || '',
          recommendations: order.recommendations || '',
          isCriticalFinding: Boolean(order.isCriticalFinding),
          templateId: latestVersion?.reportTemplateId || snapshotTemplate?.id,
          templateVersion: latestVersion?.reportTemplateVersion || snapshotTemplate?.version,
          sectionHeadings: resolveReportHeadings(latestVersion?.sectionHeadings, snapshotTemplate)
        };
        continue;
      }
      const isAssigned = isStudyAssignedToClinician(order, activeUser);
      const defaultTemplate =
        isAssigned && order.status !== 'verified'
          ? resolveDefaultReportTemplate(order, radiologyReportTemplates, activeUser.id)
          : null;
      if (defaultTemplate) {
        const values = buildTemplateFieldValues(defaultTemplate, {
          existingClinicalIndication: order.clinicalHistory,
          preserveExistingClinicalIndication: true
        });
        nextDrafts[order.id] = {
          clinicalIndication: values.clinicalIndication,
          technique: values.technique,
          findings: values.findings,
          impression: values.impression,
          recommendations: values.recommendations,
          isCriticalFinding: Boolean(order.isCriticalFinding),
          templateId: defaultTemplate.id,
          templateVersion: defaultTemplate.version,
          sectionHeadings: getTemplateHeadings(defaultTemplate)
        };
      } else {
        nextDrafts[order.id] = {
          clinicalIndication: narrative.clinicalHistory || order.clinicalHistory || '',
          technique: narrative.technique || '',
          findings: narrative.findings || '',
          impression: order.impression || '',
          recommendations: order.recommendations || '',
          isCriticalFinding: Boolean(order.isCriticalFinding)
        };
      }
    }
    setDrafts(nextDrafts);
    setIsAmending(false);
    setAmendmentReason('');
  }, [
    groupSignature,
    groupOrders,
    radiologyReportTemplates,
    activeUser
  ]);

  const statuses = useMemo(() => groupOrders.map((order) => getReportingStatus(order)), [groupOrders]);
  const allVerified = groupOrders.every((order) => order.status === 'verified');
  const allReleased = statuses.every((status) => status === 'released');
  const anyPendingVerification = statuses.some((status) => status === 'pending_verification');
  const hasAddendum = statuses.some((status) => status === 'addendum');
  const assignedToGroup = groupOrders.some((order) =>
    isStudyAssignedToClinician(order, activeUser)
  );
  const canEdit = assignedToGroup && (!allVerified || isAmending);
  const canRelease =
    assignedToGroup &&
    allVerified &&
    !isAmending &&
    statuses.some((status) => status === 'signed' || status === 'addendum');
  const hasReportContent = groupOrders.some(
    (order) =>
      order.status === 'verified' ||
      order.status === 'reported' ||
      hasNarrativeContent(order.findings) ||
      hasNarrativeContent(order.impression)
  );
  const groupStatus = allReleased
    ? 'released'
    : allVerified
      ? hasAddendum
        ? 'addendum'
        : 'signed'
      : anyPendingVerification
        ? 'pending_verification'
        : statuses.some((status) => status === 'draft') ||
            groupOrders.some((order) => order.status === 'reported')
          ? 'draft'
          : statuses[0] || 'ready_to_report';

  const updateDraft = (orderId: string, patch: Partial<ProcedureDraft>) => {
    setDrafts((prev) => {
      const current = prev[orderId];
      if (!current) return prev;
      return { ...prev, [orderId]: { ...current, ...patch } };
    });
  };

  const applyTemplate = (order: RadiologyOrder, template: RadiologyReportTemplate) => {
    const current = drafts[order.id];
    if (!current) return;
    const hasContent =
      hasNarrativeContent(current.technique) ||
      hasNarrativeContent(current.findings) ||
      hasNarrativeContent(current.impression) ||
      hasNarrativeContent(current.recommendations);
    const isSame = current.templateId === template.id && current.templateVersion === template.version;
    if (hasContent && !isSame) {
      const confirmed = window.confirm(
        `Replace the ${order.examName} report content with template "${template.name}"?`
      );
      if (!confirmed) return;
    }
    const values = buildTemplateFieldValues(template, {
      existingClinicalIndication: current.clinicalIndication || order.clinicalHistory,
      preserveExistingClinicalIndication: true
    });
    updateDraft(order.id, {
      ...values,
      templateId: template.id,
      templateVersion: template.version,
      sectionHeadings: getTemplateHeadings(template)
    });
    pushToast('info', `Applied template "${template.name}" to ${order.examName}`);
  };

  const runGroupAction = (mode: 'draft' | 'submit' | 'verify' | 'release') => {
    const now = new Date().toISOString();
    if (mode === 'submit' || mode === 'verify') {
      for (const order of groupOrders) {
        const draft = drafts[order.id];
        if (
          !draft ||
          !hasNarrativeContent(draft.findings) ||
          !hasNarrativeContent(draft.impression)
        ) {
          pushToast(
            'error',
            `Enter findings and impression for ${order.examName} before ${
              mode === 'verify' ? 'signing' : 'submitting'
            } the combined report.`
          );
          return;
        }
      }
    }
    if (mode === 'verify' && isAmending && amendmentReason.trim().length < 3) {
      pushToast('error', 'Please provide an amendment reason (at least 3 characters).');
      return;
    }

    for (const order of groupOrders) {
      const draft = drafts[order.id];
      if (!draft) continue;
      const existingVersions = order.reportVersions || [];
      const template = draft.templateId
        ? radiologyReportTemplates.templates.find((item) => item.id === draft.templateId) || null
        : null;
      const sectionHeadings = resolveReportHeadings(draft.sectionHeadings, template);
      const versionMeta = {
        clinicalIndication: draft.clinicalIndication,
        technique: draft.technique,
        findings: draft.findings,
        impression: draft.impression,
        recommendations: draft.recommendations,
        author: activeUser.name,
        timestamp: now,
        reportTemplateId: draft.templateId || template?.id,
        reportTemplateVersion: draft.templateVersion || template?.version,
        sectionHeadings
      };
      let updated: RadiologyOrder;
      if (mode === 'draft') {
        updated = {
          ...order,
          status: order.status === 'verified' ? 'verified' : 'reported',
          clinicalHistory: draft.clinicalIndication,
          technique: draft.technique,
          findings: draft.findings,
          impression: draft.impression,
          recommendations: draft.recommendations,
          isCriticalFinding: draft.isCriticalFinding,
          reportedBy: activeUser.name,
          reportedAt: now,
          reportStatus: order.status === 'verified' ? order.reportStatus : 'draft',
          submittedAt: undefined,
          releasedAt: order.status === 'verified' ? order.releasedAt : undefined,
          reportVersions: [
            ...existingVersions,
            { version: existingVersions.length + 1, ...versionMeta, status: 'draft' }
          ]
        };
      } else if (mode === 'submit') {
        updated = {
          ...order,
          status: 'reported',
          clinicalHistory: draft.clinicalIndication,
          technique: draft.technique,
          findings: draft.findings,
          impression: draft.impression,
          recommendations: draft.recommendations,
          isCriticalFinding: draft.isCriticalFinding,
          reportedBy: activeUser.name,
          reportedAt: order.reportedAt || now,
          reportStatus: 'pending_verification',
          submittedAt: now,
          releasedAt: undefined,
          reportVersions: [
            ...existingVersions,
            { version: existingVersions.length + 1, ...versionMeta, status: 'pending_verification' }
          ]
        };
      } else if (mode === 'verify') {
        const amend = order.status === 'verified' && isAmending;
        updated = {
          ...order,
          status: 'verified',
          clinicalHistory: draft.clinicalIndication,
          technique: draft.technique,
          findings: draft.findings,
          impression: draft.impression,
          recommendations: draft.recommendations,
          isCriticalFinding: draft.isCriticalFinding,
          criticalNotifiedAt: draft.isCriticalFinding ? now : order.criticalNotifiedAt,
          reportedBy: activeUser.name,
          reportedAt: order.reportedAt || now,
          reportStatus: amend ? 'addendum' : 'signed',
          submittedAt: order.submittedAt,
          releasedAt: undefined,
          lastAmendedAt: amend ? now : order.lastAmendedAt,
          verifiedBy: activeUser.name,
          verifiedByLicense: activeUser.licenseNumber,
          verifiedBySignature: activeUser.signatureDataUrl,
          verifiedAt: now,
          reportVersions: [
            ...existingVersions,
            {
              version: existingVersions.length + 1,
              ...versionMeta,
              status: amend ? 'amended' : 'verified',
              amendmentReason: amend ? amendmentReason.trim() : undefined
            }
          ]
        };
      } else {
        updated = {
          ...order,
          reportStatus: 'released',
          releasedAt: now
        };
      }
      updateRadiologyOrder(updated);
    }

    const label =
      mode === 'draft'
        ? 'Combined Radiology Report Draft Saved'
        : mode === 'submit'
          ? 'Combined Radiology Report Submitted for Verification'
          : mode === 'verify'
            ? isAmending
              ? 'Combined Radiology Report Amended'
              : 'Combined Radiology Report Verified'
            : 'Combined Radiology Report Released';
    logAudit(
      label,
      'Radiology Reporting',
      `${groupOrders.map((order) => order.accessionNumber).join(', ')} (${groupOrders.length} procedures) by ${activeUser.name}.`
    );
    if (mode === 'draft') {
      pushToast('info', 'Combined report draft saved.');
    } else if (mode === 'submit') {
      pushToast('success', 'Combined report submitted for verification.');
    } else if (mode === 'verify') {
      pushToast(
        'success',
        `Combined report ${isAmending ? 'amended' : 'verified'} and signed for ${groupOrders.length} procedures.`
      );
      setIsAmending(false);
      setAmendmentReason('');
      window.setTimeout(() => {
        void refreshBootstrap();
      }, 1200);
    } else {
      pushToast('success', 'Combined report released to the clinical record.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-black tracking-tight text-slate-900">
              Combined Visit Report
            </h2>
            <span
              className={`inline-flex rounded-full border px-2.5 py-1 text-[10px] font-bold ${
                STATUS_STYLES[groupStatus] || STATUS_STYLES.ready_to_report
              }`}
            >
              {STATUS_LABELS[groupStatus] || groupStatus}
            </span>
            <span className="rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[10px] font-bold text-sky-700">
              {groupOrders.length} procedures · one report document
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {patient
              ? `${patient.firstName} ${patient.lastName} · ${patient.mrn || ''} · ${patient.gender || ''} · ${patient.age ?? ''} yrs`
              : 'Patient'}{' '}
            · Referring: {selectedOrder.referringDoctor || 'Not specified'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveMenu('rad_worklist')}
            className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50"
          >
            Back to Worklist
          </button>
          {hasReportContent && !isAmending && (
            <button
              type="button"
              onClick={() => setPrintOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#2589FF] px-4 py-2 text-xs font-bold text-white hover:bg-blue-600"
            >
              <Printer className="h-3.5 w-3.5" /> PDF / Print Combined Report
            </button>
          )}
        </div>
      </div>

      {!assignedToGroup && (
        <div className="flex items-start gap-2 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <div className="font-bold">Reporting Locked</div>
            <div>
              Only a clinician assigned to at least one procedure in this visit may edit the combined
              report. Assigned to one of: {groupOrders.map((order) => order.assignedRadiologist || 'Unassigned').join(', ')}.
            </div>
          </div>
        </div>
      )}

      {isAmending && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4">
          <label className="block text-xs font-bold text-amber-800">
            Mandatory Amendment Reason
            <input
              value={amendmentReason}
              onChange={(event) => setAmendmentReason(event.target.value)}
              placeholder="e.g. Addendum following comparison with prior CT"
              className="mt-1 w-full rounded-xl border border-amber-300 bg-white px-3.5 py-2 text-xs"
            />
          </label>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[300px_1fr]">
        <aside className="space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 text-xs">
            <div className="border-b border-slate-100 pb-2">
              <div className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
                Visit / Invoice
              </div>
              <div className="mt-0.5 font-mono text-[11px] text-slate-600">
                {selectedOrder.invoiceId || 'No invoice'}
              </div>
              <div className="mt-1 text-[11px] text-slate-500">
                {new Date(selectedOrder.createdAt).toLocaleString()}
              </div>
            </div>
            <div className="mt-3 space-y-2">
              <div className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
                Procedures in this report
              </div>
              {groupOrders.map((order, index) => {
                const draft = drafts[order.id];
                const status = getReportingStatus(order);
                const template = draft?.templateId
                  ? radiologyReportTemplates.templates.find((item) => item.id === draft.templateId)
                  : null;
                return (
                  <div
                    key={order.id}
                    className="rounded-xl border border-slate-100 bg-slate-50/60 p-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[10px] font-bold text-[#2589FF]">
                        {index + 1}. {order.accessionNumber}
                      </span>
                      <span
                        className={`rounded-full border px-1.5 py-0.5 text-[8px] font-bold ${
                          STATUS_STYLES[status] || STATUS_STYLES.ready_to_report
                        }`}
                      >
                        {STATUS_LABELS[status] || status}
                      </span>
                    </div>
                    <div className="mt-0.5 font-bold text-slate-800">{order.examName}</div>
                    <div className="text-[10px] text-slate-500">
                      {order.modality} · Assigned: {order.assignedRadiologist || 'Unassigned'}
                    </div>
                    {template && (
                      <div className="mt-1 text-[10px] font-semibold text-sky-700">
                        Template: {template.name} v{template.version}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 text-xs">
            <div className="flex items-center gap-1.5 font-bold text-slate-900">
              <History className="h-4 w-4 text-[#2589FF]" /> Report Version History
            </div>
            <div className="mt-2 space-y-2">
              {groupOrders.flatMap((order) =>
                (order.reportVersions || []).slice(-1).map((version) => (
                  <div key={`${order.id}:${version.version}`} className="rounded-xl bg-slate-50 p-2">
                    <div className="font-mono text-[10px] font-bold text-slate-700">
                      {order.examName}: v{version.version} · {version.status.toUpperCase()}
                    </div>
                    <div className="text-[10px] text-slate-500">
                      {version.author} · {new Date(version.timestamp).toLocaleString()}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </aside>

        <div className="space-y-4">
          {groupOrders.map((order) => {
            const draft = drafts[order.id];
            if (!draft) return null;
            const templatesForOrder = getActiveTemplatesForProcedure(
              radiologyReportTemplates,
              order.examId,
              activeUser.id
            );
            const headings = resolveReportHeadings(
              draft.sectionHeadings,
              draft.templateId
                ? radiologyReportTemplates.templates.find((item) => item.id === draft.templateId) || null
                : null
            );
            const orderStatus = getReportingStatus(order);
            return (
              <section
                key={order.id}
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-3">
                  <div>
                    <div className="font-mono text-[11px] font-bold text-[#2589FF]">
                      {order.accessionNumber} | {order.modality}
                    </div>
                    <h3 className="text-base font-black text-slate-900">{order.examName}</h3>
                    <div className="mt-0.5 text-[11px] text-slate-500">
                      Clinical history: {order.clinicalHistory || 'Not recorded'}
                    </div>
                  </div>
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[9px] font-bold uppercase ${
                      STATUS_STYLES[orderStatus] || STATUS_STYLES.ready_to_report
                    }`}
                  >
                    {STATUS_LABELS[orderStatus] || orderStatus}
                  </span>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-bold text-slate-700">Template:</span>
                  {templatesForOrder.length === 0 ? (
                    <span className="text-[10px] font-medium text-slate-400">
                      No active approved template is assigned to you for this procedure.
                    </span>
                  ) : (
                    templatesForOrder.map((template) => {
                      const active =
                        draft.templateId === template.id &&
                        draft.templateVersion === template.version;
                      return (
                        <button
                          key={template.id}
                          type="button"
                          disabled={!canEdit}
                          title={template.description || `Apply ${template.name}`}
                          onClick={() => applyTemplate(order, template)}
                          className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold disabled:opacity-40 ${
                            active
                              ? 'border-[#2589FF] bg-blue-50 text-[#2589FF]'
                              : 'border-slate-200 bg-[#F6F8FC] text-slate-700 hover:bg-blue-50 hover:text-[#2589FF]'
                          }`}
                        >
                          {template.name}
                          {template.isDefault ? ' ★' : ''}
                        </button>
                      );
                    })
                  )}
                </div>

                <div className="mt-4 space-y-4">
                  <div>
                    <label className="mb-1.5 block text-xs font-bold text-slate-800">
                      {headings.clinical_indications}
                    </label>
                    <RichTextEditor
                      value={draft.clinicalIndication}
                      onChange={(value) => updateDraft(order.id, { clinicalIndication: value })}
                      rows={2}
                      disabled={!canEdit}
                      ariaLabel={`${order.examName} ${headings.clinical_indications}`}
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-bold text-slate-800">
                      {headings.techniques}
                    </label>
                    <RichTextEditor
                      value={draft.technique}
                      onChange={(value) => updateDraft(order.id, { technique: value })}
                      rows={2}
                      disabled={!canEdit}
                      ariaLabel={`${order.examName} ${headings.techniques}`}
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-bold text-slate-800">
                      {headings.findings}
                    </label>
                    <RichTextEditor
                      value={draft.findings}
                      onChange={(value) => updateDraft(order.id, { findings: value })}
                      rows={7}
                      disabled={!canEdit}
                      ariaLabel={`${order.examName} ${headings.findings}`}
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-bold text-slate-800">
                      {headings.impression}
                    </label>
                    <RichTextEditor
                      value={draft.impression}
                      onChange={(value) => updateDraft(order.id, { impression: value })}
                      rows={3}
                      disabled={!canEdit}
                      ariaLabel={`${order.examName} ${headings.impression}`}
                    />
                  </div>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1.5 block text-xs font-bold text-slate-800">
                        {headings.recommendations}
                      </label>
                      <RichTextEditor
                        value={draft.recommendations}
                        onChange={(value) => updateDraft(order.id, { recommendations: value })}
                        rows={2}
                        disabled={!canEdit}
                        ariaLabel={`${order.examName} ${headings.recommendations}`}
                      />
                    </div>
                    <div className="flex items-end pb-1">
                      <label className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl border border-rose-200/80 bg-rose-50/50 p-2.5">
                        <input
                          type="checkbox"
                          disabled={!canEdit}
                          checked={draft.isCriticalFinding}
                          onChange={(event) =>
                            updateDraft(order.id, { isCriticalFinding: event.target.checked })
                          }
                          className="h-4 w-4 accent-rose-600"
                        />
                        <span className="text-xs font-bold text-rose-800">
                          Critical Finding for {order.examName}
                        </span>
                      </label>
                    </div>
                  </div>
                </div>
              </section>
            );
          })}

          <div className="sticky bottom-2 z-10 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white/95 p-4 shadow-lg backdrop-blur">
            <div className="text-xs text-slate-500">
              {allVerified ? (
                <span className="flex items-center gap-1.5 font-semibold text-emerald-700">
                  <CheckCircle2 className="h-4 w-4" />
                  Signed by {groupOrders.find((order) => order.verifiedBy)?.verifiedBy || activeUser.name}
                  {' · '}
                  {new Date(
                    groupOrders.find((order) => order.verifiedAt)?.verifiedAt || Date.now()
                  ).toLocaleString()}
                </span>
              ) : (
                <span>
                  Assigned to{' '}
                  {groupOrders
                    .map((order) => order.assignedRadiologist)
                    .filter(Boolean)
                    .filter((value, index, list) => list.indexOf(value) === index)
                    .join(', ') || activeUser.name}
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {canEdit && (
                <>
                  <button
                    type="button"
                    onClick={() => runGroupAction('draft')}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
                  >
                    <Save className="h-3.5 w-3.5" /> Save Combined Draft
                  </button>
                  <button
                    type="button"
                    onClick={() => runGroupAction('submit')}
                    className="rounded-xl border border-violet-300 bg-violet-50 px-4 py-2 text-xs font-bold text-violet-800 hover:bg-violet-100"
                  >
                    Submit for Verification
                  </button>
                  <button
                    type="button"
                    onClick={() => runGroupAction('verify')}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#2589FF] px-5 py-2 text-xs font-bold text-white hover:bg-blue-600"
                  >
                    <ShieldCheck className="h-4 w-4" />
                    {isAmending ? 'Sign Amended Combined Report' : 'Sign & Verify Combined Report'}
                  </button>
                </>
              )}
              {allVerified && assignedToGroup && !isAmending && (
                <button
                  type="button"
                  onClick={() => setIsAmending(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-bold text-amber-800 hover:bg-amber-100"
                >
                  <Edit3 className="h-3.5 w-3.5" /> Issue Amendment
                </button>
              )}
              {canRelease && (
                <button
                  type="button"
                  onClick={() => runGroupAction('release')}
                  className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700"
                >
                  Release Combined Report
                </button>
              )}
              {allVerified && assignedToGroup && (
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-1 text-[10px] font-bold text-emerald-700">
                  <UserCheck className="h-3 w-3" /> One signed document for {groupOrders.length} procedures
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {printOpen && (
        <MedicalReportPrintModal
          type="radiology"
          tenant={currentTenant}
          patient={patient}
          radiologyOrder={groupOrders[0]}
          radiologyOrders={groupOrders}
          onClose={() => setPrintOpen(false)}
        />
      )}
    </div>
  );
};
