import React from 'react';
import { CheckCircle2, FilePlus2, UserCheck } from 'lucide-react';
import type { RadiologyNavMenu } from '../../../types/radiology';
import { useApp } from '../../../context/AppContext';
import { useRadiology } from '../../../context/RadiologyContext';
import { RadiologyOverviewDashboard } from './RadiologyOverviewDashboard';
import { PortalNotificationsView, PortalProfileView } from './PortalAccountViews';
import { ReceptionPatientRegistryView } from './ReceptionPatientRegistryView';
import { ReceptionServiceRequestsView } from './ReceptionServiceRequestsView';

interface Props {
  menu: RadiologyNavMenu;
  searchQuery?: string;
}

export const RadReceptionViews: React.FC<Props> = ({ menu, searchQuery = '' }) => {
  const { currentTenant, patients, radiologyOrders } = useApp();
  const { examCatalogue, checkInRadiologyPatient, setActiveMenu } = useRadiology();

  const tenantOrders = radiologyOrders.filter((order) => order.tenantId === currentTenant.id);

  if (menu === 'rec_notifications') {
    return <PortalNotificationsView title="Reception Notifications" />;
  }
  if (menu === 'rec_profile') {
    return <PortalProfileView title="Reception Profile" />;
  }

  if (menu === 'rec_dashboard') {
    return (
      <RadiologyOverviewDashboard
        title="Radiology Reception & Scheduling"
        subtitle="Patient registration, imaging examination requests, preparation instructions, appointment slots, and arrival check-ins."
      />
    );
  }

  if (menu === 'rec_register' || menu === 'rec_patients') {
    return <ReceptionPatientRegistryView />;
  }

  if (menu === 'rec_requests') {
    return <ReceptionServiceRequestsView initialSearch={searchQuery} />;
  }

  // rec_appointments & rec_checkins
  const list =
    menu === 'rec_checkins'
      ? tenantOrders.filter((order) => order.status === 'scheduled' || order.status === 'checked_in')
      : tenantOrders;

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            {menu === 'rec_checkins' ? 'Patient Arrival Check-Ins' : 'Imaging Appointments & Modality Schedule'}
          </h2>
          <p className="text-xs text-slate-500">
            Check in arriving patients to immediately flag their study READY on the Radiographer / Sonographer Modality
            Worklist.
          </p>
        </div>
        <button
          onClick={() => setActiveMenu('rec_requests')}
          className="flex items-center gap-1.5 rounded-xl bg-[#2589FF] px-4 py-2 text-xs font-bold text-white hover:bg-blue-600"
        >
          <FilePlus2 className="h-3.5 w-3.5" /> New Request
        </button>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-left text-xs">
            <thead className="border-b border-slate-100 bg-slate-50 text-slate-500">
              <tr>
                <th className="px-4 py-3 font-semibold">Accession</th>
                <th className="px-4 py-3 font-semibold">Patient</th>
                <th className="px-4 py-3 font-semibold">Examination &amp; Prep</th>
                <th className="px-4 py-3 font-semibold">Scheduled Slot</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 text-right font-semibold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {list.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-400">
                    {menu === 'rec_checkins'
                      ? 'No scheduled or checked-in imaging patients in queue.'
                      : 'No imaging appointments scheduled yet for this facility.'}
                  </td>
                </tr>
              ) : (
                list.map((order) => {
                  const patient = patients.find((item) => item.id === order.patientId);
                  const exam = examCatalogue.find((item) => item.id === order.examId);
                  return (
                    <tr key={order.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-mono font-bold text-slate-900">
                        {order.accessionNumber}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-900">
                          {patient ? `${patient.firstName} ${patient.lastName}` : 'Patient'}
                        </div>
                        <div className="text-[11px] font-mono text-slate-400">{patient?.phone}</div>
                      </td>
                      <td className="max-w-xs px-4 py-3">
                        <div className="font-semibold text-slate-800">
                          <span className="mr-1 font-mono text-[#2589FF]">{order.modality}</span> · {order.examName}
                        </div>
                        <div className="truncate text-[11px] text-slate-500">
                          {exam?.preparationNotes || 'Standard protocol'}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-600">
                        {new Date(order.scheduledDate).toLocaleString()}
                      </td>
                      <td className="px-4 py-3 font-semibold capitalize">
                        <span
                          className={
                            order.status === 'checked_in'
                              ? 'text-emerald-700'
                              : order.status === 'scheduled'
                                ? 'text-amber-700'
                                : 'text-[#2589FF]'
                          }
                        >
                          {order.status.replace('_', ' ')}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        {order.status === 'scheduled' ? (
                          <button
                            onClick={() => checkInRadiologyPatient(order.id)}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#2589FF] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-blue-600"
                          >
                            <UserCheck className="h-3 w-3" /> Check In Patient
                          </button>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                            <CheckCircle2 className="h-3.5 w-3.5" /> On Worklist
                          </span>
                        )}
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
};
