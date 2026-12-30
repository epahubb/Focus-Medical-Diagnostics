import React, { useState } from 'react';
import { FileText, MonitorPlay, Printer, ShieldCheck, X, Download } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { downloadPrivateDocument } from '../../../utils/documentDownload';
import { ExternalDocumentPreview } from '../../common/ExternalDocumentPreview';
import { RichText } from '../../common/RichText';
import { RightDrawer } from '../../common/RightDrawer';
import { hasNarrativeContent, splitLegacyCombinedFindings } from '../../../utils/richText';
import { resolveReportHeadings } from '../../../utils/radiologyReportTemplates';
import { isCardiacStudy } from '../../../utils/cardiology';
import { radiologyReporterRoleLabel, resolveStaffProfile } from '../../../utils/reportSecurity';
import type { Patient, RadiologyOrder, Tenant } from '../../../types';
import { getReportingStatus, REPORTING_STATUS_LABELS } from '../../../utils/radiologyReporting';

interface Props {
  order: RadiologyOrder;
  patient?: Patient;
  tenant: Tenant;
  canViewImages: boolean;
  onClose: () => void;
  onPrint: (order: RadiologyOrder) => void;
  onViewImages: () => void;
}

/**
 * Read-only professional report viewer for signed, released and amended
 * reports. The original signed content is never editable from this screen.
 */
