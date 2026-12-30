import React, { useState, useEffect, useCallback } from 'react';
import {
  Database,
  HardDrive,
  Archive,
  Minimize,
  Network,
  ScrollText,
  MonitorPlay,
  Radio,
  RefreshCw,
  ShieldCheck,
  Plus,
  Server,
  Upload,
  CheckCircle2,
  Wifi,
  WifiOff,
  CloudUpload,
  Lock,
  CopyCheck,
  Save
} from 'lucide-react';
import { RadiologyNavMenu } from '../../../types/radiology';
import { LocalPacsNode, RadiologyModality } from '../../../types';
import { useApp } from '../../../context/AppContext';
import { useRadiology } from '../../../context/RadiologyContext';
import { RadiologyOverviewDashboard } from './RadiologyOverviewDashboard';
import { readOriginalImageDataUrl } from '../../../utils/imageCompress';
import { getAuthToken } from '../../../utils/authTokenStore';
import { isWithinDateRange } from '../../../utils/dateRange';
import { TableToolbar } from '../../common/TableToolbar';
import { PaginatedTableRows } from '../../common/TablePagination';
import { RowAction } from '../../common/RowAction';
import { TableSummaryCards } from '../../common/TableSummaryCards';
import { MachineConnectionGuide } from './MachineConnectionGuide';

interface Props {
  menu: RadiologyNavMenu;
  searchQuery?: string;
}

