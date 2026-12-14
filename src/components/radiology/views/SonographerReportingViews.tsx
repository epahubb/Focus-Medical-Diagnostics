import React from 'react';
import type { RadiologyNavMenu } from '../../../types/radiology';
import { RadiologistViews } from './RadiologistViews';
import { RadiologistWorklist } from './RadiologistWorklist';
import { RadiologistReportHistory } from './RadiologistReportHistory';
import { ClinicalWorkspaceDashboardView } from './RoleDashboardViews';
import { PortalNotificationsView, PortalProfileView } from './PortalAccountViews';
import { ReportingCommissionsView } from '../../compensation/ReportingCommissionsView';

interface Props {
  menu: RadiologyNavMenu;
}

/**
 * Sonographer reporting workspace. Sonographers can perform ultrasound capture
 * in the Sonography Technician workspace and author/verify ultrasound reports
 * here. The worklist and history are scoped to ultrasound studies only.
 */
export const SonographerReportingViews: React.FC<Props> = ({ menu }) => {
  if (menu === 'rad_dashboard') {
    return <ClinicalWorkspaceDashboardView />;
  }
  if (menu === 'rad_worklist') {
    return (
      <RadiologistWorklist
        modalityScope="US"
        title="Ultrasound Interpretation Worklist"
        description="Ultrasound studies assigned to you, prioritised by urgency and interpretation waiting time."
      />
    );
  }
  if (menu === 'rad_history') {
    return (
      <RadiologistReportHistory
        modalityScope="US"
        title="Ultrasound Report History"
        description="Signed, released and amended ultrasound reports with complete version traceability."
      />
    );
  }
  if (menu === 'rad_commissions') {
    return <ReportingCommissionsView title="My Reporting Commissions" />;
  }
  if (menu === 'rad_notifications') {
    return <PortalNotificationsView title="Sonographer Notifications" />;
  }
  if (menu === 'rad_profile') {
    return <PortalProfileView title="Sonographer Profile" />;
  }
  return <RadiologistViews menu={menu} />;
};
