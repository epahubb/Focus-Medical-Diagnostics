import React, { useState } from 'react';
import { Building2, Lock, LogOut, Moon, PenTool, ShieldCheck, Sun } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { DigitalSignaturePadModal } from '../common/DigitalSignaturePadModal';
import { MfaSettingsModal } from '../common/MfaSettingsModal';

interface SidebarSessionControlsProps {
  darkMode?: boolean;
  collapsed?: boolean;
  accentColor?: 'coral' | 'teal' | 'blue' | 'indigo' | 'slate';
  facilityLabel?: string;
}

export const SidebarSessionControls: React.FC<SidebarSessionControlsProps> = ({
  darkMode,
  collapsed = false,
  accentColor = 'teal',
  facilityLabel = 'Radiology Facility'
}) => {
  const {
    currentTenant,
    tenants,
    setCurrentTenantId,
    authenticatedUser,
    currentUser,
    physicianAffiliations,
    saveUserSignature,
    theme,
    toggleTheme,
    logout,
    refreshSession
  } = useApp();

  const [showSigModal, setShowSigModal] = useState(false);
  const [showMfaModal, setShowMfaModal] = useState(false);

  const isDark = darkMode ?? theme === 'dark';
  const activeUser = authenticatedUser || currentUser;
  const isPatient = activeUser.role === 'patient';
  const isPhysician = activeUser.role === 'physician';
  const isSuperAdmin = activeUser.role === 'super_admin';

  const focusClass =
    accentColor === 'coral'
      ? 'focus:border-[#F15A29]'
      : accentColor === 'blue'
      ? 'focus:border-[#2589FF]'
      : 'focus:border-teal-600';

  const surfaceClass = isDark
    ? 'bg-[#20242B] border-slate-700/80 text-slate-100'
    : 'bg-[#F6F8FC] border-slate-200/80 text-slate-800';

  const mutedTextClass = isDark ? 'text-slate-400' : 'text-slate-500';
  const headingTextClass = isDark ? 'text-white' : 'text-slate-900';
  const borderClass = isDark ? 'border-slate-800' : 'border-slate-200/80';

  const initials = activeUser.name
    .replace(/^(Dr\.|Pharm\.)\s+/i, '')
    .split(' ')
    .filter(Boolean)
    .map((n) => n[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  if (collapsed) {
    return (
      <div className={`pt-3 border-t ${borderClass} flex flex-col items-center gap-2`}>
        <button
          type="button"
          onClick={toggleTheme}
          title={theme === 'dark' ? 'Switch to White View' : 'Switch to Dark View'}
          className={`w-9 h-9 rounded-xl border ${surfaceClass} flex items-center justify-center hover:border-slate-400 transition-colors cursor-pointer`}
        >
          {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
        </button>
        <button
          type="button"
          onClick={() => void logout()}
          title="Sign Out"
          className={`w-9 h-9 rounded-xl border flex items-center justify-center transition-colors cursor-pointer ${
            isDark
              ? 'border-rose-800/70 bg-rose-950/60 text-rose-300 hover:bg-rose-900/70'
              : 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
          }`}
        >
          <LogOut className="w-4 h-4" />
        </button>
      </div>
    );
  }

  return (
    <div className={`pt-4 border-t ${borderClass} space-y-3`}>
      {/* Facility Context / Network */}
      {isPhysician ? (
        <div className={`px-2.5 py-2 rounded-lg border ${surfaceClass}`}>
          <div className={`flex items-center justify-between text-[10px] font-semibold ${mutedTextClass}`}>
            <span className="flex items-center gap-1">
              <Building2 className="w-3 h-3 shrink-0" />
              <span>Affiliated Physician Network</span>
            </span>
          </div>
          <div className={`text-xs font-bold truncate mt-0.5 ${headingTextClass}`}>
            {activeUser.invitedFacilityOnly
              ? `${currentTenant.name} (Invited Only)`
              : `${physicianAffiliations.length} Active Facility/Facilities`}
          </div>
          <div className={`text-[10px] font-mono truncate ${mutedTextClass}`}>
            {activeUser.licenseNumber || 'MDC Verified'} · Referral Scope
          </div>
        </div>
      ) : !isPatient && (
        <div className={`px-2.5 py-2 rounded-lg border ${surfaceClass}`}>
          <div className={`flex items-center justify-between text-[10px] font-semibold ${mutedTextClass}`}>
            <span className="flex items-center gap-1">
              <Building2 className="w-3 h-3 shrink-0" />
              <span>{facilityLabel}</span>
            </span>
          </div>
          <div className={`text-xs font-bold truncate mt-0.5 ${headingTextClass}`}>
            {currentTenant.name}
          </div>
          <div className={`text-[10px] font-mono truncate ${mutedTextClass}`}>
            {currentTenant.code} · Single Facility
          </div>
        </div>
      )}

      {/* Signed-in User Row */}
      <div className={`p-2.5 rounded-xl border ${surfaceClass} flex items-center gap-2.5`}>
        <div
          className={`w-8 h-8 rounded-lg flex items-center justify-center text-xs font-bold shrink-0 ${
            isDark ? 'bg-[#F15A29] text-white' : 'bg-slate-900 text-white'
          }`}
        >
          {initials || 'TC'}
        </div>
        <div className="min-w-0 flex-1 leading-tight">
          <div className={`text-xs font-bold truncate ${headingTextClass}`}>{activeUser.name}</div>
          <div className={`text-[11px] truncate ${mutedTextClass}`}>{activeUser.designation}</div>
        </div>
      </div>

      {/* Clinician Digital Signature Control (Non-Patient Staff & Physicians) */}
      {!isPatient && (
        <button
          type="button"
          onClick={() => setShowSigModal(true)}
          className={`w-full py-1.5 px-2.5 rounded-lg border text-[11px] font-semibold flex items-center justify-between gap-1.5 transition-colors cursor-pointer ${
            isDark
              ? 'bg-[#20242B] border-slate-700 text-slate-200 hover:border-[#F15A29]'
              : 'bg-white border-slate-200 text-slate-700 hover:border-teal-500'
          }`}
        >
          <span className="flex items-center gap-1.5 truncate">
            <PenTool className="w-3 h-3 text-teal-600 dark:text-teal-400 shrink-0" />
            <span className="truncate">Digital Signature</span>
          </span>
          <span
            className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase shrink-0 border ${
              activeUser.signatureDataUrl
                ? isDark
                  ? 'bg-emerald-950/60 text-emerald-300 border-emerald-800'
                  : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : isDark
                ? 'bg-amber-950/60 text-amber-300 border-amber-800'
                : 'bg-amber-50 text-amber-700 border-amber-200'
            }`}
          >
            {activeUser.signatureDataUrl ? 'On File' : 'Setup'}
          </span>
        </button>
      )}

      <button
        type="button"
        onClick={() => setShowMfaModal(true)}
        className={`w-full py-1.5 px-2.5 rounded-lg border text-[11px] font-semibold flex items-center justify-between gap-1.5 transition-colors cursor-pointer ${
          isDark
            ? 'bg-[#20242B] border-slate-700 text-slate-200 hover:border-teal-400'
            : 'bg-white border-slate-200 text-slate-700 hover:border-teal-500'
        }`}
      >
        <span className="flex items-center gap-1.5 truncate">
          <ShieldCheck className="w-3 h-3 text-teal-600 dark:text-teal-400 shrink-0" />
          <span className="truncate">Two-Factor Auth</span>
        </span>
        <span
          className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase shrink-0 border ${
            activeUser.mfaEnabled
              ? isDark
                ? 'bg-emerald-950/60 text-emerald-300 border-emerald-800'
                : 'bg-emerald-50 text-emerald-700 border-emerald-200'
              : isDark
              ? 'bg-amber-950/60 text-amber-300 border-amber-800'
              : 'bg-amber-50 text-amber-700 border-amber-200'
          }`}
        >
          {activeUser.mfaEnabled ? 'Enabled' : 'Off'}
        </span>
      </button>

      {/* Theme Toggle & Sign Out Actions */}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={toggleTheme}
          title={theme === 'dark' ? 'Switch to White View' : 'Switch to Dark View'}
          className={`py-2 px-2.5 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
            isDark
              ? 'bg-[#20242B] border-slate-700 text-slate-200 hover:bg-slate-700'
              : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
          }`}
        >
          {theme === 'dark' ? (
            <>
              <Sun className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>White</span>
            </>
          ) : (
            <>
              <Moon className="w-3.5 h-3.5 shrink-0" />
              <span>Dark</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={() => {
            void logout();
          }}
          className={`py-2 px-2.5 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
            isDark
              ? 'border-rose-800/70 bg-rose-950/60 hover:bg-rose-900/70 text-rose-300'
              : 'border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700'
          }`}
        >
          <LogOut className="w-3.5 h-3.5 shrink-0" />
          <span>Sign Out</span>
        </button>
      </div>

      {showMfaModal && (
        <MfaSettingsModal
          alreadyEnabled={Boolean(activeUser.mfaEnabled)}
          onClose={() => setShowMfaModal(false)}
          onChanged={refreshSession}
        />
      )}

      {showSigModal && (
        <DigitalSignaturePadModal
          signerName={activeUser.name}
          signerDesignation={activeUser.designation}
          licenseNumber={activeUser.licenseNumber}
          existingSignatureUrl={activeUser.signatureDataUrl}
          onSave={async (dataUrl) => {
            await saveUserSignature(dataUrl);
          }}
          onClose={() => setShowSigModal(false)}
        />
      )}
    </div>
  );
};