export const PacsAdminViews: React.FC<Props> = ({ menu, searchQuery = '' }) => {
  const { currentTenant, patients, radiologyOrders, uploadRadiologyImage } = useApp();
  const {
    storagePools,
    updatePoolAllocation,
    archiveJobs,
    triggerArchiveJob,
    modalities,
    addModalityDevice,
    runDicomEcho,
    pacsLogs,
    appendPacsLog,
    compressStudyLossless,
    toggleInterBranchAuth,
    openStudyInDicomViewer,
    importImagesToStudySeries,
    settings,
    pushToast
  } = useRadiology();

  const [cFindQuery, setCFindQuery] = useState(searchQuery);
  const [selectedSyntax, setSelectedSyntax] = useState<'JPEG-LS Lossless' | 'JPEG 2000 Lossless' | 'RLE Lossless'>(
    'JPEG-LS Lossless'
  );
  const [showPairWizard, setShowPairWizard] = useState(false);
  const [newMachineName, setNewMachineName] = useState('');
  const [newManufacturer, setNewManufacturer] = useState('Siemens Healthineers');
  const [newModel, setNewModel] = useState('SOMATOM go.Top 128');
  const [newModality, setNewModality] = useState<RadiologyModality>('CT');
  const [newAeTitle, setNewAeTitle] = useState('CT_FACILITY_02');
  const [newIp, setNewIp] = useState('10.20.4.55');
  const [newPort, setNewPort] = useState('104');
  const [newRoom, setNewRoom] = useState('Imaging Suite 2');
  const [newMwlEnabled, setNewMwlEnabled] = useState(true);
  const [ingestTargetOrderId, setIngestTargetOrderId] = useState('');

  // Hybrid Local PACS Server & Cloud Sync state
  const [hybridNode, setHybridNode] = useState<LocalPacsNode | null>(null);
  const [hybridMetrics, setHybridMetrics] = useState<{
    totalStudies: number;
    archivedStudies: number;
    totalRawMb: number;
    totalCompressedMb: number;
    spaceSavedMb: number;
    savingsPct: number;
  } | null>(null);
  const [hybridLoading, setHybridLoading] = useState(false);
  const [hybridBusyAction, setHybridBusyAction] = useState<string | null>(null);
  const [hybridNotice, setHybridNotice] = useState<{ type: 'success' | 'warning' | 'error'; text: string } | null>(null);
  const [cfgNodeName, setCfgNodeName] = useState('');
  const [cfgAeTitle, setCfgAeTitle] = useState('');
  const [cfgLocalIp, setCfgLocalIp] = useState('');
  const [cfgDicomPort, setCfgDicomPort] = useState('4242');
  const [cfgOrthancUrl, setCfgOrthancUrl] = useState('');
  const [cfgCompressionPolicy, setCfgCompressionPolicy] = useState<LocalPacsNode['compressionPolicy']>('JPEG-LS Lossless');
  const [cfgAutoCompress, setCfgAutoCompress] = useState(true);
  const [cfgTlsEnabled, setCfgTlsEnabled] = useState(true);
  const [cfgRetentionLocal, setCfgRetentionLocal] = useState('365');
  const [cfgRetentionCloudYears, setCfgRetentionCloudYears] = useState('7');
  const [ingestStudyId, setIngestStudyId] = useState('');
  const [ingestRawSizeMb, setIngestRawSizeMb] = useState('84');
  const [ingestSimulateDuplicate, setIngestSimulateDuplicate] = useState(false);

  // Table search / filter state
  const [studyModalityFilter, setStudyModalityFilter] = useState('all');
  const [queueSearch, setQueueSearch] = useState('');
  const [queueModalityFilter, setQueueModalityFilter] = useState('all');
  const [archiveSearch, setArchiveSearch] = useState('');
  const [archiveStatusFilter, setArchiveStatusFilter] = useState('all');
  const [compressionSearch, setCompressionSearch] = useState('');
  const [compressionModalityFilter, setCompressionModalityFilter] = useState('all');
  const [logSearch, setLogSearch] = useState('');
  const [logStatusFilter, setLogStatusFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const tenantOrders = radiologyOrders.filter((o) => o.tenantId === currentTenant.id);

  const pacsApiFetch = useCallback(
    async (path: string, method: 'GET' | 'POST' | 'PUT' = 'GET', body?: unknown) => {
      const token = getAuthToken();
      const headers: Record<string, string> = {
        'x-tenant-id': currentTenant.id,
        'X-Requested-With': 'TeapCare-SPA'
      };
      if (body !== undefined) headers['Content-Type'] = 'application/json';
      if (token) headers['Authorization'] = `Bearer ${token}`;

      const res = await fetch(path, {
        method,
        credentials: 'include',
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined
      });
      const json = await res.json().catch(() => ({}));
      return { ok: res.ok, status: res.status, json };
    },
    [currentTenant.id]
  );

  const applyHybridNodeState = (node: LocalPacsNode, metrics?: typeof hybridMetrics) => {
    setHybridNode(node);
    if (metrics) setHybridMetrics(metrics);
    setCfgNodeName(node.nodeName);
    setCfgAeTitle(node.aeTitle);
    setCfgLocalIp(node.localIp);
    setCfgDicomPort(String(node.dicomPort));
    setCfgOrthancUrl(node.orthancLocalUrl);
    setCfgCompressionPolicy(node.compressionPolicy);
    setCfgAutoCompress(node.autoCompressOnIngest);
    setCfgTlsEnabled(node.tlsEnabled);
    setCfgRetentionLocal(String(node.retentionDaysLocal));
    setCfgRetentionCloudYears(String(node.cloudArchiveRetentionYears));
  };

  const loadHybridNode = useCallback(async () => {
    setHybridLoading(true);
    try {
      const { ok, json } = await pacsApiFetch(`/api/pacs/hybrid-node?tenantId=${encodeURIComponent(currentTenant.id)}`);
      if (ok && json.node) {
        applyHybridNodeState(json.node, json.metrics || null);
      }
    } finally {
      setHybridLoading(false);
    }
  }, [currentTenant.id, pacsApiFetch]);

  useEffect(() => {
    if (menu === 'pacs_local_server') {
      void loadHybridNode();
    }
  }, [menu, loadHybridNode]);

  useEffect(() => {
    setIngestTargetOrderId((prev) =>
      tenantOrders.some((o) => o.id === prev) ? prev : (tenantOrders[0]?.id || '')
    );
    setIngestStudyId((prev) =>
      tenantOrders.some((o) => o.id === prev) ? prev : (tenantOrders[0]?.id || '')
    );
  }, [currentTenant.id, tenantOrders.length]);

  const hotPoolName =
    storagePools.find((p) => p.tier.toLowerCase().includes('hot') || p.tier.toLowerCase().includes('nvme'))?.name ||
    storagePools[0]?.name ||
    `${currentTenant.code} Primary Pool`;
  const archivePoolName =
    storagePools.find((p) => p.tier.toLowerCase().includes('s3') || p.tier.toLowerCase().includes('archive'))?.name ||
    `${currentTenant.code} S3 Archive Vault`;
  const archiveReadyOrders = tenantOrders.filter(
    (order) =>
      Boolean(order.rawSizeMb && order.compressedSizeMb) &&
      ['acquired', 'reported', 'verified'].includes(order.status)
  );
  const estimatedArchiveGb = Number(
    (
      archiveReadyOrders.reduce((sum, order) => sum + (order.compressedSizeMb || order.rawSizeMb || 0), 0) /
      1024
    ).toFixed(2)
  );
  const restorePreviewGb = Number(
    (
      archiveReadyOrders
        .slice(0, 4)
        .reduce((sum, order) => sum + (order.compressedSizeMb || order.rawSizeMb || 0), 0) / 1024
    ).toFixed(2)
  );
  const studyModalities = Array.from(new Set(tenantOrders.map((o) => o.modality))).sort();
  const filteredStudies = tenantOrders.filter((o) => {
    if (!isWithinDateRange(o.acquiredAt || o.scheduledDate || o.createdAt, dateFrom, dateTo)) return false;
    if (studyModalityFilter !== 'all' && o.modality !== studyModalityFilter) return false;
    const p = patients.find((pt) => pt.id === o.patientId);
    const pName = p ? `${p.firstName} ${p.lastName}`.toLowerCase() : '';
    const q = (cFindQuery || searchQuery).toLowerCase();
    return (
      !q ||
      o.accessionNumber.toLowerCase().includes(q) ||
      o.studyInstanceUid.toLowerCase().includes(q) ||
      o.examName.toLowerCase().includes(q) ||
      o.modality.toLowerCase().includes(q) ||
      o.compressionSyntax?.toLowerCase().includes(q) ||
      pName.includes(q)
    );
  });

  if (menu === 'pacs_connect_guide') {
    return <MachineConnectionGuide />;
  }

  if (menu === 'pacs_dashboard') {
    return (
      <RadiologyOverviewDashboard
        title="PACS Administrator Console"
        subtitle="PACS storage pools, DICOM Query/Retrieve, Horos diagnostic viewing, lossless compression, automated S3 archiving, and modality routing."
      />
    );
  }

  if (menu === 'pacs_studies') {
    return (
      <div className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Centralised PACS Studies &amp; DICOM Query/Retrieve</h2>
            <p className="text-xs text-slate-500">
              Query Orthanc C-FIND / WADO-RS index, authorise inter-branch study sharing, and inspect series/instances.
            </p>
          </div>
        </div>

        <TableSummaryCards
          cards={[
            {
              label: 'Total studies',
              value: tenantOrders.length,
              hint: 'Tenant PACS index',
              tone: 'brand'
            },
            {
              label: 'Archived',
              value: tenantOrders.filter((o) => o.pacsArchived).length,
              hint: 'Stored in cloud archive',
              tone: 'success'
            },
            {
              label: 'Modalities',
              value: studyModalities.length,
              hint: 'Distinct imaging types',
              tone: 'info'
            },
            {
              label: 'Shared studies',
              value: tenantOrders.filter((o) => o.interBranchAuthorized).length,
              hint: 'Explicitly authorised PACS sharing',
              tone: 'warning'
            }
          ]}
        />

        <TableToolbar
          search={cFindQuery}
          onSearchChange={setCFindQuery}
          placeholder="C-FIND accession, UID, patient, modality…"
          filters={[
            {
              key: 'modality',
              label: 'Modality',
              value: studyModalityFilter,
              onChange: setStudyModalityFilter,
              options: [
                { value: 'all', label: 'All modalities' },
                ...studyModalities.map((modality) => ({ value: modality, label: modality }))
              ]
            }
          ]}
          resultCount={filteredStudies.length}
          resultLabel="study"
          dateFrom={dateFrom}
          dateTo={dateTo}
          onDateFromChange={setDateFrom}
          onDateToChange={setDateTo}
          onClear={() => {
            setCFindQuery('');
            setStudyModalityFilter('all');
            setDateFrom('');
            setDateTo('');
          }}
        >
          <button
            onClick={() => {
              appendPacsLog({
                sourceAe: 'OHIF_VIEWER',
                targetAe: 'ORTHANC_MAIN_PACS',
                protocol: 'DICOM C-FIND',
                status: 'success',
                message: `C-FIND query returned ${filteredStudies.length} matching DICOM studies.`
              });
              pushToast('success', `DICOM C-FIND returned ${filteredStudies.length} studies`);
            }}
            className="px-3.5 py-2 bg-[#2589FF] hover:bg-blue-600 text-white rounded-xl text-xs font-bold whitespace-nowrap"
          >
            Run C-FIND
          </button>
        </TableToolbar>

        <div className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-100">
                <tr>
                  <th className="py-3 px-4 font-semibold">Study UID &amp; Accession</th>
                  <th className="py-3 px-4 font-semibold">Patient &amp; Facility</th>
                  <th className="py-3 px-4 font-semibold">Series / Modality</th>
                  <th className="py-3 px-4 font-semibold">Compression</th>
                  <th className="py-3 px-4 font-semibold text-center">PACS Sharing</th>
                  <th className="py-3 px-4 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredStudies.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-slate-400">
                      No DICOM studies match the current search or filter.
                    </td>
                  </tr>
                ) : (
                  <PaginatedTableRows
                    items={filteredStudies}
                    colSpan={6}
                    renderRow={(o) => {
                  const p = patients.find((pt) => pt.id === o.patientId);
                  const br = currentTenant.branches.find((b) => b.id === o.branchId);
                  const totalInstances = (o.dicomSeries || []).reduce((s, ser) => s + ser.slicesCount, 0);
                  return (
                    <tr key={o.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-mono">
                        <div className="font-bold text-slate-900">{o.accessionNumber}</div>
                        <div className="text-[10px] text-slate-400 truncate max-w-[200px]">{o.studyInstanceUid}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-900">{p ? `${p.firstName} ${p.lastName}` : 'Patient'}</div>
                        <div className="text-[11px] text-slate-500">{br?.name || 'Main Branch'}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-800">
                          {o.modality} · {o.dicomSeries.length} series ({totalInstances} instances)
                        </div>
                        <div className="text-[11px] text-slate-500 truncate max-w-xs">{o.examName}</div>
                      </td>
                      <td className="py-3 px-4 font-mono text-[11px]">
                        <div className="text-emerald-700 font-semibold">{o.compressionSyntax || 'JPEG-LS Lossless'}</div>
                        <div className="text-slate-400">
                          {o.rawSizeMb && o.compressedSizeMb
                            ? `${o.rawSizeMb}MB → ${o.compressedSizeMb}MB`
                            : 'No study uploaded'}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-center">
                        <RowAction
                          variant={o.interBranchAuthorized ? 'success' : 'secondary'}
                          onClick={() => toggleInterBranchAuth(o.id)}
                        >
                          {o.interBranchAuthorized ? 'Shared' : 'Locked'}
                        </RowAction>
                      </td>
                      <td className="py-3 px-4 text-right space-x-1.5 whitespace-nowrap">
                        <RowAction
                          variant="primary"
                          onClick={() => {
                            appendPacsLog({
                              sourceAe: 'ORTHANC_MAIN_PACS',
                              targetAe: 'OHIF_WORKSTATION',
                              protocol: 'DICOM C-MOVE',
                              status: 'success',
                              message: `Retrieved ${o.accessionNumber} (${totalInstances} instances) for viewing.`,
                              studyUid: o.studyInstanceUid
                            });
                            openStudyInDicomViewer(o.id, true);
                          }}
                          icon={<MonitorPlay className="w-3 h-3" />}
                        >
                          Retrieve &amp; View
                        </RowAction>
                      </td>
                    </tr>
                  );
                }}
                />
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  if (menu === 'pacs_storage') {
    return (
      <div className="space-y-5">
        <div>
          <h2 className="text-lg font-bold text-slate-900">PACS Storage Pools &amp; Allocation</h2>
          <p className="text-xs text-slate-500">
            Configure local Orthanc NVMe cache, secure NAS volumes, and encrypted S3-compatible cloud storage.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {storagePools.length === 0 ? (
            <div className="lg:col-span-3 bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs text-slate-400">
              No PACS storage pools provisioned yet for {currentTenant.name}.
            </div>
          ) : (
            storagePools.map((pool) => {
            const pct = Math.min(100, Math.round((pool.usedGb / Math.max(1, pool.allocatedGb)) * 100));
            return (
              <div key={pool.id} className="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-4 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-sky-50 text-[#2589FF] flex items-center justify-center shrink-0">
                      <HardDrive className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="text-sm font-bold text-slate-900">{pool.name}</div>
                      <div className="text-[11px] text-slate-500">{pool.tier}</div>
                    </div>
                  </div>
                  <span className="font-mono text-[11px] font-semibold text-emerald-700 capitalize">{pool.status}</span>
                </div>

                <div className="space-y-1.5">
                  <div className="flex justify-between font-mono text-[11px]">
                    <span className="text-slate-600">
                      {pool.usedGb.toLocaleString()} GB / {pool.allocatedGb.toLocaleString()} GB
                    </span>
                    <span className="font-bold text-slate-900">{pct}%</span>
                  </div>
                  <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${pct > 85 ? 'bg-rose-500' : 'bg-[#2589FF]'}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100 text-[11px]">
                  <div>
                    <span className="text-slate-400 block">Stored Studies</span>
                    <span className="font-mono font-bold text-slate-800">{pool.studyCount.toLocaleString()}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Compression Ratio</span>
                    <span className="font-mono font-bold text-emerald-700">{pool.compressionRatio}× Lossless</span>
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-100 space-y-2">
                  <label className="block font-semibold text-slate-700">Adjust Quota Allocation (GB)</label>
                  <div className="flex gap-2">
                    <input
                      type="number"
                      min={500}
                      step={500}
                      value={pool.allocatedGb}
                      onChange={(e) => updatePoolAllocation(pool.id, Number(e.target.value))}
                      className="flex-1 border border-slate-200 rounded-xl px-3 py-1.5 font-mono"
                    />
                    <button
                      onClick={() =>
                        triggerArchiveJob(
                  'Automated Backup',
                  pool.name,
                  archivePoolName,
                  tenantOrders.length,
                  estimatedArchiveGb
                )
                      }
                      className="px-3 py-1.5 bg-[#2589FF] hover:bg-blue-600 text-white rounded-xl font-bold"
                    >
                      Sync S3
                    </button>
                  </div>
                </div>
              </div>
            );
          })
          )}
        </div>
      </div>
    );
  }

  if (menu === 'pacs_local_server') {
    const queuedItems = (hybridNode?.queuedSyncItems || []).filter((q) => q.status === 'queued_offline');
    const queueModalities = Array.from(new Set(queuedItems.map((q) => q.modality))).sort();
    const queueTerm = queueSearch.trim().toLowerCase();
    const filteredQueueItems = queuedItems.filter((item) => {
      if (!isWithinDateRange(item.queuedAt, dateFrom, dateTo)) return false;
      if (queueModalityFilter !== 'all' && item.modality !== queueModalityFilter) return false;
      if (!queueTerm) return true;
      return [
        item.accessionNumber,
        item.studyUid,
        item.modality,
        item.examName,
        item.compressionSyntax,
        item.syncType
      ]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(queueTerm));
    });
    const localUsedPct = hybridNode
      ? Math.min(100, Math.round((hybridNode.localNvmeUsedGb / Math.max(1, hybridNode.localNvmeCapacityGb)) * 100))
      : 8;

    const handleToggleOfflineMode = async () => {
      if (!hybridNode || hybridBusyAction) return;
      const nextOffline = !hybridNode.offlineMode;
      setHybridBusyAction('offline');
      setHybridNotice(null);
      const { ok, json } = await pacsApiFetch('/api/pacs/hybrid-node', 'PUT', {
        tenantId: currentTenant.id,
        offlineMode: nextOffline
      });
      setHybridBusyAction(null);
      if (ok && json.node) {
        applyHybridNodeState(json.node);
        appendPacsLog({
          sourceAe: json.node.aeTitle,
          targetAe: nextOffline ? 'LOCAL_NVME_CACHE' : 'TEAP_CLOUD_VAULT',
          protocol: 'S3 Sync',
          status: nextOffline ? 'warning' : 'success',
          message: nextOffline
            ? 'Local server switched to Autonomous Offline Mode. Studies queue locally until internet resumes.'
            : 'Connectivity restored. Ready to resume background cloud synchronisation.'
        });
        setHybridNotice({
          type: nextOffline ? 'warning' : 'success',
          text: nextOffline
            ? 'Autonomous Offline Mode active: facility equipment continues storing & viewing DICOM studies over LAN.'
            : 'Online Mode restored. Trigger Sync Cloud Now to flush queued studies.'
        });
      }
    };

    const handleSaveConfig = async (e: React.FormEvent) => {
      e.preventDefault();
      if (hybridBusyAction) return;
      setHybridBusyAction('save');
      setHybridNotice(null);
      const { ok, json } = await pacsApiFetch('/api/pacs/hybrid-node', 'PUT', {
        tenantId: currentTenant.id,
        nodeName: cfgNodeName,
        aeTitle: cfgAeTitle,
        localIp: cfgLocalIp,
        dicomPort: Number(cfgDicomPort) || 4242,
        orthancLocalUrl: cfgOrthancUrl,
        compressionPolicy: cfgCompressionPolicy,
        autoCompressOnIngest: cfgAutoCompress,
        tlsEnabled: cfgTlsEnabled,
        retentionDaysLocal: Number(cfgRetentionLocal) || 365,
        cloudArchiveRetentionYears: Number(cfgRetentionCloudYears) || 7
      });
      setHybridBusyAction(null);
      if (ok && json.node) {
        applyHybridNodeState(json.node);
        pushToast('success', 'Hybrid Local Server configuration saved');
        setHybridNotice({ type: 'success', text: 'Local PACS SCP, compression, security & retention settings saved.' });
      } else {
        setHybridNotice({ type: 'error', text: json.error || 'Failed to save configuration.' });
      }
    };

    const handleIngestCompress = async () => {
      if (hybridBusyAction) return;
      setHybridBusyAction('ingest');
      setHybridNotice(null);
      const { ok, json } = await pacsApiFetch('/api/pacs/hybrid-node/ingest-compress', 'POST', {
        tenantId: currentTenant.id,
        orderId: ingestStudyId || undefined,
        compressionSyntax: cfgCompressionPolicy,
        rawSizeMb: Number(ingestRawSizeMb) || 84,
        simulateDuplicate: ingestSimulateDuplicate
      });
      setHybridBusyAction(null);
      if (ok && json.node) {
        applyHybridNodeState(json.node);
        if (ingestStudyId && !json.duplicateDetected) {
          compressStudyLossless(ingestStudyId, cfgCompressionPolicy);
        }
        appendPacsLog({
          sourceAe: json.node.aeTitle,
          targetAe: json.node.offlineMode ? 'LOCAL_NVME_POOL' : 'TEAP_CLOUD_SYNC',
          protocol: 'DICOM C-STORE',
          status: json.duplicateDetected ? 'warning' : 'success',
          message: json.message
        });
        setHybridNotice({ type: json.duplicateDetected ? 'warning' : 'success', text: json.message });
      } else {
        setHybridNotice({ type: 'error', text: json.error || 'Ingest failed.' });
      }
    };

    const handleSyncCloud = async (forceReconnect = false) => {
      if (hybridBusyAction) return;
      setHybridBusyAction('sync');
      setHybridNotice(null);
      const { ok, json } = await pacsApiFetch('/api/pacs/hybrid-node/sync', 'POST', {
        tenantId: currentTenant.id,
        forceReconnect
      });
      setHybridBusyAction(null);
      if (ok && json.node) {
        applyHybridNodeState(json.node);
        appendPacsLog({
          sourceAe: json.node.aeTitle,
          targetAe: 'TEAP_CLOUD_VAULT',
          protocol: 'S3 Sync',
          status: 'success',
          message: json.message
        });
        pushToast('success', json.message);
        setHybridNotice({ type: 'success', text: json.message });
      } else {
        setHybridNotice({ type: 'warning', text: json.error || 'Unable to sync while offline.' });
      }
    };

    const handleEncryptedBackup = async () => {
      if (hybridBusyAction) return;
      setHybridBusyAction('backup');
      setHybridNotice(null);
      const { ok, json } = await pacsApiFetch('/api/pacs/hybrid-node/backup', 'POST', {
        tenantId: currentTenant.id
      });
      setHybridBusyAction(null);
      if (ok && json.node) {
        applyHybridNodeState(json.node);
        appendPacsLog({
          sourceAe: json.node.aeTitle,
          targetAe: 'AES256_BACKUP_VAULT',
          protocol: 'S3 Sync',
          status: 'success',
          message: json.message
        });
        pushToast('success', 'Encrypted backup & deduplication completed');
        setHybridNotice({ type: 'success', text: json.message });
      }
    };

    return (
      <div className="space-y-5">
        {/* Top Command Header */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-bold text-slate-900">
                Hybrid DICOM Storage, Lossless Compression &amp; Local Server
              </h2>
              {hybridNode && (
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                    hybridNode.offlineMode
                      ? 'bg-amber-100 text-amber-800 border border-amber-300'
                      : 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                  }`}
                >
                  {hybridNode.offlineMode ? <WifiOff className="w-3 h-3" /> : <Wifi className="w-3 h-3" />}
                  {hybridNode.offlineMode ? 'Autonomous Offline Mode' : 'Online · Auto-Sync Active'}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Dedicated facility local SCP server ({hybridNode?.aeTitle || `${currentTenant.code}_LOCAL_SCP`}) with bit-exact JPEG-LS / JPEG 2000 compression, LAN PACS access, deduplication, and resilient cloud sync.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleToggleOfflineMode}
              disabled={!hybridNode || Boolean(hybridBusyAction)}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold border flex items-center gap-1.5 cursor-pointer transition-colors ${
                hybridNode?.offlineMode
                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-600'
                  : 'bg-white hover:bg-amber-50 text-amber-800 border-amber-300'
              }`}
            >
              {hybridNode?.offlineMode ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
              {hybridNode?.offlineMode ? 'Reconnect & Go Online' : 'Simulate Offline Mode'}
            </button>

            <button
              type="button"
              onClick={() => handleSyncCloud(false)}
              disabled={!hybridNode || Boolean(hybridBusyAction)}
              className="px-3.5 py-2 rounded-xl bg-[#2589FF] hover:bg-blue-600 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <CloudUpload className="w-3.5 h-3.5" />
              {hybridBusyAction === 'sync' ? 'Syncing...' : `Sync Cloud (${queuedItems.length})`}
            </button>

            <button
              type="button"
              onClick={handleEncryptedBackup}
              disabled={!hybridNode || Boolean(hybridBusyAction)}
              className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Archive className="w-3.5 h-3.5 text-teal-400" />
              {hybridBusyAction === 'backup' ? 'Running Backup...' : 'Encrypted Backup'}
            </button>
          </div>
        </div>

        {hybridNotice && (
          <div
            className={`rounded-xl border px-4 py-3 text-xs font-semibold flex items-center justify-between gap-3 ${
              hybridNotice.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : hybridNotice.type === 'warning'
                ? 'bg-amber-50 border-amber-200 text-amber-900'
                : 'bg-rose-50 border-rose-200 text-rose-900'
            }`}
          >
            <span>{hybridNotice.text}</span>
            <button type="button" onClick={() => setHybridNotice(null)} className="text-[11px] underline shrink-0">
              Dismiss
            </button>
          </div>
        )}

        {/* 7-Pillar Telemetry KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <div className="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-500 font-semibold">
              <span>Local Server NVMe Pool</span>
              <Server className="w-4 h-4 text-[#2589FF]" />
            </div>
            <div className="text-xl font-extrabold font-mono text-slate-900 tabular-nums">
              {hybridLoading || !hybridNode
                ? 'Loading...'
                : `${hybridNode.localNvmeUsedGb} / ${hybridNode.localNvmeCapacityGb} GB`}
            </div>
            <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
              <div className="h-full bg-[#2589FF] rounded-full" style={{ width: `${localUsedPct}%` }} />
            </div>
            <div className="text-[11px] font-mono text-slate-500">
              LAN SCP: {hybridNode?.localIp}:{hybridNode?.dicomPort} · Zero-internet local viewing
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-500 font-semibold">
              <span>Lossless DICOM Savings</span>
              <Minimize className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="text-xl font-extrabold font-mono text-emerald-600 tabular-nums">
              {hybridMetrics ? `${hybridMetrics.savingsPct}% (${hybridMetrics.spaceSavedMb} MB)` : 'No compression data'}
            </div>
            <div className="text-[11px] font-mono text-slate-600">
              Policy: {hybridNode?.compressionPolicy || 'JPEG-LS Lossless'}
            </div>
            <div className="text-[11px] text-slate-400">
              Pixel-exact diagnostic integrity preserved
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-500 font-semibold">
              <span>Cloud Sync &amp; Offline Queue</span>
              <CloudUpload className="w-4 h-4 text-teal-600" />
            </div>
            <div className="text-xl font-extrabold font-mono text-slate-900 tabular-nums">
              {queuedItems.length} Queued · {hybridNode?.cloudArchiveUsedGb ?? 0} GB Cloud
            </div>
            <div className="text-[11px] font-mono text-slate-500 truncate">
              Last Sync: {hybridNode?.lastSyncAt ? new Date(hybridNode.lastSyncAt).toLocaleString() : 'Pending'}
            </div>
            <div className="text-[11px] text-teal-700 font-semibold">
              Auto-resumes metadata, verified reports &amp; key images
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-500 font-semibold">
              <span>Deduplication &amp; Security</span>
              <Lock className="w-4 h-4 text-indigo-600" />
            </div>
            <div className="text-xl font-extrabold font-mono text-slate-900 tabular-nums">
              {hybridNode?.duplicateStudiesDetected ?? 0} Dupes ({hybridNode?.dedupSavedMb ?? 0} MB)
            </div>
            <div className="text-[11px] font-mono text-emerald-700 font-semibold">
              {hybridNode?.encryptionStandard || 'TLS 1.3 + AES-256-GCM'}
            </div>
            <div className="text-[11px] text-slate-500">
              Isolated Tenant: {currentTenant.code} · Retention {hybridNode?.cloudArchiveRetentionYears ?? 7}y cloud
            </div>
          </div>
        </div>

        {/* Interactive Panels Grid */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          {/* Local Ingest, Compression & Deduplication Runner */}
          <div className="xl:col-span-5 bg-white rounded-2xl border border-slate-200/80 p-5 space-y-4 text-xs">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
              <CopyCheck className="w-4 h-4 text-[#2589FF]" />
              <div>
                <h3 className="font-bold text-slate-900 text-sm">Modalities Ingest, Compression &amp; Dedup Engine</h3>
                <p className="text-[11px] text-slate-500">
                  Test DICOM C-STORE reception onto Local Server, lossless transcode, and duplicate Study UID guard.
                </p>
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Target Imaging Study (Modality Machine)</label>
                <select
                  value={ingestStudyId}
                  onChange={(e) => setIngestStudyId(e.target.value)}
                  className="w-full bg-[#F6F8FC] border border-slate-200 rounded-xl px-3 py-2 font-semibold text-slate-900"
                >
                  <option value="">New Ad-hoc Scanner Ingest</option>
                  {tenantOrders.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.accessionNumber} · {o.modality} — {o.examName}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Lossless Transfer Syntax</label>
                  <select
                    value={cfgCompressionPolicy}
                    onChange={(e) => setCfgCompressionPolicy(e.target.value as LocalPacsNode['compressionPolicy'])}
                    className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 font-semibold text-slate-900"
                  >
                    <option value="JPEG-LS Lossless">JPEG-LS Lossless (58% avg saved)</option>
                    <option value="JPEG 2000 Lossless">JPEG 2000 Lossless (61% avg saved)</option>
                    <option value="RLE Lossless">RLE Lossless (44% avg saved)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Raw DICOM Volume (MB)</label>
                  <input
                    type="number"
                    min={8}
                    max={2048}
                    value={ingestRawSizeMb}
                    onChange={(e) => setIngestRawSizeMb(e.target.value)}
                    className="w-full border border-slate-200 rounded-xl px-3 py-2 font-mono text-slate-900"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={ingestSimulateDuplicate}
                  onChange={(e) => setIngestSimulateDuplicate(e.target.checked)}
                  className="accent-[#2589FF] w-4 h-4"
                />
                Verify Duplicate Study UID Checksum Guard
              </label>

              <button
                type="button"
                onClick={handleIngestCompress}
                disabled={Boolean(hybridBusyAction)}
                className="w-full py-2.5 rounded-xl bg-[#2589FF] hover:bg-blue-600 text-white font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Minimize className="w-4 h-4" />
                {hybridBusyAction === 'ingest'
                  ? 'Processing on Local Server...'
                  : hybridNode?.offlineMode
                  ? 'Ingest, Compress & Queue Locally (Offline)'
                  : 'Ingest, Lossless-Compress & Sync Cloud'}
              </button>
            </div>
          </div>

          {/* Dedicated Facility Local Server & Retention Policy Config */}
          <form onSubmit={handleSaveConfig} className="xl:col-span-7 bg-white rounded-2xl border border-slate-200/80 p-5 space-y-4 text-xs">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-teal-600" />
                <div>
                  <h3 className="font-bold text-slate-900 text-sm">Dedicated Local Server, LAN PACS &amp; Retention Policies</h3>
                  <p className="text-[11px] text-slate-500">
                    Configure on-premise Orthanc SCP endpoint for US, X-Ray, CT &amp; MRI equipment, retention, and TLS 1.3 + AES-256-GCM encryption.
                  </p>
                </div>
              </div>
              <button
                type="submit"
                disabled={Boolean(hybridBusyAction)}
                className="px-3.5 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-bold flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <Save className="w-3.5 h-3.5" /> Save Settings
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Local Server Name</label>
                <input
                  value={cfgNodeName}
                  onChange={(e) => setCfgNodeName(e.target.value)}
                  className="w-full border border-slate-200 rounded-xl px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">SCP AE Title</label>
                <input
                  value={cfgAeTitle}
                  onChange={(e) => setCfgAeTitle(e.target.value.toUpperCase())}
                  className="w-full border border-slate-200 rounded-xl px-3 py-2 font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">LAN IP &amp; DICOM Port</label>
                <div className="flex gap-2">
                  <input
                    value={cfgLocalIp}
                    onChange={(e) => setCfgLocalIp(e.target.value)}
                    className="flex-1 min-w-0 border border-slate-200 rounded-xl px-2.5 py-2 font-mono"
                  />
                  <input
                    type="number"
                    value={cfgDicomPort}
                    onChange={(e) => setCfgDicomPort(e.target.value)}
                    className="w-20 border border-slate-200 rounded-xl px-2.5 py-2 font-mono"
                  />
                </div>
              </div>

              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">Local PACS / DICOMweb LAN URL</label>
                <input
                  value={cfgOrthancUrl}
                  onChange={(e) => setCfgOrthancUrl(e.target.value)}
                  className="w-full border border-slate-200 rounded-xl px-3 py-2 font-mono"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Local Cache (Days)</label>
                  <input
                    type="number"
                    min={30}
                    max={3650}
                    value={cfgRetentionLocal}
                    onChange={(e) => setCfgRetentionLocal(e.target.value)}
                    className="w-full border border-slate-200 rounded-xl px-2.5 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Cloud Archive (Yrs)</label>
                  <input
                    type="number"
                    min={1}
                    max={30}
                    value={cfgRetentionCloudYears}
                    onChange={(e) => setCfgRetentionCloudYears(e.target.value)}
                    className="w-full border border-slate-200 rounded-xl px-2.5 py-2 font-mono"
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4 pt-2 border-t border-slate-100">
              <label className="flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cfgAutoCompress}
                  onChange={(e) => setCfgAutoCompress(e.target.checked)}
                  className="accent-teal-600 w-4 h-4"
                />
                Auto-apply lossless compression on scanner ingest
              </label>
              <label className="flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cfgTlsEnabled}
                  onChange={(e) => setCfgTlsEnabled(e.target.checked)}
                  className="accent-teal-600 w-4 h-4"
                />
                Enforce TLS 1.3 + AES-256-GCM encrypted cloud tunnel
              </label>
            </div>
          </form>
        </div>

        {/* Cloud Synchronisation Queue & Auto-Resume Stream */}
        <div className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Background Cloud Synchronisation Queue &amp; Offline Continuity Buffer
              </h3>
              <p className="text-[11px] text-slate-500">
                Studies acquired offline are safely stored on the local facility server and automatically resume syncing upon reconnection.
              </p>
            </div>
            {queuedItems.length > 0 && (
              <button
                type="button"
                onClick={() => handleSyncCloud(true)}
                disabled={Boolean(hybridBusyAction)}
                className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer self-start"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Reconnect &amp; Resume Sync ({queuedItems.length})
              </button>
            )}
          </div>
          <div className="px-4 pt-4">
            <TableSummaryCards
              cards={[
                {
                  label: 'Queued',
                  value: queuedItems.length,
                  hint: 'Buffered offline',
                  tone: 'warning'
                },
                {
                  label: 'Synced',
                  value: (hybridNode?.queuedSyncItems || []).filter((q) => q.status === 'synced').length,
                  hint: 'Uploaded to cloud',
                  tone: 'success'
                },
                {
                  label: 'Conflicts',
                  value: hybridNode?.duplicateStudiesDetected ?? 0,
                  hint: 'Duplicate study UIDs',
                  tone: 'danger'
                },
                {
                  label: 'Archived',
                  value: tenantOrders.filter((o) => o.pacsArchived).length,
                  hint: 'Studies in long-term store',
                  tone: 'neutral'
                }
              ]}
            />
          </div>
          <div className="px-4 pt-3">
            <TableToolbar
              search={queueSearch}
              onSearchChange={setQueueSearch}
              placeholder="Search accession, study UID, modality or exam…"
              filters={[
                {
                  key: 'modality',
                  label: 'Modality',
                  value: queueModalityFilter,
                  onChange: setQueueModalityFilter,
                  options: [
                    { value: 'all', label: 'All modalities' },
                    ...queueModalities.map((modality) => ({ value: modality, label: modality }))
                  ]
                }
              ]}
              resultCount={filteredQueueItems.length}
              resultLabel="queued study"
              dateFrom={dateFrom}
              dateTo={dateTo}
              onDateFromChange={setDateFrom}
              onDateToChange={setDateTo}
              onClear={() => {
                setQueueSearch('');
                setQueueModalityFilter('all');
                setDateFrom('');
                setDateTo('');
              }}
            />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-100">
                <tr>
                  <th className="py-3 px-4 font-semibold">Accession &amp; Study UID</th>
                  <th className="py-3 px-4 font-semibold">Modality / Study</th>
                  <th className="py-3 px-4 font-semibold">Lossless Compression</th>
                  <th className="py-3 px-4 font-semibold">Sync Scope</th>
                  <th className="py-3 px-4 font-semibold">Queued At</th>
                  <th className="py-3 px-4 font-semibold text-right">Sync State</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredQueueItems.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-500">
                      {queuedItems.length === 0
                        ? 'All local studies, metadata, and verified reports are synchronised with Focus Medical Diagnostics Cloud. Toggle Simulate Offline Mode above and ingest a study to verify offline buffering and auto-resume.'
                        : 'No queued studies match the current search or filter.'}
                    </td>
                  </tr>
                ) : (
                  <PaginatedTableRows
                    items={filteredQueueItems}
                    colSpan={6}
                    renderRow={(item) => (
                    <tr key={item.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-mono">
                        <div className="font-bold text-slate-900">{item.accessionNumber}</div>
                        <div className="text-[10px] text-slate-400 truncate max-w-[200px]">{item.studyUid}</div>
                      </td>
                      <td className="py-3 px-4">
                        <span className="font-bold text-slate-800">{item.modality}</span> · {item.examName}
                      </td>
                      <td className="py-3 px-4 font-mono text-[11px] text-emerald-700">
                        {item.compressionSyntax} ({item.rawSizeMb}MB → {item.compressedSizeMb}MB)
                      </td>
                      <td className="py-3 px-4 text-slate-600 capitalize">{item.syncType.replace(/_/g, ' ')}</td>
                      <td className="py-3 px-4 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                        {new Date(item.queuedAt).toLocaleString()}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <span className="px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 font-bold text-[10px]">
                          Buffered Locally (Offline)
                        </span>
                      </td>
                    </tr>
                    )}
                  />
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  if (menu === 'pacs_archives') {
    const archiveTerm = archiveSearch.trim().toLowerCase();
    const filteredArchiveJobs = archiveJobs.filter((job) => {
      if (!isWithinDateRange(job.startedAt || job.completedAt, dateFrom, dateTo)) return false;
      if (archiveStatusFilter !== 'all' && job.status !== archiveStatusFilter) return false;
      if (!archiveTerm) return true;
      return [job.jobCode, job.type, job.sourcePool, job.targetPool, job.status]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(archiveTerm));
    });

    return (
      <div className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Automated Backups &amp; PACS Archival Jobs</h2>
            <p className="text-xs text-slate-500">
              Schedule encrypted S3 cold-tier backups, DICOM C-MOVE restores, and study integrity audits.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() =>
                triggerArchiveJob(
                  'Automated Backup',
                  hotPoolName,
                  archivePoolName,
                  tenantOrders.length,
                  estimatedArchiveGb
                )
              }
              className="px-4 py-2 bg-[#2589FF] hover:bg-blue-600 text-white rounded-xl text-xs font-bold flex items-center gap-1.5"
            >
              <Archive className="w-3.5 h-3.5" /> Run Full S3 Backup Now
            </button>
            <button
              onClick={() =>
                triggerArchiveJob(
                  'DICOM C-MOVE Restore',
                  archivePoolName,
                  hotPoolName,
                  Math.min(4, tenantOrders.length),
                  restorePreviewGb
                )
              }
              className="px-4 py-2 border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 rounded-xl text-xs font-bold flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Test S3 Restore
            </button>
          </div>
        </div>

        <TableSummaryCards
          cards={[
            {
              label: 'Total jobs',
              value: archiveJobs.length,
              hint: 'Backups, restores & audits',
              tone: 'brand'
            },
            {
              label: 'Completed',
              value: archiveJobs.filter((job) => job.status === 'completed').length,
              hint: 'Finished successfully',
              tone: 'success'
            },
            {
              label: 'Scheduled / running',
              value: archiveJobs.filter((job) => job.status !== 'completed').length,
              hint: 'In progress or queued',
              tone: 'info'
            },
            {
              label: 'GB archived',
              value: `${archiveJobs
                .filter((job) => job.status === 'completed')
                .reduce((sum, job) => sum + job.sizeGb, 0)
                .toFixed(2)} GB`,
              hint: 'Completed job volume',
              tone: 'neutral'
            }
          ]}
        />

        <TableToolbar
          search={archiveSearch}
          onSearchChange={setArchiveSearch}
          placeholder="Search job code, operation or storage pool…"
          filters={[
            {
              key: 'status',
              label: 'Job status',
              value: archiveStatusFilter,
              onChange: setArchiveStatusFilter,
              options: [
                { value: 'all', label: 'All job statuses' },
                { value: 'completed', label: 'Completed' },
                { value: 'running', label: 'Running' },
                { value: 'scheduled', label: 'Scheduled' }
              ]
            }
          ]}
          resultCount={filteredArchiveJobs.length}
          resultLabel="archive job"
          dateFrom={dateFrom}
          dateTo={dateTo}
          onDateFromChange={setDateFrom}
          onDateToChange={setDateTo}
          onClear={() => {
            setArchiveSearch('');
            setArchiveStatusFilter('all');
            setDateFrom('');
            setDateTo('');
          }}
        />

        <div className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-100">
                <tr>
                  <th className="py-3 px-4 font-semibold">Job Code</th>
                  <th className="py-3 px-4 font-semibold">Operation</th>
                  <th className="py-3 px-4 font-semibold">Source → Destination</th>
                  <th className="py-3 px-4 font-semibold text-right">Studies / Volume</th>
                  <th className="py-3 px-4 font-semibold">Completed</th>
                  <th className="py-3 px-4 font-semibold text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredArchiveJobs.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-slate-400">
                      No archival or S3 backup jobs match the current search or filter.
                    </td>
                  </tr>
                ) : (
                  <PaginatedTableRows
                    items={filteredArchiveJobs}
                    colSpan={6}
                    renderRow={(job) => (
                    <tr key={job.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-mono font-bold text-slate-900">{job.jobCode}</td>
                      <td className="py-3 px-4 font-semibold text-slate-800">{job.type}</td>
                      <td className="py-3 px-4 text-slate-600">
                        {job.sourcePool} → {job.targetPool}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        {job.studiesCount} studies · {job.sizeGb} GB
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-500">
                        {job.completedAt ? new Date(job.completedAt).toLocaleString() : 'Running'}
                      </td>
                      <td className="py-3 px-4 text-right font-semibold text-emerald-700 capitalize">{job.status}</td>
                    </tr>
                    )}
                  />
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  if (menu === 'pacs_compression') {
    const totalRaw = archiveReadyOrders.reduce((s, o) => s + (o.rawSizeMb || 0), 0);
    const totalComp = archiveReadyOrders.reduce((s, o) => s + (o.compressedSizeMb || 0), 0);
    const savingsPct = totalRaw > 0 && totalComp > 0 ? Math.round(((totalRaw - totalComp) / totalRaw) * 100) : null;
    const compressionModalities = Array.from(new Set(archiveReadyOrders.map((o) => o.modality))).sort();
    const compressionTerm = compressionSearch.trim().toLowerCase();
    const filteredCompressionOrders = archiveReadyOrders.filter((o) => {
      if (!isWithinDateRange(o.acquiredAt || o.scheduledDate || o.createdAt, dateFrom, dateTo)) return false;
      if (compressionModalityFilter !== 'all' && o.modality !== compressionModalityFilter) return false;
      if (!compressionTerm) return true;
      return [o.accessionNumber, o.modality, o.examName, o.compressionSyntax, o.status]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(compressionTerm));
    });

    return (
      <div className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900">DICOM-Compatible Lossless Image Compression</h2>
            <p className="text-xs text-slate-500">
              Bit-exact diagnostic preservation powered by GDCM/DCMTK (JPEG-LS, JPEG 2000 Lossless, RLE) cutting storage &amp; bandwidth up to 63%.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={selectedSyntax}
              onChange={(e) => setSelectedSyntax(e.target.value as any)}
              className="bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold max-w-full"
            >
              <option value="JPEG-LS Lossless">JPEG-LS Lossless (1.2.840.10008.1.2.4.80)</option>
              <option value="JPEG 2000 Lossless">JPEG 2000 Lossless (1.2.840.10008.1.2.4.90)</option>
              <option value="RLE Lossless">RLE Lossless (1.2.840.1.2.5)</option>
            </select>
          </div>
        </div>

        <TableSummaryCards
          cards={[
            {
              label: 'Studies',
              value: tenantOrders.length,
              hint: 'Orders in compression scope',
              tone: 'brand'
            },
            {
              label: 'Raw volume',
              value: `${totalRaw.toFixed(1)} MB`,
              hint: 'Uncompressed DICOM payload',
              tone: 'neutral'
            },
            {
              label: 'Stored volume',
              value: `${totalComp.toFixed(1)} MB`,
              hint: 'Lossless PACS footprint',
              tone: 'info'
            },
            {
              label: 'Savings',
              value: savingsPct === null ? 'No data' : `${savingsPct}%`,
              hint: 'Bit-exact space saved',
              tone: 'success'
            }
          ]}
        />

        <TableToolbar
          search={compressionSearch}
          onSearchChange={setCompressionSearch}
          placeholder="Search accession, study, modality or transfer syntax…"
          filters={[
            {
              key: 'modality',
              label: 'Modality',
              value: compressionModalityFilter,
              onChange: setCompressionModalityFilter,
              options: [
                { value: 'all', label: 'All modalities' },
                ...compressionModalities.map((modality) => ({ value: modality, label: modality }))
              ]
            }
          ]}
          resultCount={filteredCompressionOrders.length}
          resultLabel="study"
          dateFrom={dateFrom}
          dateTo={dateTo}
          onDateFromChange={setDateFrom}
          onDateToChange={setDateTo}
          onClear={() => {
            setCompressionSearch('');
            setCompressionModalityFilter('all');
            setDateFrom('');
            setDateTo('');
          }}
        />

        <div className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-100">
                <tr>
                  <th className="py-3 px-4 font-semibold">Accession</th>
                  <th className="py-3 px-4 font-semibold">Study</th>
                  <th className="py-3 px-4 font-semibold">Current Transfer Syntax</th>
                  <th className="py-3 px-4 font-semibold text-right">Raw → Compressed</th>
                  <th className="py-3 px-4 font-semibold text-right">Transcode Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredCompressionOrders.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-slate-400">
                      No radiology studies match the current search or filter.
                    </td>
                  </tr>
                ) : (
                  <PaginatedTableRows
                    items={filteredCompressionOrders}
                    colSpan={5}
                    renderRow={(o) => (
                    <tr key={o.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-mono font-bold text-slate-900">{o.accessionNumber}</td>
                      <td className="py-3 px-4 font-medium text-slate-800">
                        {o.modality} · {o.examName}
                      </td>
                      <td className="py-3 px-4 font-mono text-emerald-700 font-semibold">
                        {o.compressionSyntax || 'JPEG-LS Lossless'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                        {o.rawSizeMb && o.compressedSizeMb
                          ? `${o.rawSizeMb.toFixed(1)} MB → ${o.compressedSizeMb.toFixed(1)} MB`
                          : 'No study uploaded'}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <RowAction
                          variant="primary"
                          onClick={() => compressStudyLossless(o.id, selectedSyntax)}
                          icon={<Minimize className="w-3 h-3" />}
                        >
                          Apply {selectedSyntax.split(' ')[0]}
                        </RowAction>
                      </td>
                    </tr>
                    )}
                  />
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  if (menu === 'pacs_devices') {
    const HARDWARE_PRESETS: Array<{
      label: string;
      name: string;
      manufacturer: string;
      model: string;
      modality: RadiologyModality;
      aeTitle: string;
      port: string;
    }> = [
      {
        label: 'Siemens CT',
        name: 'Facility CT Scanner',
        manufacturer: 'Siemens Healthineers',
        model: 'SOMATOM go.Top 128',
        modality: 'CT',
        aeTitle: 'CT_SIEMENS_02',
        port: '104'
      },
      {
        label: 'GE 1.5T MRI',
        name: 'Facility MRI Suite',
        manufacturer: 'GE HealthCare',
        model: 'SIGNA Explorer 1.5T',
        modality: 'MR',
        aeTitle: 'MR_GE_15T',
        port: '104'
      },
      {
        label: 'Philips Digital X-Ray',
        name: 'Digital Radiography Room',
        manufacturer: 'Philips',
        model: 'DigitalDiagnost C90',
        modality: 'DX',
        aeTitle: 'DX_PHILIPS_02',
        port: '11112'
      },
      {
        label: 'Mindray Ultrasound',
        name: 'Doppler Ultrasound Cart',
        manufacturer: 'Mindray',
        model: 'Resona I9',
        modality: 'US',
        aeTitle: 'US_MINDRAY_02',
        port: '4006'
      },
      {
        label: 'Hologic Mammo',
        name: '3D Mammography Unit',
        manufacturer: 'Hologic',
        model: 'Selenia Dimensions',
        modality: 'MG',
        aeTitle: 'MG_HOLOGIC_01',
        port: '104'
      },
      {
        label: 'Shimadzu Fluoro',
        name: 'C-Arm Fluoroscopy',
        manufacturer: 'Shimadzu',
        model: 'Sonialvision G4',
        modality: 'RF',
        aeTitle: 'RF_SHIMADZU_01',
        port: '104'
      }
    ];

    const targetOrderId = ingestTargetOrderId || tenantOrders[0]?.id || '';

    return (
      <div className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              Facility Radiological Machines, AE Titles &amp; Modality Worklist (MWL)
            </h2>
            <p className="text-xs text-slate-500">
              Pair CT, MRI, X-Ray, Ultrasound, and Mammography machines directly to the PACS SCP &amp; DICOM Viewer.
            </p>
          </div>
          <button
            onClick={() => setShowPairWizard((v) => !v)}
            className="px-4 py-2 rounded-xl bg-[#2589FF] hover:bg-blue-600 text-white text-xs font-bold flex items-center gap-1.5 self-start"
          >
            <Plus className="w-4 h-4" /> {showPairWizard ? 'Close Pairing Form' : 'Pair Radiological Machine'}
          </button>
        </div>

        {/* PACS Receiver / DICOM SCP Configuration Card */}
        <div className="bg-slate-900 text-white rounded-2xl p-4 sm:p-5 grid grid-cols-1 md:grid-cols-4 gap-4 text-xs">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-teal-500/20 text-teal-300 flex items-center justify-center shrink-0">
              <Server className="w-5 h-5" />
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-wider text-slate-400">Local PACS AE Title (SCP)</div>
              <div className="font-mono font-bold text-teal-300 text-sm mt-0.5">TEAP_PACS_SCP</div>
              <div className="text-[11px] text-slate-400">Enter on scanner C-STORE / MWL config</div>
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-wider text-slate-400">DICOM TCP Port &amp; Transfer</div>
            <div className="font-mono font-bold text-white text-sm mt-0.5">Port 4242 · TLS Optional</div>
            <div className="text-[11px] text-slate-400">Implicit VR Little Endian / JPEG-LS</div>
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-wider text-slate-400">STOW-RS / Orthanc Endpoint</div>
            <div className="font-mono font-bold text-sky-300 text-xs mt-1 truncate">{settings.orthancEndpoint}</div>
            <div className="text-[11px] text-slate-400">Direct browser &amp; edge-router ingest</div>
          </div>
          <div className="flex flex-col justify-between">
            <div className="text-[10px] uppercase tracking-wider text-slate-400">Active Study Ingest Target</div>
            <select
              value={targetOrderId}
              onChange={(e) => setIngestTargetOrderId(e.target.value)}
              className="mt-1 bg-slate-800 border border-slate-700 rounded-lg px-2.5 py-1.5 text-[11px] text-slate-100"
            >
              {tenantOrders.length === 0 ? (
                <option value="">No imaging studies in queue</option>
              ) : (
                tenantOrders.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.accessionNumber} · {o.modality} ({o.examName})
                  </option>
                ))
              )}
            </select>
          </div>
        </div>

        {/* Pair New Machine Form */}
        {showPairWizard && (
          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Register New Facility Imaging Equipment</h3>
                <p className="text-[11px] text-slate-500">
                  Select a scanner preset or enter custom DICOM AE Title &amp; LAN IP details to enable C-STORE + MWL.
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {HARDWARE_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setNewMachineName(preset.name);
                      setNewManufacturer(preset.manufacturer);
                      setNewModel(preset.model);
                      setNewModality(preset.modality);
                      setNewAeTitle(preset.aeTitle);
                      setNewPort(preset.port);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-sky-50 text-slate-700 hover:text-[#2589FF] font-semibold text-[11px]"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Device Display Name</label>
                <input
                  value={newMachineName}
                  onChange={(e) => setNewMachineName(e.target.value)}
                  placeholder="e.g. Emergency CT Bay 2"
                  className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Manufacturer</label>
                <input
                  value={newManufacturer}
                  onChange={(e) => setNewManufacturer(e.target.value)}
                  className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Scanner Model</label>
                <input
                  value={newModel}
                  onChange={(e) => setNewModel(e.target.value)}
                  className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Modality</label>
                <select
                  value={newModality}
                  onChange={(e) => setNewModality(e.target.value as RadiologyModality)}
                  className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs bg-white"
                >
                  <option value="CT">CT — Computed Tomography</option>
                  <option value="MR">MR — Magnetic Resonance</option>
                  <option value="DX">DX — Digital Radiography</option>
                  <option value="US">US — Ultrasound</option>
                  <option value="MG">MG — Mammography</option>
                  <option value="RF">RF — Fluoroscopy</option>
                  <option value="DXA">DXA — Bone Densitometry</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">DICOM AE Title</label>
                <input
                  value={newAeTitle}
                  onChange={(e) => setNewAeTitle(e.target.value.toUpperCase())}
                  className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Machine IP Address</label>
                <input
                  value={newIp}
                  onChange={(e) => setNewIp(e.target.value)}
                  className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">DICOM Port</label>
                <input
                  type="number"
                  value={newPort}
                  onChange={(e) => setNewPort(e.target.value)}
                  className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Room / Bay Location</label>
                <input
                  value={newRoom}
                  onChange={(e) => setNewRoom(e.target.value)}
                  className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={newMwlEnabled}
                  onChange={(e) => setNewMwlEnabled(e.target.checked)}
                  className="accent-[#2589FF] w-4 h-4"
                />
                Enable Automated Modality Worklist (DICOM C-FIND MWL)
              </label>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowPairWizard(false)}
                  className="px-3.5 py-2 rounded-xl border border-slate-200 text-slate-600 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!newAeTitle.trim() || !newIp.trim()) {
                      pushToast('error', 'AE Title and IP address are required');
                      return;
                    }
                    const created = addModalityDevice({
                      name: newMachineName.trim() || `${newManufacturer} ${newModel}`,
                      manufacturer: newManufacturer.trim() || 'Generic DICOM',
                      model: newModel.trim() || 'DICOM Node',
                      modality: newModality,
                      branchId: currentTenant.branches[0]?.id || 'branch-1',
                      roomLocation: newRoom.trim() || 'Imaging Suite',
                      aeTitle: newAeTitle.trim().toUpperCase(),
                      ipAddress: newIp.trim(),
                      port: Number(newPort) || 104,
                      mwlEnabled: newMwlEnabled,
                      status: 'online',
                      utilizationPct: 0,
                      downtimeHoursMonth: 0,
                      lastMaintenanceDate: new Date().toISOString().split('T')[0],
                      nextMaintenanceDate: new Date(Date.now() + 90 * 86400000).toISOString().split('T')[0],
                      qaStatus: 'passed',
                      qaLastChecked: new Date().toISOString().split('T')[0]
                    });
                    runDicomEcho(created.id);
                    setShowPairWizard(false);
                  }}
                  className="px-4 py-2 rounded-xl bg-[#2589FF] hover:bg-blue-600 text-white font-bold flex items-center gap-1.5"
                >
                  <CheckCircle2 className="w-4 h-4" /> Pair &amp; Verify C-ECHO
                </button>
              </div>
            </div>
          </div>
        )}

        <TableSummaryCards
          cards={[
            {
              label: 'Total devices',
              value: modalities.length,
              hint: 'Paired radiological machines',
              tone: 'brand'
            },
            {
              label: 'Online',
              value: modalities.filter((m) => m.status === 'online').length,
              hint: 'Available for acquisition',
              tone: 'success'
            },
            {
              label: 'Maintenance',
              value: modalities.filter((m) => m.status === 'maintenance').length,
              hint: 'Under service',
              tone: 'warning'
            },
            {
              label: 'Offline',
              value: modalities.filter((m) => m.status === 'offline').length,
              hint: 'Not reachable on LAN',
              tone: 'danger'
            }
          ]}
        />

        {/* Connected Modalities Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {modalities.length === 0 ? (
            <div className="md:col-span-2 bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs text-slate-400">
              No radiological machines paired yet. Click Pair Radiological Machine to register a scanner.
            </div>
          ) : (
            modalities.map((m) => (
              <div key={m.id} className="bg-white rounded-2xl border border-slate-200/80 p-5 flex flex-col justify-between gap-4 text-xs">
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="px-2 py-0.5 rounded-md bg-slate-900 text-white font-mono text-[10px] font-bold">
                        {m.modality}
                      </span>
                      <span className="font-mono font-bold text-[#2589FF] text-sm">{m.aeTitle}</span>
                      <span className="font-bold text-slate-900 text-sm">· {m.model}</span>
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {m.manufacturer} · {m.roomLocation}
                    </div>
                    <div className="font-mono text-[11px] text-slate-500">
                      {m.ipAddress}:{m.port} · MWL: {m.mwlEnabled ? 'Active' : 'Off'}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Last C-ECHO:{' '}
                      <span className={m.lastEchoStatus === 'ok' ? 'text-emerald-700 font-semibold' : 'text-rose-600 font-semibold'}>
                        {m.lastEchoStatus.toUpperCase()}
                      </span>{' '}
                      {m.lastEchoAt ? `(${new Date(m.lastEchoAt).toLocaleTimeString()})` : ''}
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                      m.status === 'online'
                        ? 'bg-emerald-50 text-emerald-700'
                        : m.status === 'busy'
                        ? 'bg-amber-50 text-amber-700'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {m.status}
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100">
                  <button
                    onClick={() => runDicomEcho(m.id)}
                    className="px-3 py-1.5 rounded-xl bg-[#2589FF] hover:bg-blue-600 text-white font-bold flex items-center gap-1.5"
                  >
                    <Radio className="w-3.5 h-3.5" /> Verify PACS
                  </button>
                  <label className="px-3 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 font-semibold flex items-center gap-1.5 cursor-pointer">
                    <Upload className="w-3.5 h-3.5 text-[#2589FF]" />
                    <span>Push Images to PACS</span>
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      className="hidden"
                      onChange={async (e) => {
                        const files = Array.from(e.target.files || []);
                        e.target.value = '';
                        if (!files.length || !targetOrderId) return;
                        try {
                          const imgs = await Promise.all(
                            files.map(async (file) => {
                              const dataUrl = await readOriginalImageDataUrl(file);
                              const match = /^data:([^;]+);base64,(.+)$/s.exec(dataUrl);
                              if (!match) throw new Error('Unsupported image encoding.');
                              const uploaded = await uploadRadiologyImage({
                                originalName: file.name,
                                mimeType: match[1],
                                base64: match[2]
                              });
                              if (!uploaded.ok || !uploaded.url || !uploaded.id) {
                                throw new Error(
                                  uploaded.error || 'Diagnostic image upload failed.'
                                );
                              }
                              return {
                                url: uploaded.url,
                                fileId: uploaded.id,
                                sizeBytes: uploaded.sizeBytes,
                                description: file.name
                              };
                            })
                          );
                          importImagesToStudySeries(targetOrderId, {
                            seriesDescription: `${m.modality} Acquisition (${m.aeTitle})`,
                            sourceAeTitle: m.aeTitle,
                            images: imgs
                          });
                          openStudyInDicomViewer(targetOrderId, true);
                        } catch (err) {
                          pushToast(
                            'error',
                            err instanceof Error
                              ? err.message
                              : 'Failed to process selected diagnostic images'
                          );
                        }
                      }}
                    />
                  </label>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    );
  }

  // pacs_logs
  const logTerm = logSearch.trim().toLowerCase();
  const filteredPacsLogs = pacsLogs.filter((log) => {
    if (!isWithinDateRange(log.timestamp, dateFrom, dateTo)) return false;
    if (logStatusFilter !== 'all' && log.status !== logStatusFilter) return false;
    if (!logTerm) return true;
    return [log.protocol, log.sourceAe, log.targetAe, log.message, log.status, log.studyUid]
      .filter(Boolean)
      .some((value) => String(value).toLowerCase().includes(logTerm));
  });
  const successLogCount = pacsLogs.filter((log) => log.status === 'success').length;
  const warningLogCount = pacsLogs.filter((log) => log.status === 'warning').length;
  const errorLogCount = pacsLogs.filter((log) => log.status === 'error').length;
  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-bold text-slate-900">PACS, DICOM &amp; HL7/FHIR System Logs</h2>
        <p className="text-xs text-slate-500">Real-time audit stream for C-STORE, C-FIND, C-MOVE, Modality Worklist, HL7 ORM, and S3 replication.</p>
      </div>

      <TableSummaryCards
        cards={[
          {
            label: 'Total events',
            value: pacsLogs.length,
            hint: 'Captured telemetry entries',
            tone: 'brand'
          },
          {
            label: 'Success',
            value: successLogCount,
            hint: 'Completed without error',
            tone: 'success'
          },
          {
            label: 'Warning',
            value: warningLogCount,
            hint: 'Needs review',
            tone: 'warning'
          },
          {
            label: 'Error',
            value: errorLogCount,
            hint: 'Failed exchanges',
            tone: 'danger'
          }
        ]}
      />

      <TableToolbar
        search={logSearch}
        onSearchChange={setLogSearch}
        placeholder="Search protocol, AE title, message or study UID…"
        filters={[
          {
            key: 'status',
            label: 'Outcome',
            value: logStatusFilter,
            onChange: setLogStatusFilter,
            options: [
              { value: 'all', label: 'All outcomes' },
              { value: 'success', label: 'Success' },
              { value: 'warning', label: 'Warning' },
              { value: 'error', label: 'Error' }
            ]
          }
        ]}
        resultCount={filteredPacsLogs.length}
        resultLabel="log event"
        dateFrom={dateFrom}
        dateTo={dateTo}
        onDateFromChange={setDateFrom}
        onDateToChange={setDateTo}
        onClear={() => {
          setLogSearch('');
          setLogStatusFilter('all');
          setDateFrom('');
          setDateTo('');
        }}
      />

      <div className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 border-b border-slate-100">
              <tr>
                <th className="py-3 px-4 font-semibold">Timestamp</th>
                <th className="py-3 px-4 font-semibold">Protocol</th>
                <th className="py-3 px-4 font-semibold">Source → Target AE</th>
                <th className="py-3 px-4 font-semibold">Message</th>
                <th className="py-3 px-4 font-semibold text-right">Outcome</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredPacsLogs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-slate-400">
                    No DICOM / HL7 telemetry events match the current search or filter.
                  </td>
                </tr>
              ) : (
                <PaginatedTableRows
                  items={filteredPacsLogs}
                  colSpan={5}
                  renderRow={(l) => (
                  <tr key={l.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                      {new Date(l.timestamp).toLocaleString()}
                    </td>
                    <td className="py-2.5 px-4 font-mono font-bold text-[#2589FF] whitespace-nowrap">{l.protocol}</td>
                    <td className="py-2.5 px-4 font-mono text-[11px] text-slate-700 whitespace-nowrap">
                      {l.sourceAe} → {l.targetAe}
                    </td>
                    <td className="py-2.5 px-4 text-slate-700">{l.message}</td>
                    <td className="py-2.5 px-4 text-right font-semibold capitalize">
                      <span className={l.status === 'success' ? 'text-emerald-700' : 'text-amber-700'}>{l.status}</span>
                    </td>
                  </tr>
                  )}
                />
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};


