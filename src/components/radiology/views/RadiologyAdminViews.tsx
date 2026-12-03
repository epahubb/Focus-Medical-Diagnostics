import React, { useState, useEffect } from 'react';
import {
  Building2,
  Cpu,
  Users,
  UserCheck,
  GitBranch,
  Settings,
  Plus,
  CheckCircle2,
  Wrench,
  Radio,
  ShieldCheck,
  Save,
  Receipt,
  X
} from 'lucide-react';
import { RadiologyNavMenu } from '../../../types/radiology';
import { RadiologyModality } from '../../../types';
import { useApp } from '../../../context/AppContext';
import { useRadiology } from '../../../context/RadiologyContext';
import { buildModalityOptions } from '../../../config/radiologyModalities';
import { RadiologyOverviewDashboard } from './RadiologyOverviewDashboard';
import { BrandingSettingsView } from './BrandingSettingsView';
import { FacilityUserManagementView } from './FacilityUserManagementView';
import { RbacSettingsView } from './RbacSettingsView';
import { UnifiedProceduresPricingView } from '../../diagnostics/UnifiedProceduresPricingView';
import { StaffCompensationView } from '../../compensation/StaffCompensationView';
import { SystemMaintenanceView } from './SystemMaintenanceView';
import { WebsiteCallbackRequestsView } from './WebsiteCallbackRequestsView';
import { WebsiteContentAdminView } from '../../marketing/WebsiteContentAdminView';
import { AccountingView } from '../../finance/AccountingView';
import { ReferralsCommissionsView } from './ReferralsCommissionsView';
import { GatewayMessagesView } from './GatewayMessagesView';
import { FacilitySettingsView } from './FacilitySettingsView';
import { ReportLogsView } from './ReportLogsView';
import { ComplianceLicenseView } from './ComplianceLicenseView';
import { TableToolbar } from '../../common/TableToolbar';
import { TableSummaryCards } from '../../common/TableSummaryCards';
import { RowAction } from '../../common/RowAction';
import { SuperAdminDeleteButton } from '../../common/SuperAdminDeleteButton';
import { FinanceOperationsViews } from './FinanceOperationsViews';
import { RadFinanceViews } from './RadFinanceViews';
import { roleHasPermission } from '../../../config/rbacCatalog';

interface Props {
  menu: RadiologyNavMenu;
}

