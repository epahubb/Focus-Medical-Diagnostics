import React from 'react';
import type { RadiologyNavMenu } from '../../../types/radiology';
import { RadiologistViews } from './RadiologistViews';
import { RadiologistWorklist } from './RadiologistWorklist';
import { RadiologistReportHistory } from './RadiologistReportHistory';
import { ClinicalWorkspaceDashboardView } from './RoleDashboardViews';
import { PortalNotificationsView, PortalProfileView } from './PortalAccountViews';
import { ReportingCommissionsView } from '../../compensation/ReportingCommissionsView';
import { CardiologyCommunicationsView } from './CardiologyCommunicationsView';
import { CardiologyAppointmentsView } from './CardiologyAppointmentsView';
import { CardiologyCriticalResultsView } from './CardiologyCriticalResultsView';
import { CardiologyAnalyticsView } from './CardiologyAnalyticsView';

interface Props {
  menu: RadiologyNavMenu;
  searchQuery?: string;
}

/**
 * Phase 1 cardiologist portal. Reuses the shared imaging workflow while
 * scoping worklists, report history and structured templates to cardiac
 * examinations.
 */
export const CardiologistViews: React.FC<Props> = ({ menu, searchQuery = '' }) => {
  if (menu === 'rad_dashboard') {
    return <ClinicalWorkspaceDashboardView />;
  }
  if (menu === 'rad_worklist') {
    return (
      <RadiologistWorklist
        cardiacOnly
        allowSelfAssign
        title="Cardiac Worklist"
        description="Cardiac and vascular studies assigned to you, prioritised by clinical urgency and reporting wait time."
      />
    );
  }
  if (menu === 'rad_cardio_critical') {
    return <CardiologyCriticalResultsView />;
  }
  if (menu === 'rad_cardio_appointments') {
    return <CardiologyAppointmentsView />;
  }
  if (menu === 'rad_cardio_messages') {
    return <CardiologyCommunicationsView />;
  }
  if (menu === 'rad_cardio_analytics') {
    return <CardiologyAnalyticsView />;
  }
  if (menu === 'rad_history') {
    return (
      <RadiologistReportHistory
        cardiacOnly
        title="Cardiac Report History"
        description="Signed, released and amended cardiac reports with complete version traceability."
      />
    );
  }
  if (menu === 'rad_commissions') {
    return <ReportingCommissionsView title="My Cardiology Commissions" />;
  }
  if (menu === 'rad_notifications') {
    return <PortalNotificationsView title="Cardiologist Notifications" />;
  }
  if (menu === 'rad_profile') {
    return <PortalProfileView title="Cardiologist Profile" />;
  }
  return <RadiologistViews menu={menu} searchQuery={searchQuery} />;
};
