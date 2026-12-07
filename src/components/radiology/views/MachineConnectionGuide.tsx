import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronRight,
  Circle,
  Cloud,
  HardDrive,
  Loader2,
  Radio,
  Server,
  ShieldCheck,
  Wifi
} from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { useRadiology } from '../../../context/RadiologyContext';
import { modalityLabel } from '../../../config/radiologyModalities';

const GUIDE_KEY = (tenantId: string) => `focus_machine_guide_v1_${tenantId}`;

interface ManualChecklist {
  machineConfigured: boolean;
  worklistVerified: boolean;
  testStudyReceived: boolean;
  reportVerified: boolean;
}

const DEFAULT_MANUAL: ManualChecklist = {
  machineConfigured: false,
  worklistVerified: false,
  testStudyReceived: false,
  reportVerified: false
};

export const MachineConnectionGuide: React.FC = () => {
  const { currentTenant } = useApp();
  const { modalities, settings, runDicomEcho, setActiveMenu, setActiveRole } = useRadiology();
  const [manual, setManual] = useState<ManualChecklist>(DEFAULT_MANUAL);
  const [selectedDeviceId, setSelectedDeviceId] = useState('');
  const [echoBusy, setEchoBusy] = useState(false);
  const [activeStep, setActiveStep] = useState(0);

  useEffect(() => {
    try {
      const stored = localStorage.getItem(GUIDE_KEY(currentTenant.id));
      if (stored) {
        const parsed = JSON.parse(stored) as Partial<ManualChecklist>;
        setManual({ ...DEFAULT_MANUAL, ...parsed });
      }
    } catch {
      // Local storage may be unavailable in hardened browser modes.
    }
  }, [currentTenant.id]);

  useEffect(() => {
    if (!selectedDeviceId && modalities[0]) setSelectedDeviceId(modalities[0].id);
  }, [modalities, selectedDeviceId]);

  const persistManual = (next: ManualChecklist) => {
    setManual(next);
    try {
      localStorage.setItem(GUIDE_KEY(currentTenant.id), JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const toggleManual = (key: keyof ManualChecklist) => {
    persistManual({ ...manual, [key]: !manual[key] });
  };

  const selectedDevice = modalities.find((device) => device.id === selectedDeviceId) || modalities[0];

  const modalityRegistered = modalities.length > 0;
  const dicomDeviceRegistered = modalities.some(
    (device) => Boolean(device.aeTitle) && Boolean(device.ipAddress) && Boolean(device.port)
  );
  const localPacsConfigured = Boolean(settings.orthancEndpoint);
  const echoPassed = modalities.some((device) => device.lastEchoStatus === 'ok');

  const steps = useMemo(
    () => [
      {
        title: 'Register the modality',
        description:
          'Add the machine type, manufacturer, model and room under Administration → Modalities.',
        done: modalityRegistered,
        action: 'Open modalities',
        onAction: () => {
          setActiveRole('rad_admin');
          setActiveMenu('admin_modalities');
        }
      },
      {
        title: 'Add the DICOM device',
        description:
          'Enter the machine AE Title, static IP address and DICOM port under PACS Administrator → DICOM Devices.',
        done: dicomDeviceRegistered,
        action: 'Open DICOM devices',
        onAction: () => setActiveMenu('pacs_devices')
      },
      {
        title: 'Configure the local PACS server',
        description:
          'Set the local SCP AE Title, LAN IP, DICOM port, PACS URL, retention and compression.',
        done: localPacsConfigured,
        action: 'Open Local Server & Sync',
        onAction: () => setActiveMenu('pacs_local_server')
      },
      {
        title: 'Configure the Horos workstation',
        description:
          'Install Horos on the reporting Mac, add this PACS as a DICOM node (AE Title, host and port), then save the horos:// launch URL in Radiology Settings.',
        done: Boolean((settings.pacsViewer || 'horos') === 'horos' && settings.horosViewerUrl),
        action: 'Open viewer settings',
        onAction: () => {
          setActiveRole('rad_admin');
          setActiveMenu('admin_settings');
        }
      },
      {
        title: 'Configure the machine destination',
        description:
          'On the machine, set the destination AE Title, IP and port. Add the worklist AE Title for MWL.',
        done: manual.machineConfigured,
        action: manual.machineConfigured ? 'Mark not done' : 'Mark configured',
        onAction: () => toggleManual('machineConfigured')
      },
      {
        title: 'Run a C-ECHO test',
        description:
          'Send a DICOM verification from the system to the machine. A successful echo confirms the network path.',
        done: echoPassed,
        action: 'Open DICOM devices',
        onAction: () => setActiveMenu('pacs_devices')
      },
      {
        title: 'Verify the worklist',
        description:
          'Create a Service Requested entry and confirm it appears in the machine modality worklist.',
        done: manual.worklistVerified,
        action: manual.worklistVerified ? 'Mark not done' : 'Mark verified',
        onAction: () => toggleManual('worklistVerified')
      },
      {
        title: 'Send a test study',
        description:
          'Acquire one test image and confirm it appears under PACS Administrator → Studies.',
        done: manual.testStudyReceived,
        action: manual.testStudyReceived ? 'Mark not done' : 'Mark received',
        onAction: () => toggleManual('testStudyReceived')
      },
      {
        title: 'Verify a test report',
        description:
          'Open the study, write or verify a report, and confirm the report and receipt workflow completes.',
        done: manual.reportVerified,
        action: manual.reportVerified ? 'Mark not done' : 'Mark verified',
        onAction: () => toggleManual('reportVerified')
      }
    ],
    [
      modalityRegistered,
      dicomDeviceRegistered,
      localPacsConfigured,
      echoPassed,
      manual,
      setActiveMenu,
      setActiveRole
    ]
  );

  const completed = steps.filter((step) => step.done).length;
  const progress = Math.round((completed / steps.length) * 100);
  const currentStep = steps[Math.min(activeStep, steps.length - 1)];

  const handleEcho = () => {
    if (!selectedDevice) return;
    setEchoBusy(true);
    runDicomEcho(selectedDevice.id);
    window.setTimeout(() => setEchoBusy(false), 1200);
  };

  return (
    <div className="space-y-5">
      <div className="relative overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-br from-[#06182B] via-[#0B2A4A] to-[#0F766E] p-6 text-white shadow-[0_24px_60px_-30px_rgba(6,24,43,0.8)] sm:p-7">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-16 -top-24 h-64 w-64 rounded-full bg-white/10 blur-3xl"
        />
        <div className="relative flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.16em] text-teal-100">
              <Radio className="h-3.5 w-3.5" /> Machine connection guide
            </div>
            <h2 className="mt-3 text-2xl font-extrabold tracking-tight">Connect a radiology machine</h2>
            <p className="mt-1 max-w-2xl text-xs leading-relaxed text-slate-300">
              Follow the steps, run a C-ECHO test, then send one test study. Images stay on the local PACS;
              Horos is the diagnostic workstation, and Railway stores only metadata, reports and workflow records.
            </p>
          </div>
          <div className="min-w-[220px] rounded-2xl border border-white/15 bg-white/10 p-4 backdrop-blur-sm">
            <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wide text-teal-100">
              <span>Setup progress</span>
              <span>{completed}/{steps.length}</span>
            </div>
            <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-white/15">
              <div
                className="h-full rounded-full bg-teal-300 transition-all duration-500"
                style={{ width: `${progress}%` }}
              />
            </div>
            <div className="mt-2 text-2xl font-extrabold text-white">{progress}%</div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            {steps.map((step, index) => (
              <button
                key={step.title}
                type="button"
                onClick={() => setActiveStep(index)}
                className={`flex h-8 w-8 items-center justify-center rounded-xl text-[11px] font-bold transition ${
                  index === activeStep
                    ? 'bg-[#2589FF] text-white shadow-sm'
                    : step.done
                    ? 'bg-emerald-100 text-emerald-700'
                    : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
                }`}
                aria-label={`Go to step ${index + 1}: ${step.title}`}
              >
                {step.done ? <CheckCircle2 className="h-4 w-4" /> : index + 1}
              </button>
            ))}
          </div>

          <div
            className={`rounded-2xl border p-5 transition ${
              currentStep.done ? 'border-emerald-200 bg-emerald-50/50' : 'border-slate-200 bg-white'
            }`}
          >
            <div className="flex items-start gap-4">
              <div
                className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-lg font-extrabold ${
                  currentStep.done ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-600'
                }`}
              >
                {currentStep.done ? <CheckCircle2 className="h-6 w-6" /> : activeStep + 1}
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
                  Step {activeStep + 1} of {steps.length}
                </div>
                <h3 className="mt-1 text-lg font-bold text-slate-900">{currentStep.title}</h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">{currentStep.description}</p>
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={currentStep.onAction}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#2589FF] px-3.5 py-2 text-[11px] font-bold text-white hover:bg-blue-600"
                  >
                    {currentStep.action} <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveStep((step) => Math.max(0, step - 1))}
                    disabled={activeStep === 0}
                    className="rounded-xl border border-slate-200 px-3.5 py-2 text-[11px] font-bold text-slate-600 disabled:opacity-40"
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveStep((step) => Math.min(steps.length - 1, step + 1))}
                    disabled={activeStep >= steps.length - 1}
                    className="rounded-xl border border-slate-200 px-3.5 py-2 text-[11px] font-bold text-slate-600 disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <h3 className="text-sm font-bold text-slate-900">Success checklist</h3>
            <div className="mt-3 space-y-2 text-[11px]">
              {[
                { key: 'machineConfigured' as const, label: 'Machine destination saved' },
                { key: 'worklistVerified' as const, label: 'Worklist entry appears' },
                { key: 'testStudyReceived' as const, label: 'Test study received' },
                { key: 'reportVerified' as const, label: 'Test report verified' }
              ].map((item) => (
                <label key={item.key} className="flex cursor-pointer items-center gap-2 text-slate-700">
                  <input
                    type="checkbox"
                    checked={manual[item.key]}
                    onChange={() => toggleManual(item.key)}
                    className="h-4 w-4 rounded border-slate-300 accent-emerald-600"
                  />
                  {item.label}
                </label>
              ))}
            </div>
            <div className="mt-3 flex items-center gap-2 rounded-xl bg-slate-50 p-3 text-[11px] text-slate-600">
              {modalities.length > 0 ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              ) : (
                <Circle className="h-4 w-4 text-slate-400" />
              )}
              <span>
                {modalities.length > 0
                  ? `${modalities.length} device(s) registered`
                  : 'No DICOM device registered yet'}
              </span>
            </div>
          </div>

          <div className="rounded-2xl border border-sky-200 bg-sky-50 p-5">
            <h3 className="flex items-center gap-2 text-sm font-bold text-sky-950">
              <Cloud className="h-4 w-4" /> Railway data policy
            </h3>
            <ul className="mt-2 space-y-1.5 text-[11px] leading-relaxed text-sky-900">
              <li>• Images and DICOM archives stay on the local PACS node.</li>
              <li>• Railway stores metadata, reports, worklists and audit records.</li>
              <li>• Horos on the reporting Mac opens studies through the PACS node.</li>
              <li>• Keep the local server online for Horos image viewing.</li>
            </ul>
            <div className="mt-3 flex items-center gap-2 rounded-xl border border-sky-200 bg-white p-3 text-[11px] text-sky-900">
              <Server className="h-4 w-4 text-sky-600" />
              <div>
                <div className="font-bold">Local PACS</div>
                <div className="max-w-[240px] truncate font-mono text-[10px] text-slate-500">
                  {settings.orthancEndpoint || 'Not configured yet'}
                </div>
              </div>
            </div>
            <div className="mt-2 flex items-center gap-2 rounded-xl border border-sky-200 bg-white p-3 text-[11px] text-sky-900">
              <HardDrive className="h-4 w-4 text-sky-600" />
              <div>
                <div className="font-bold">Cloud footprint</div>
                <div className="text-[10px] text-slate-500">
                  Metadata + reports only · local image storage recommended
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Wifi className="h-4 w-4 text-[#2589FF]" /> C-ECHO test
            </h3>
            <p className="mt-1 text-[11px] text-slate-500">
              Send a DICOM verification to the selected device.
            </p>
            <select
              value={selectedDevice?.id || ''}
              onChange={(event) => setSelectedDeviceId(event.target.value)}
              className="mt-3 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
            >
              {modalities.length === 0 && <option value="">No devices registered</option>}
              {modalities.map((device) => (
                <option key={device.id} value={device.id}>
                  {device.name} · {modalityLabel(device.modality)} · {device.aeTitle || 'no AE'}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleEcho}
              disabled={!selectedDevice || echoBusy}
              className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#2589FF] px-3 py-2 text-xs font-bold text-white hover:bg-blue-600 disabled:opacity-50"
            >
              {echoBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Radio className="h-3.5 w-3.5" />}
              {echoBusy ? 'Sending C-ECHO…' : 'Run C-ECHO'}
            </button>
            {selectedDevice && (
              <div className="mt-2 text-[10px] text-slate-500">
                Last status:{' '}
                <strong className="uppercase">{selectedDevice.lastEchoStatus || 'pending'}</strong>
                {selectedDevice.lastEchoAt ? ` · ${new Date(selectedDevice.lastEchoAt).toLocaleString()}` : ''}
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-[11px] leading-relaxed text-emerald-900">
            <div className="flex items-center gap-1.5 font-bold">
              <ShieldCheck className="h-4 w-4" /> Final check
            </div>
            <div className="mt-1">
              A successful setup means: C-ECHO passes, a test study appears in PACS, a worklist entry is
              visible, and a report can be verified.
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