export const RadiologyAdminViews: React.FC<Props> = ({ menu }) => {
  const { currentTenant, currentUser, authenticatedUser, availableUsers, radiologyOrders, patients } = useApp();
  const activeUser = authenticatedUser || currentUser;
  const canCollectPayments = roleHasPermission(
    activeUser.role,
    'finance.payment.record',
    currentTenant.rolePermissions
  );
  const canViewPendingPayments = roleHasPermission(
    activeUser.role,
    'finance.payment.pending.view',
    currentTenant.rolePermissions
  );
  const canViewReceipts = roleHasPermission(
    activeUser.role,
    'finance.receipt.view',
    currentTenant.rolePermissions
  );
  const {
    departments,
    addDepartment,
    deleteDepartment,
    modalities,
    addModalityDevice,
    updateModalityStatus,
    deleteModalityDevice,
    assignStudyToRadiologist,
    runDicomEcho,
    recordEquipmentQa,
    workflows,
    toggleWorkflowRule,
    settings,
    updateSettings,
    examCatalogue,
    setActiveMenu
  } = useRadiology();

  const modalityOptions = buildModalityOptions(currentTenant.radiologyModalities);

  // Department Modal State
  const [showDeptForm, setShowDeptForm] = useState(false);
  const [deptName, setDeptName] = useState('');
  const [deptCode, setDeptCode] = useState('');
  const [deptHead, setDeptHead] = useState('');
  const [deptHours, setDeptHours] = useState('08:00 – 18:00 Daily');
  const [deptTat, setDeptTat] = useState(4);
  const [deptModalities, setDeptModalities] = useState<RadiologyModality[]>(['DX', 'US']);

  // Modality Device Modal State
  const [showDeviceForm, setShowDeviceForm] = useState(false);
  const [devName, setDevName] = useState('');
  const [devManufacturer, setDevManufacturer] = useState('Siemens Healthineers');
  const [devModel, setDevModel] = useState('');
  const [devModality, setDevModality] = useState<RadiologyModality>('DX');
  const [devRoom, setDevRoom] = useState('Imaging Suite 3');
  const [devAeTitle, setDevAeTitle] = useState('TEAP_MOD_01');
  const [devIp, setDevIp] = useState('10.42.10.75');
  const [devPort, setDevPort] = useState(104);
  const [modalitySearch, setModalitySearch] = useState('');
  const [modalityStatusFilter, setModalityStatusFilter] = useState('all');

  // Local settings draft
  const [settingsDraft, setSettingsDraft] = useState(settings);

  useEffect(() => {
    setSettingsDraft(settings);
  }, [settings]);

  if (menu === 'admin_dashboard') {
    return (
      <RadiologyOverviewDashboard
        title="Radiology Admin Portal"
        subtitle="Manage radiology departments, imaging modalities, clinical staff permissions, and automated RIS–PACS workflows."
      />
    );
  }

  if (menu === 'admin_departments') {
    return (
      <div className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Radiology Departments &amp; Imaging Units</h2>
            <p className="text-xs text-slate-500">Multi-branch clinical sub-departments, operating schedules, and reporting TAT SLAs.</p>
          </div>
          <button
            onClick={() => setShowDeptForm(!showDeptForm)}
            className="px-4 py-2 bg-[#2589FF] hover:bg-blue-600 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 self-start"
          >
            <Plus className="w-3.5 h-3.5" /> Add Department
          </button>
        </div>

        {showDeptForm && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!deptName.trim()) return;
              addDepartment({
                name: deptName,
                code: deptCode || `RAD-${departments.length + 1}`,
                headOfDepartment: deptHead || currentTenant.adminName || activeUser.name || 'Head of Radiology',
                branchId: currentTenant.activeBranchId,
                modalitiesSupported: deptModalities.length > 0 ? deptModalities : ['DX'],
                operatingHours: deptHours,
                tatSlaHours: deptTat,
                status: 'active'
              });
              setDeptName('');
              setDeptCode('');
              setDeptHead('');
              setShowDeptForm(false);
            }}
            className="bg-white rounded-2xl border border-slate-200/80 p-5 grid grid-cols-1 sm:grid-cols-5 gap-3 text-xs"
          >
            <input
              required
              placeholder="Department Name"
              value={deptName}
              onChange={(e) => setDeptName(e.target.value)}
              className="border border-slate-200 rounded-xl px-3 py-2"
            />
            <input
              placeholder="Dept Code (e.g. RAD-MSK)"
              value={deptCode}
              onChange={(e) => setDeptCode(e.target.value)}
              className="border border-slate-200 rounded-xl px-3 py-2"
            />
            <input
              placeholder="Head of Department"
              value={deptHead}
              onChange={(e) => setDeptHead(e.target.value)}
              className="border border-slate-200 rounded-xl px-3 py-2"
            />
            <input
              placeholder="Hours (e.g. 08:00 - 18:00)"
              value={deptHours}
              onChange={(e) => setDeptHours(e.target.value)}
              className="border border-slate-200 rounded-xl px-3 py-2"
            />
            <div className="sm:col-span-5 flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
              <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                Modalities supported
              </span>
              {modalityOptions.map((option) => (
                <label key={option.code} className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={deptModalities.includes(option.code as RadiologyModality)}
                    onChange={(event) =>
                      setDeptModalities((previous) =>
                        event.target.checked
                          ? [...previous, option.code as RadiologyModality]
                          : previous.filter((item) => item !== option.code)
                      )
                    }
                    className="accent-[#2589FF]"
                  />
                  {option.code}
                </label>
              ))}
            </div>
            <div className="flex gap-2">
              <input
                type="number"
                min={1}
                value={deptTat}
                onChange={(e) => setDeptTat(Number(e.target.value))}
                className="w-20 border border-slate-200 rounded-xl px-2.5 py-2"
                title="TAT SLA Hours"
              />
              <button type="submit" className="flex-1 bg-[#2589FF] text-white rounded-xl font-bold px-3 py-2">
                Save
              </button>
            </div>
          </form>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {departments.length === 0 ? (
            <div className="md:col-span-2 bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs text-slate-400">
              No radiology departments configured yet for {currentTenant.name}. Click Add Department to create one.
            </div>
          ) : (
            departments.map((d) => {
            const branch = currentTenant.branches.find((b) => b.id === d.branchId);
            return (
              <div key={d.id} className="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-sky-50 text-[#2589FF] flex items-center justify-center shrink-0">
                      <Building2 className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="text-sm font-bold text-slate-900">{d.name}</div>
                      <div className="text-[11px] text-slate-500">
                        <span className="font-mono">{d.code}</span> · {branch?.name || 'Main Branch'}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-semibold text-emerald-700 capitalize">{d.status}</span>
                    <SuperAdminDeleteButton
                      onClick={() => {
                        if (window.confirm(`Remove department ${d.name} (${d.code})?`)) {
                          deleteDepartment(d.id);
                        }
                      }}
                    />
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 text-xs">
                  <div>
                    <div className="text-[11px] text-slate-400">Clinical Lead</div>
                    <div className="font-semibold text-slate-800 truncate">{d.headOfDepartment}</div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-400">Operating Hours</div>
                    <div className="font-medium text-slate-700">{d.operatingHours}</div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-400">Modalities &amp; SLA</div>
                    <div className="font-mono text-slate-800 font-semibold">
                      {d.modalitiesSupported.join('/')} · {d.tatSlaHours}h
                    </div>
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

  if (menu === 'admin_modalities') {
    const filteredModalities = modalities.filter((modality) => {
      if (modalityStatusFilter !== 'all' && modality.status !== modalityStatusFilter) return false;
      const term = modalitySearch.trim().toLowerCase();
      if (!term) return true;
      return [
        modality.name,
        modality.modality,
        modality.manufacturer,
        modality.model,
        modality.roomLocation,
        modality.aeTitle,
        modality.ipAddress,
        modality.status,
        modality.qaStatus
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(term);
    });
    return (
      <div className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Imaging Modalities &amp; Equipment Management</h2>
            <p className="text-xs text-slate-500">
              Ultrasound, X-Ray, DR, CT, MRI, Mammography, Fluoroscopy &amp; DEXA status, MWL binding, downtime &amp; QA logs.
            </p>
          </div>
          <button
            onClick={() => setShowDeviceForm(!showDeviceForm)}
            className="px-4 py-2 bg-[#2589FF] hover:bg-blue-600 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 self-start"
          >
            <Plus className="w-3.5 h-3.5" /> Register Modality
          </button>
        </div>

        {showDeviceForm && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!devName.trim()) return;
              addModalityDevice({
                name: devName,
                manufacturer: devManufacturer,
                model: devModel || devName,
                modality: devModality,
                branchId: currentTenant.branches[0]?.id || currentTenant.activeBranchId || 'main-branch',
                roomLocation: devRoom,
                aeTitle: devAeTitle.toUpperCase(),
                ipAddress: devIp,
                port: devPort,
                mwlEnabled: true,
                status: 'online',
                utilizationPct: 50,
                downtimeHoursMonth: 0,
                lastMaintenanceDate: new Date().toISOString().split('T')[0],
                nextMaintenanceDate: '2027-02-15',
                qaStatus: 'passed',
                qaLastChecked: new Date().toISOString().split('T')[0]
              });
              setDevName('');
              setShowDeviceForm(false);
            }}
            className="fixed left-1/2 top-8 z-50 max-h-[88vh] w-[min(94vw,780px)] -translate-x-1/2 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs"
          >
            <div className="sm:col-span-3 lg:col-span-6 flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Register modality</h3>
                <p className="text-[11px] text-slate-500">Add a DICOM device to the facility worklist.</p>
              </div>
              <button
                type="button"
                onClick={() => setShowDeviceForm(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Close modality form"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <input
              required
              placeholder="Equipment Name"
              value={devName}
              onChange={(e) => setDevName(e.target.value)}
              className="border border-slate-200 rounded-xl px-3 py-2 sm:col-span-2"
            />
            <select
              value={devModality}
              onChange={(e) => setDevModality(e.target.value as RadiologyModality)}
              className="border border-slate-200 rounded-xl px-3 py-2"
            >
              {modalityOptions.map((option) => (
                <option key={option.code} value={option.code}>
                  {option.name}
                </option>
              ))}
            </select>
            <input
              placeholder="AE Title (e.g. TEAP_CT_02)"
              value={devAeTitle}
              onChange={(e) => setDevAeTitle(e.target.value)}
              className="border border-slate-200 rounded-xl px-3 py-2 font-mono"
            />
            <input
              placeholder="IP Address"
              value={devIp}
              onChange={(e) => setDevIp(e.target.value)}
              className="border border-slate-200 rounded-xl px-3 py-2 font-mono"
            />
            <input
              type="number"
              min={1}
              max={65535}
              placeholder="DICOM Port"
              value={devPort}
              onChange={(e) => setDevPort(Number(e.target.value))}
              className="border border-slate-200 rounded-xl px-3 py-2 font-mono"
            />
            <input
              placeholder="Room / location"
              value={devRoom}
              onChange={(e) => setDevRoom(e.target.value)}
              className="border border-slate-200 rounded-xl px-3 py-2"
            />
            <button type="submit" className="bg-[#2589FF] text-white rounded-xl font-bold px-3 py-2">
              Save Node
            </button>
          </form>
        )}

        <TableSummaryCards
          cards={[
            { label: 'Registered devices', value: modalities.length, hint: 'Imaging equipment nodes', tone: 'brand' },
            {
              label: 'Online',
              value: modalities.filter((device) => device.status === 'online' || device.status === 'busy').length,
              hint: 'Available for scanning',
              tone: 'success'
            },
            {
              label: 'Maintenance',
              value: modalities.filter((device) => device.status === 'maintenance').length,
              hint: 'Planned service activity',
              tone: 'warning'
            },
            {
              label: 'Offline',
              value: modalities.filter((device) => device.status === 'offline').length,
              hint: 'Requires engineering attention',
              tone: modalities.some((device) => device.status === 'offline') ? 'danger' : 'neutral'
            }
          ]}
        />

        <TableToolbar
          search={modalitySearch}
          onSearchChange={setModalitySearch}
          placeholder="Search modality, device, AE title, IP address or room…"
          resultCount={filteredModalities.length}
          resultLabel="device"
          onClear={() => {
            setModalitySearch('');
            setModalityStatusFilter('all');
          }}
          filters={[
            {
              key: 'status',
              label: 'Filter by device status',
              value: modalityStatusFilter,
              onChange: setModalityStatusFilter,
              options: [
                { value: 'all', label: 'All statuses' },
                { value: 'online', label: 'Online' },
                { value: 'busy', label: 'Scanning' },
                { value: 'maintenance', label: 'Maintenance' },
                { value: 'offline', label: 'Offline' }
              ]
            }
          ]}
        />

        <div className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-100">
                <tr>
                  <th className="py-3 px-4 font-semibold">Modality &amp; Room</th>
                  <th className="py-3 px-4 font-semibold">DICOM AE / Endpoint</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                  <th className="py-3 px-4 font-semibold">Utilisation / Downtime</th>
                  <th className="py-3 px-4 font-semibold">QA &amp; Maintenance</th>
                  <th className="py-3 px-4 font-semibold text-right">Controls</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredModalities.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-slate-400">
                      {modalities.length === 0
                        ? 'No imaging modality nodes registered yet for this facility.'
                        : 'No devices match the current search or filters.'}
                    </td>
                  </tr>
                ) : (
                  filteredModalities.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4">
                      <div className="font-bold text-slate-900">
                        <span className="font-mono text-[#2589FF] mr-1.5">{m.modality}</span>
                        {m.name}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {m.manufacturer} · {m.roomLocation}
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono text-[11px]">
                      <div className="font-semibold text-slate-800">{m.aeTitle}</div>
                      <div className="text-slate-400">
                        {m.ipAddress}:{m.port} · MWL {m.mwlEnabled ? 'ON' : 'OFF'}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <select
                        value={m.status}
                        onChange={(e) => updateModalityStatus(m.id, e.target.value as any)}
                        className={`text-[11px] font-semibold rounded-lg border px-2 py-1 ${
                          m.status === 'online'
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                            : m.status === 'busy'
                            ? 'border-sky-200 bg-sky-50 text-sky-700'
                            : 'border-amber-200 bg-amber-50 text-amber-700'
                        }`}
                      >
                        <option value="online">Online</option>
                        <option value="busy">Scanning</option>
                        <option value="maintenance">Maintenance</option>
                        <option value="offline">Offline</option>
                      </select>
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums">
                      <div className="font-semibold text-slate-800">{m.utilizationPct}% load</div>
                      <div className="text-[11px] text-slate-400">{m.downtimeHoursMonth}h downtime/mo</div>
                    </td>
                    <td className="py-3 px-4 text-[11px]">
                      <div className={m.qaStatus === 'passed' ? 'text-emerald-700 font-semibold' : 'text-amber-700 font-semibold'}>
                        QA: {m.qaStatus.replace('_', ' ')} ({m.qaLastChecked})
                      </div>
                      <div className="text-slate-400">Next PM: {m.nextMaintenanceDate}</div>
                    </td>
                    <td className="py-3 px-4 text-right space-x-1.5 whitespace-nowrap">
                      <RowAction
                        icon={<Radio className="h-3 w-3" />}
                        onClick={() => runDicomEcho(m.id)}
                      >
                        Test PACS
                      </RowAction>
                      <RowAction
                        variant="success"
                        icon={<Wrench className="h-3 w-3" />}
                        onClick={() => recordEquipmentQa(m.id, 'passed')}
                      >
                        Log QA pass
                      </RowAction>
                      <SuperAdminDeleteButton
                        onClick={() => {
                          if (
                            window.confirm(
                              `Remove ${m.modality} ${m.name} (${m.aeTitle}) from this facility?`
                            )
                          ) {
                            deleteModalityDevice(m.id);
                          }
                        }}
                      />
                    </td>
                  </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  if (menu === 'admin_study_assignment') {
    const canAssign = roleHasPermission(
      activeUser.role,
      'radiology.study.assign',
      currentTenant.rolePermissions
    );
    const candidates = availableUsers
      .filter(
        (user) =>
          user.tenantId === currentTenant.id &&
          user.status !== 'suspended' &&
          (user.role === 'radiologist' || user.role === 'org_admin')
      )
      .sort((a, b) => a.name.localeCompare(b.name));
    const assignmentOrders = radiologyOrders
      .filter((order) => order.tenantId === currentTenant.id && order.status !== 'verified')
      .sort((a, b) => {
        const priority = { stat: 0, urgent: 1, routine: 2 };
        return (
          priority[a.priority] - priority[b.priority] ||
          new Date(a.scheduledDate).getTime() - new Date(b.scheduledDate).getTime()
        );
      });

    return (
      <div className="space-y-5">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
            <UserCheck className="h-5 w-5 text-[#2589FF]" /> Radiologist Assignment
          </h2>
          <p className="text-xs text-slate-500">
            Assign or reassign studies to reporting radiologists. This control is restricted to
            administrators with the study-assignment permission.
          </p>
        </div>

        {!canAssign && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-semibold text-amber-900">
            Your role does not include radiology study assignment.
          </div>
        )}

        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] text-left text-xs">
              <thead className="border-b border-slate-100 bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Accession</th>
                  <th className="px-4 py-3 font-semibold">Patient / Examination</th>
                  <th className="px-4 py-3 font-semibold">Priority</th>
                  <th className="px-4 py-3 font-semibold">Workflow</th>
                  <th className="px-4 py-3 font-semibold">Assigned Radiologist</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {assignmentOrders.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-slate-400">
                      No active studies require radiologist assignment.
                    </td>
                  </tr>
                ) : (
                  assignmentOrders.map((order) => {
                    const patient = patients.find((item) => item.id === order.patientId);
                    return (
                      <tr key={order.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3">
                          <div className="font-mono font-bold text-slate-900">
                            {order.accessionNumber}
                          </div>
                          <div className="text-[10px] text-slate-500">
                            {new Date(order.scheduledDate).toLocaleString()}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-800">{order.examName}</div>
                          <div className="text-[10px] text-slate-500">
                            {patient ? `${patient.firstName} ${patient.lastName}` : 'Patient'} ·{' '}
                            {patient?.mrn}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[9px] font-bold uppercase ${
                              order.priority === 'stat'
                                ? 'border-rose-200 bg-rose-50 text-rose-700'
                                : order.priority === 'urgent'
                                ? 'border-amber-200 bg-amber-50 text-amber-800'
                                : 'border-slate-200 bg-slate-100 text-slate-600'
                            }`}
                          >
                            {order.priority}
                          </span>
                        </td>
                        <td className="px-4 py-3 capitalize text-slate-600">
                          {order.status.replace('_', ' ')}
                        </td>
                        <td className="px-4 py-3">
                          <select
                            value={order.assignedRadiologist || ''}
                            disabled={!canAssign}
                            onChange={(event) => {
                              const name = event.target.value;
                              const clinician = candidates.find((item) => item.name === name);
                              assignStudyToRadiologist(order.id, name, clinician?.id);
                            }}
                            aria-label={`Assign radiologist for ${order.accessionNumber}`}
                            className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-800 disabled:opacity-50"
                          >
                            <option value="">Unassigned</option>
                            {candidates.map((candidate) => (
                              <option key={candidate.id} value={candidate.name}>
                                {candidate.name}
                              </option>
                            ))}
                          </select>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  if (menu === 'admin_users') {
    return <FacilityUserManagementView />;
  }

  if (menu === 'admin_workflows') {
    return (
      <div className="space-y-5">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Automated RIS–PACS Routing &amp; SLA Workflows</h2>
          <p className="text-xs text-slate-500">
            Configure automatic DICOM C-STORE routing, STAT study escalation, radiologist auto-assignment, and critical alert SMS triggers.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {workflows.length === 0 ? (
            <div className="md:col-span-2 bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs text-slate-400">
              No automated routing rules configured for this facility.
            </div>
          ) : (
            workflows.map((wf) => (
              <div key={wf.id} className="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-sky-50 text-[#2589FF] flex items-center justify-center">
                      <GitBranch className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="text-sm font-bold text-slate-900">{wf.name}</div>
                      <div className="text-[11px] font-mono text-slate-500">
                        Modality: {wf.modality} · Trigger: {wf.priorityTrigger.toUpperCase()} · SLA: {wf.slaMinutes}m
                      </div>
                    </div>
                  </div>
                  <button
                    onClick={() => toggleWorkflowRule(wf.id)}
                    className={`px-3 py-1 rounded-lg text-[11px] font-bold ${
                      wf.enabled ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    {wf.enabled ? 'Enabled' : 'Paused'}
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-100 text-xs">
                  <div>
                    <span className="text-slate-400 text-[11px] block">Auto-Assign To</span>
                    <span className="font-semibold text-slate-800">{wf.autoAssignRadiologist}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 text-[11px] block">PACS Destination AE</span>
                    <span className="font-mono font-semibold text-slate-800">{wf.autoRouteAeTitle}</span>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    );
  }

  if (menu === 'admin_branding') {
    return <BrandingSettingsView />;
  }

  if (menu === 'admin_rbac') {
    return <RbacSettingsView />;
  }

  if (menu === 'admin_procedures') {
    return <UnifiedProceduresPricingView />;
  }
  if (menu === 'admin_staff_compensation') {
    return <StaffCompensationView />;
  }
  if (menu === 'admin_website') {
    return <WebsiteContentAdminView />;
  }
  if (menu === 'admin_website_requests') {
    return <WebsiteCallbackRequestsView />;
  }
  if (menu === 'admin_maintenance') {
    return <SystemMaintenanceView />;
  }
  if (menu === 'admin_accounting') {
    return <AccountingView />;
  }

  if (menu === 'admin_referrals') {
    return <ReferralsCommissionsView />;
  }

  if (menu === 'admin_messages') {
    return <GatewayMessagesView />;
  }

  if (menu === 'admin_report_logs') {
    return <ReportLogsView />;
  }

  if (menu === 'admin_facility') {
    return <FacilitySettingsView />;
  }

  if (menu === 'cash_pending') {
    if (!canViewPendingPayments || !canCollectPayments) {
      return (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-xs font-semibold text-rose-800">
          You do not have permission to view pending payments. Ask the Facility Administrator to grant
          “View pending payments” and “Record payments”.
        </div>
      );
    }
    return <FinanceOperationsViews menu="cash_pending" />;
  }

  if (menu === 'fin_payments') {
    if (!canViewReceipts) {
      return (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-xs font-semibold text-rose-800">
          You do not have permission to view payments and receipts. Ask the Facility Administrator to grant
          “View payments and receipts”.
        </div>
      );
    }
    return <RadFinanceViews menu="fin_payments" />;
  }

  if (menu === 'admin_compliance') {
    return <ComplianceLicenseView />;
  }

  // admin_settings: Imaging Catalogue Pricing + Orthanc / OHIF / HL7 FHIR / S3 Settings
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Radiology Settings, Interoperability &amp; Exam Catalogue</h2>
          <p className="text-xs text-slate-500">
            Configure Orthanc PACS, OHIF Viewer, HL7/FHIR exchange, lossless transfer syntax, and imaging pricing catalogue.
          </p>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-4">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Settings className="w-4 h-4 text-[#2589FF]" /> Essential Infrastructure Integrations
          </h3>
          <button
            onClick={() => updateSettings(settingsDraft)}
            className="px-4 py-1.5 bg-[#2589FF] hover:bg-blue-600 text-white rounded-xl text-xs font-bold flex items-center gap-1.5"
          >
            <Save className="w-3.5 h-3.5" /> Save Settings
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Orthanc PACS Server Endpoint</label>
            <input
              value={settingsDraft.orthancEndpoint}
              onChange={(e) => setSettingsDraft({ ...settingsDraft, orthancEndpoint: e.target.value })}
              className="w-full border border-slate-200 rounded-xl px-3 py-2 font-mono"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">OHIF Zero-Footprint Viewer URL</label>
            <input
              value={settingsDraft.ohifViewerUrl}
              onChange={(e) => setSettingsDraft({ ...settingsDraft, ohifViewerUrl: e.target.value })}
              className="w-full border border-slate-200 rounded-xl px-3 py-2 font-mono"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">HL7 / FHIR R4 DiagnosticReport Gateway</label>
            <input
              value={settingsDraft.hl7FhirGateway}
              onChange={(e) => setSettingsDraft({ ...settingsDraft, hl7FhirGateway: e.target.value })}
              className="w-full border border-slate-200 rounded-xl px-3 py-2 font-mono"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">S3-Compatible Encrypted Archive Bucket</label>
            <input
              value={settingsDraft.s3ArchiveBucket}
              onChange={(e) => setSettingsDraft({ ...settingsDraft, s3ArchiveBucket: e.target.value })}
              className="w-full border border-slate-200 rounded-xl px-3 py-2 font-mono"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Default DICOM Lossless Compression (GDCM/DCMTK)</label>
            <select
              value={settingsDraft.defaultCompressionLabel}
              onChange={(e) =>
                setSettingsDraft({
                  ...settingsDraft,
                  defaultCompressionLabel: e.target.value as any,
                  defaultTransferSyntax:
                    e.target.value === 'JPEG 2000 Lossless'
                      ? '1.2.840.10008.1.2.4.90'
                      : e.target.value === 'RLE Lossless'
                      ? '1.2.840.10008.1.2.5'
                      : '1.2.840.10008.1.2.4.80'
                })
              }
              className="w-full border border-slate-200 rounded-xl px-3 py-2"
            >
              <option value="JPEG-LS Lossless">JPEG-LS Lossless (1.2.840.10008.1.2.4.80)</option>
              <option value="JPEG 2000 Lossless">JPEG 2000 Lossless (1.2.840.10008.1.2.4.90)</option>
              <option value="RLE Lossless">RLE Lossless (1.2.840.10008.1.2.5)</option>
            </select>
          </div>
          <div className="flex flex-col justify-center gap-2 pt-2">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={settingsDraft.autoPushMwlOnSchedule}
                onChange={(e) => setSettingsDraft({ ...settingsDraft, autoPushMwlOnSchedule: e.target.checked })}
                className="accent-[#2589FF]"
              />
              <span className="font-medium text-slate-700">Auto-publish DICOM Modality Worklist (MWL) on scheduling</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={settingsDraft.allowInterBranchImageAccess}
                onChange={(e) => setSettingsDraft({ ...settingsDraft, allowInterBranchImageAccess: e.target.checked })}
                className="accent-[#2589FF]"
              />
              <span className="font-medium text-slate-700">Enable authorised inter-branch PACS image retrieval</span>
            </label>
          </div>
        </div>
      </div>

      {/* Catalogue editing lives in the dedicated Procedures & Pricing workspace. */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200/80 bg-white p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-sm font-bold text-slate-900">Imaging Examination Catalogue &amp; Pricing</h3>
          <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
            {examCatalogue.length} examination{examCatalogue.length === 1 ? '' : 's'} configured. Edit codes, preparation
            instructions, insurance tariffs and NHIS cover in the dedicated Procedures &amp; Pricing workspace.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setActiveMenu('admin_procedures')}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#2589FF] px-4 py-2 text-xs font-bold text-white hover:bg-blue-600"
        >
          <Receipt className="h-3.5 w-3.5" /> Manage Procedures &amp; Pricing
        </button>
      </div>
    </div>
  );
};