export const RadiologyReportViewerModal: React.FC<Props> = ({
  order,
  patient,
  tenant,
  canViewImages,
  onClose,
  onPrint,
  onViewImages
}) => {
  const status = getReportingStatus(order);
  const versions = order.reportVersions || [];
  const [selectedVersion, setSelectedVersion] = useState<number | null>(null);
  const { availableUsers, authenticatedUser, currentUser, radiologyReportTemplates } = useApp();
  const selectedVersionRecord = selectedVersion
    ? versions.find((version) => version.version === selectedVersion)
    : undefined;
  const displayOrder: RadiologyOrder = selectedVersionRecord
    ? {
        ...order,
        clinicalHistory: selectedVersionRecord.clinicalIndication ?? order.clinicalHistory,
        technique: selectedVersionRecord.technique ?? order.technique,
        findings: selectedVersionRecord.findings,
        impression: selectedVersionRecord.impression,
        recommendations: selectedVersionRecord.recommendations,
        verifiedBy: selectedVersionRecord.author,
        verifiedAt: selectedVersionRecord.timestamp
      }
    : order;
  const narrative = splitLegacyCombinedFindings(
    displayOrder.findings,
    displayOrder.clinicalHistory,
    displayOrder.technique
  );
  const headingVersion = selectedVersionRecord || (versions.length > 0 ? versions[versions.length - 1] : undefined);
  const snapshotTemplate = headingVersion?.reportTemplateId
    ? radiologyReportTemplates.templates.find((template) => template.id === headingVersion.reportTemplateId) || null
    : null;
  const headings = resolveReportHeadings(headingVersion?.sectionHeadings, snapshotTemplate);
  const radiologist =
    displayOrder.verifiedBy || displayOrder.reportedBy || displayOrder.assignedRadiologist || 'Radiologist';
  const staffPool = availableUsers.length > 0 ? availableUsers : [authenticatedUser || currentUser];
  const reporterProfile = resolveStaffProfile(radiologist, staffPool, tenant.id, [
    'cardiologist',
    'radiologist',
    'sonographer',
    'org_admin'
  ]);
  const reporterRoleLabel = radiologyReporterRoleLabel(
    reporterProfile.role,
    reporterProfile.designation
  );

  return (
    <RightDrawer open onClose={onClose} widthClassName="max-w-4xl" zClassName="z-[80]">
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 bg-slate-50 px-5 py-4">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-50 text-teal-700 ring-1 ring-teal-200">
              <FileText className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-sm font-extrabold text-slate-900">
                {isCardiacStudy(order) ? 'Cardiology Report' : 'Radiology Report'}
              </h2>
              <p className="mt-0.5 text-[11px] text-slate-500">
                {tenant.name} | {order.accessionNumber} | {REPORTING_STATUS_LABELS[status]}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close report viewer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-5 sm:p-7">
          <div className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4 text-[11px] sm:grid-cols-3">
            <div>
              <div className="text-[9px] font-bold uppercase tracking-wide text-slate-400">Patient</div>
              <div className="mt-0.5 font-bold text-slate-900">
                {patient ? `${patient.firstName} ${patient.lastName}` : 'Patient'}
              </div>
              <div className="text-slate-500">
                {patient?.mrn} | {patient?.age} yrs | {patient?.gender}
              </div>
            </div>
            <div>
              <div className="text-[9px] font-bold uppercase tracking-wide text-slate-400">Examination</div>
              <div className="mt-0.5 font-bold text-slate-900">{order.examName}</div>
            </div>
            <div>
              <div className="text-[9px] font-bold uppercase tracking-wide text-slate-400">
                {reporterRoleLabel}
              </div>
              <div className="mt-0.5 font-bold text-slate-900">{radiologist}</div>
            </div>
          </div>

          {order.externalReport && (
            <section className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                    Signed report document
                  </h3>
                  <p className="mt-0.5 text-[10px] text-slate-600">
                    Uploaded by {order.externalReport.uploadedBy} |{' '}
                    {new Date(order.externalReport.uploadedAt).toLocaleString()}
                  </p>
                </div>
                <span className="rounded-full border border-sky-200 bg-sky-50 px-2.5 py-1 text-[9px] font-bold uppercase tracking-wide text-sky-800">
                  External signed upload
                </span>
              </div>
              <ExternalDocumentPreview
                fileId={order.externalReport.fileId}
                fileName={order.externalReport.originalName}
                mimeType={order.externalReport.mimeType}
                heightClass="h-[520px]"
              />
            </section>
          )}

          <section>
            <h3 className="border-b border-slate-100 pb-1 text-[10px] font-bold uppercase tracking-wide text-slate-500">
              {headings.clinical_indications}
            </h3>
            <RichText
              value={narrative.clinicalHistory}
              fallback="Not recorded."
              className="mt-2 text-xs leading-relaxed text-slate-700 [&_b]:font-bold [&_u]:underline [&_i]:italic [&_ul]:list-disc [&_ol]:list-decimal [&_ul]:pl-4 [&_ol]:pl-4"
            />
          </section>

          {narrative.technique && (
            <section>
              <h3 className="border-b border-slate-100 pb-1 text-[10px] font-bold uppercase tracking-wide text-slate-500">
                {headings.techniques}
              </h3>
              <RichText
                value={narrative.technique}
                className="mt-2 text-xs leading-relaxed text-slate-700 [&_b]:font-bold [&_u]:underline [&_i]:italic [&_ul]:list-disc [&_ol]:list-decimal [&_ul]:pl-4 [&_ol]:pl-4"
              />
            </section>
          )}

          {!order.externalReport && (
            <>
              <section>
                <h3 className="border-b border-slate-100 pb-1 text-[10px] font-bold uppercase tracking-wide text-slate-500">
                  {headings.findings}
                </h3>
                <RichText
                  value={narrative.findings}
                  fallback="No findings recorded."
                  className="mt-2 text-xs leading-relaxed text-slate-700 [&_b]:font-bold [&_u]:underline [&_i]:italic [&_ul]:list-disc [&_ol]:list-decimal [&_ul]:pl-4 [&_ol]:pl-4"
                />
              </section>

              <section>
                <h3 className="border-b border-slate-100 pb-1 text-[10px] font-bold uppercase tracking-wide text-slate-500">
                  {headings.impression}
                </h3>
                <RichText
                  value={displayOrder.impression}
                  fallback="No impression recorded."
                  className="mt-2 text-sm font-semibold leading-relaxed text-slate-900 [&_b]:font-bold [&_u]:underline [&_i]:italic [&_ul]:list-disc [&_ol]:list-decimal [&_ul]:pl-4 [&_ol]:pl-4"
                />
              </section>

              {hasNarrativeContent(displayOrder.recommendations) && (
                <section>
                  <h3 className="border-b border-slate-100 pb-1 text-[10px] font-bold uppercase tracking-wide text-slate-500">
                    {headings.recommendations}
                  </h3>
                  <RichText
                    value={displayOrder.recommendations}
                    className="mt-2 text-xs leading-relaxed text-slate-700 [&_b]:font-bold [&_u]:underline [&_i]:italic [&_ul]:list-disc [&_ol]:list-decimal [&_ul]:pl-4 [&_ol]:pl-4"
                  />
                </section>
              )}
            </>
          )}

          {order.isCriticalFinding && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800">
              Critical finding - clinician notification recorded
              {order.criticalNotifiedAt ? ` on ${new Date(order.criticalNotifiedAt).toLocaleString()}` : ''}.
            </div>
          )}

          <div className="grid gap-3 rounded-xl border border-slate-200 p-4 text-[11px] sm:grid-cols-2">
            <div>
              <div className="text-[9px] font-bold uppercase tracking-wide text-slate-400">
                Electronic signature
              </div>
              <div className="mt-1 flex items-center gap-1.5 font-semibold text-emerald-700">
                <ShieldCheck className="h-3.5 w-3.5" /> {radiologist}
                {order.verifiedByLicense ? ` | ${order.verifiedByLicense}` : ''}
              </div>
              <div className="mt-0.5 font-mono text-[10px] text-slate-500">
                {order.verificationCode || 'Signature code unavailable'}
              </div>
            </div>
            <div>
              <div className="text-[9px] font-bold uppercase tracking-wide text-slate-400">
                Report version history
              </div>
              <div className="mt-1 space-y-1">
                <button
                  type="button"
                  onClick={() => setSelectedVersion(null)}
                  className={`block w-full rounded px-1 py-0.5 text-left text-[10px] ${
                    selectedVersion === null
                      ? 'bg-white font-bold text-slate-900 ring-1 ring-slate-200'
                      : 'text-slate-600 hover:bg-white'
                  }`}
                >
                  Current signed report
                </button>
                {versions.length === 0 ? (
                  <span className="block px-1 text-slate-500">Single signed version.</span>
                ) : (
                  [...versions].reverse().map((version) => (
                    <button
                      key={version.version}
                      type="button"
                      onClick={() => setSelectedVersion(version.version)}
                      className={`block w-full rounded px-1 py-0.5 text-left text-[10px] ${
                        selectedVersion === version.version
                          ? 'bg-white font-bold text-slate-900 ring-1 ring-slate-200'
                          : 'text-slate-600 hover:bg-white'
                      }`}
                    >
                      <span className="font-bold">
                        v{version.version} | {version.status}
                      </span>{' '}
                      | {new Date(version.timestamp).toLocaleString()} | {version.author}
                      {version.amendmentReason ? ` | ${version.amendmentReason}` : ''}
                    </button>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 bg-slate-50 px-5 py-3">
          {order.externalReport ? (
            <button
              type="button"
              onClick={() =>
                void downloadPrivateDocument(
                  order.externalReport!.fileId,
                  order.externalReport!.originalName
                )
              }
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100"
            >
              <Download className="h-3.5 w-3.5" /> Download uploaded report
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onPrint(displayOrder)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100"
            >
              <Printer className="h-3.5 w-3.5" /> PDF / Print {selectedVersion ? `v${selectedVersion}` : ''}
            </button>
          )}
          <button
            type="button"
            onClick={onViewImages}
            disabled={!canViewImages}
            title={canViewImages ? 'Open the DICOM study' : 'Images are restricted to the assigned clinician'}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#2589FF] px-3.5 py-2 text-xs font-bold text-white hover:bg-blue-600 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <MonitorPlay className="h-3.5 w-3.5" /> View Images
          </button>
        </div>
    </RightDrawer>
  );
};
