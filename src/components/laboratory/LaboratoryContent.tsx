import React from 'react';
import type { LabNavMenu } from '../../types/laboratory';
import { LaboratoryDashboardView } from './views/LaboratoryDashboardView';
import { UnifiedProceduresPricingView } from '../diagnostics/UnifiedProceduresPricingView';
import { ReceptionServiceRequestsView } from '../radiology/views/ReceptionServiceRequestsView';
import { LaboratoryOrdersView } from './views/LaboratoryOrdersView';
import { LaboratorySpecimenView } from './views/LaboratorySpecimenView';
import { LaboratoryResultsView } from './views/LaboratoryResultsView';
import { LaboratoryValidationView } from './views/LaboratoryValidationView';
import { LaboratoryCriticalView } from './views/LaboratoryCriticalView';
import { LaboratoryFinanceView } from './views/LaboratoryFinanceView';
import { LaboratoryAnalyticsView } from './views/LaboratoryAnalyticsView';
import { LaboratoryRecordsView } from './views/LaboratoryRecordsView';
import { StaffCompensationView } from '../compensation/StaffCompensationView';
import { WebsiteCallbackRequestsView } from '../radiology/views/WebsiteCallbackRequestsView';

interface Props {
  menu: LabNavMenu;
  searchQuery?: string;
}

/**
 * Laboratory content router shared by the standalone laboratory workspace and
 * the unified diagnostics shell.
 */
export const LaboratoryContent: React.FC<Props> = ({ menu, searchQuery = '' }) => (
  <>
    {menu === 'dashboard' && <LaboratoryDashboardView />}
    {menu === 'test_catalogue' && <UnifiedProceduresPricingView />}
    {(menu === 'service_requested' || menu === 'clin_request_new') && (
      <ReceptionServiceRequestsView initialSearch={searchQuery} />
    )}
    {menu === 'requests_orders' && (
      <LaboratoryOrdersView searchQuery={searchQuery} worklistOnly />
    )}
    {menu === 'sample_collection' && (
      <LaboratorySpecimenView mode="collection" searchQuery={searchQuery} />
    )}
    {menu === 'specimen_reception' && (
      <LaboratorySpecimenView mode="reception" searchQuery={searchQuery} />
    )}
    {menu === 'result_entry' && <LaboratoryResultsView searchQuery={searchQuery} />}
    {menu === 'validation_queue' && <LaboratoryValidationView searchQuery={searchQuery} />}
    {(menu === 'critical_results' || menu === 'clin_critical') && (
      <LaboratoryCriticalView searchQuery={searchQuery} />
    )}
    {menu === 'billing_finance' && <LaboratoryFinanceView searchQuery={searchQuery} />}
    {menu === 'analytics_reports' && <LaboratoryAnalyticsView />}
    {menu === 'staff_compensation' && <StaffCompensationView />}
    {menu === 'website_requests' && <WebsiteCallbackRequestsView />}
    {['clin_pending', 'clin_reports', 'pat_requests', 'pat_tracking', 'pat_reports'].includes(
      menu
    ) && <LaboratoryRecordsView menu={menu} searchQuery={searchQuery} />}
  </>
);
