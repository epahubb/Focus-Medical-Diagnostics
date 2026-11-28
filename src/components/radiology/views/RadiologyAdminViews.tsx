import React, { useState, useEffect } from 'react';
import {
  Building2,
  Cpu,
  Users,
  GitBranch,
  Settings,
  Plus,
  CheckCircle2,
  Wrench,
  Radio,
  ShieldCheck,
  Save
} from 'lucide-react';
import { RadiologyNavMenu } from '../../../types/radiology';
import { RadiologyModality } from '../../../types';
import { useApp } from '../../../context/AppContext';
import { useRadiology } from '../../../context/RadiologyContext';
import { RadiologyOverviewDashboard } from './RadiologyOverviewDashboard';
import { BrandingSettingsView } from './BrandingSettingsView';

interface Props {
  menu: RadiologyNavMenu;
}

export const RadiologyAdminViews: React.FC<Props> = ({ menu }) => {
  const { currentTenant, currentUser, authenticatedUser } = useApp();
  const activeUser = authenticatedUser || currentUser;
  const {
    departments,
    addDepartment,
    modalities,
    addModalityDevice,
    updateModalityStatus,
    runDicomEcho,
    recordEquipmentQa,
    staffUsers,
    addStaffUser,
    toggleStaffStatus,
    toggleStaffPermission,
    workflows,
    toggleWorkflowRule,
    settings,
    updateSettings,
    examCatalogue,
    addExamItem,
    updateExamPrice
  } = useRadiology();

  // Department Modal State
  const [showDeptForm, setShowDeptForm] = useState(false);
  const [deptName, setDeptName] = useState('');
  const [deptCode, setDeptCode] = useState('');
  const [deptHead, setDeptHead] = useState('');
  const [deptHours, setDeptHours] = useState('08:00 – 18:00 Daily');
  const [deptTat, setDeptTat] = useState(4);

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

  // Staff User Modal State
  const [showUserForm, setShowUserForm] = useState(false);
  const [usrName, setUsrName] = useState('');
  const [usrEmail, setUsrEmail] = useState('');
  const [usrPhone, setUsrPhone] = useState('');
  const [usrRole, setUsrRole] = useState<any>('Radiographer');
  const [usrLicense, setUsrLicense] = useState('');

  // Catalogue Add State
  const [showExamForm, setShowExamForm] = useState(false);
  const [examCode, setExamCode] = useState('');
  const [examName, setExamName] = useState('');
  const [examModality, setExamModality] = useState<RadiologyModality>('CT');
  const [examBodyPart, setExamBodyPart] = useState('');
  const [examPrice, setExamPrice] = useState(350);
  const [examPrep, setExamPrep] = useState('');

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
                branchId: currentTenant.branches[0]?.id || currentTenant.activeBranchId || 'main-branch',
                modalitiesSupported: ['DX', 'US'],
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
                  <span className="text-[11px] font-semibold text-emerald-700 capitalize">{d.status}</span>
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
            className="bg-white rounded-2xl border border-slate-200/80 p-5 grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs"
          >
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
              <option value="DX">X-Ray (DX)</option>
              <option value="DR">Digital Radiography (DR)</option>
              <option value="CT">CT Scanner (CT)</option>
              <option value="MR">MRI (MR)</option>
              <option value="US">Ultrasound (US)</option>
              <option value="MG">Mammography (MG)</option>
              <option value="RF">Fluoroscopy (RF)</option>
              <option value="DXA">DEXA Bone Density (DXA)</option>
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
            <button type="submit" className="bg-[#2589FF] text-white rounded-xl font-bold px-3 py-2">
              Save Node
            </button>
          </form>
        )}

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
                {modalities.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-slate-400">
                      No imaging modality nodes registered yet for this facility.
                    </td>
                  </tr>
                ) : (
                  modalities.map((m) => (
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
                      <button
                        onClick={() => runDicomEcho(m.id)}
                        className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-[11px] inline-flex items-center gap-1"
                      >
                        <Radio className="w-3 h-3 text-[#2589FF]" /> C-ECHO
                      </button>
                      <button
                        onClick={() => recordEquipmentQa(m.id, 'passed')}
                        className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-semibold text-[11px] inline-flex items-center gap-1"
                      >
                        <Wrench className="w-3 h-3" /> Log QA Pass
                      </button>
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

  if (menu === 'admin_users') {
    return (
      <div className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Radiology Staff &amp; Role-Based Permissions</h2>
            <p className="text-xs text-slate-500">Manage radiologists, radiographers, sonographers, PACS admins, and reporting authority.</p>
          </div>
          <button
            onClick={() => setShowUserForm(!showUserForm)}
            className="px-4 py-2 bg-[#2589FF] hover:bg-blue-600 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 self-start"
          >
            <Plus className="w-3.5 h-3.5" /> Add Staff Account
          </button>
        </div>

        {showUserForm && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!usrName.trim()) return;
              addStaffUser({
                name: usrName,
                email: usrEmail || `${usrName.toLowerCase().replace(/\s+/g, '.')}@${currentTenant.code.toLowerCase()}.local`,
                phone: usrPhone,
                role: usrRole,
                licenseNo: usrLicense || 'AHPC/RAD/NEW',
                branchId: currentTenant.branches[0]?.id || currentTenant.activeBranchId || 'main-branch',
                status: 'active',
                permissions: {
                  verifyReports: usrRole === 'Consultant Radiologist' || usrRole === 'Radiology Admin',
                  amendReports: usrRole === 'Consultant Radiologist' || usrRole === 'Radiology Admin',
                  acquireImages: usrRole === 'Radiographer' || usrRole === 'Sonographer',
                  managePacsStorage: usrRole === 'PACS Administrator' || usrRole === 'Radiology Admin',
                  interBranchAccess: true,
                  managePricing: usrRole === 'Radiology Admin'
                }
              });
              setUsrName('');
              setShowUserForm(false);
            }}
            className="bg-white rounded-2xl border border-slate-200/80 p-5 grid grid-cols-1 sm:grid-cols-5 gap-3 text-xs"
          >
            <input
              required
              placeholder="Full Name & Credentials"
              value={usrName}
              onChange={(e) => setUsrName(e.target.value)}
              className="border border-slate-200 rounded-xl px-3 py-2"
            />
            <input
              placeholder="Email Address"
              value={usrEmail}
              onChange={(e) => setUsrEmail(e.target.value)}
              className="border border-slate-200 rounded-xl px-3 py-2"
            />
            <select
              value={usrRole}
              onChange={(e) => setUsrRole(e.target.value)}
              className="border border-slate-200 rounded-xl px-3 py-2"
            >
              <option value="Consultant Radiologist">Consultant Radiologist</option>
              <option value="Radiographer">Radiographer</option>
              <option value="Sonographer">Sonographer</option>
              <option value="PACS Administrator">PACS Administrator</option>
              <option value="Reception & Scheduler">Reception &amp; Scheduler</option>
              <option value="Radiology Admin">Radiology Admin</option>
            </select>
            <input
              placeholder="License No (MDC / AHPC)"
              value={usrLicense}
              onChange={(e) => setUsrLicense(e.target.value)}
              className="border border-slate-200 rounded-xl px-3 py-2 font-mono"
            />
            <button type="submit" className="bg-[#2589FF] text-white rounded-xl font-bold px-3 py-2">
              Create User
            </button>
          </form>
        )}

        <div className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-100">
                <tr>
                  <th className="py-3 px-4 font-semibold">Staff Member</th>
                  <th className="py-3 px-4 font-semibold">Role &amp; License</th>
                  <th className="py-3 px-4 font-semibold text-center">Verify Reports</th>
                  <th className="py-3 px-4 font-semibold text-center">Acquire Images</th>
                  <th className="py-3 px-4 font-semibold text-center">PACS Storage</th>
                  <th className="py-3 px-4 font-semibold text-center">Inter-Branch</th>
                  <th className="py-3 px-4 font-semibold text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {staffUsers.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-400">
                      No radiology staff accounts added yet for this facility.
                    </td>
                  </tr>
                ) : (
                  staffUsers.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4">
                      <div className="font-bold text-slate-900">{u.name}</div>
                      <div className="text-[11px] text-slate-500">{u.email} · {u.phone}</div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-800">{u.role}</div>
                      <div className="text-[11px] font-mono text-slate-400">{u.licenseNo || 'Internal Staff'}</div>
                    </td>
                    {(['verifyReports', 'acquireImages', 'managePacsStorage', 'interBranchAccess'] as const).map((perm) => (
                      <td key={perm} className="py-3 px-4 text-center">
                        <input
                          type="checkbox"
                          checked={u.permissions[perm]}
                          onChange={() => toggleStaffPermission(u.id, perm)}
                          className="w-4 h-4 accent-[#2589FF] cursor-pointer"
                        />
                      </td>
                    ))}
                    <td className="py-3 px-4 text-right">
                      <button
                        onClick={() => toggleStaffStatus(u.id)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold ${
                          u.status === 'active'
                            ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                            : 'bg-rose-50 text-rose-700 hover:bg-rose-100'
                        }`}
                      >
                        {u.status === 'active' ? 'Active' : 'Suspended'}
                      </button>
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

      {/* Imaging Examination Catalogue & Pricing */}
      <div className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Imaging Examination Catalogue &amp; Pricing</h3>
            <p className="text-[11px] text-slate-500">All 8 modalities with standard protocols, duration, preparation instructions, and tariff pricing.</p>
          </div>
          <button
            onClick={() => setShowExamForm(!showExamForm)}
            className="px-3.5 py-1.5 bg-[#2589FF] hover:bg-blue-600 text-white rounded-xl text-xs font-bold flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" /> Add Exam
          </button>
        </div>

        {showExamForm && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!examName.trim()) return;
              addExamItem({
                code: examCode || `${examModality}-${Math.floor(100 + Math.random() * 899)}`,
                name: examName,
                modality: examModality,
                bodyPart: examBodyPart || 'General',
                durationMins: 25,
                price: examPrice,
                preparationNotes: examPrep || 'Standard modality screening checklist.'
              });
              setExamName('');
              setExamCode('');
              setShowExamForm(false);
            }}
            className="p-4 bg-slate-50 border-b border-slate-200 grid grid-cols-1 sm:grid-cols-6 gap-2.5 text-xs"
          >
            <input
              placeholder="Code (e.g. CT-CHEST)"
              value={examCode}
              onChange={(e) => setExamCode(e.target.value)}
              className="border border-slate-200 bg-white rounded-xl px-3 py-2 font-mono"
            />
            <input
              required
              placeholder="Examination Title"
              value={examName}
              onChange={(e) => setExamName(e.target.value)}
              className="border border-slate-200 bg-white rounded-xl px-3 py-2 sm:col-span-2"
            />
            <select
              value={examModality}
              onChange={(e) => setExamModality(e.target.value as RadiologyModality)}
              className="border border-slate-200 bg-white rounded-xl px-3 py-2"
            >
              <option value="CT">CT Scan</option>
              <option value="MR">MRI</option>
              <option value="US">Ultrasound</option>
              <option value="DX">X-Ray (DX)</option>
              <option value="DR">Digital Radiography (DR)</option>
              <option value="MG">Mammography</option>
              <option value="RF">Fluoroscopy</option>
              <option value="DXA">DEXA</option>
            </select>
            <input
              type="number"
              min={10}
              value={examPrice}
              onChange={(e) => setExamPrice(Number(e.target.value))}
              className="border border-slate-200 bg-white rounded-xl px-3 py-2 font-mono"
            />
            <button type="submit" className="bg-[#2589FF] text-white rounded-xl font-bold px-3 py-2">
              Add Exam
            </button>
          </form>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 border-b border-slate-100">
              <tr>
                <th className="py-2.5 px-4 font-semibold">Code &amp; Modality</th>
                <th className="py-2.5 px-4 font-semibold">Examination</th>
                <th className="py-2.5 px-4 font-semibold">Preparation Instructions</th>
                <th className="py-2.5 px-4 font-semibold text-right">Tariff ({currentTenant.currency})</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {examCatalogue.map((ex) => (
                <tr key={ex.id} className="hover:bg-slate-50/60">
                  <td className="py-2.5 px-4 font-mono">
                    <span className="font-bold text-[#2589FF]">{ex.modality}</span> · {ex.code}
                  </td>
                  <td className="py-2.5 px-4">
                    <div className="font-semibold text-slate-900">{ex.name}</div>
                    <div className="text-[11px] text-slate-400">{ex.bodyPart} · {ex.durationMins} mins</div>
                  </td>
                  <td className="py-2.5 px-4 text-slate-600 max-w-md">{ex.preparationNotes}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                    <input
                      type="number"
                      value={ex.price}
                      onChange={(e) => updateExamPrice(ex.id, Number(e.target.value))}
                      className="w-24 text-right border border-slate-200 rounded-lg px-2 py-1 font-semibold text-slate-900"
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
