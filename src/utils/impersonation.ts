/**
 * Platform accounts that must never be the target of an impersonation session.
 * The super administrator is permanent and cannot be impersonated by anyone,
 * including another platform owner or a session created before a role change.
 */
export function isProtectedFromImpersonation(
  user: { role?: string | null } | null | undefined
): boolean {
  return user?.role === 'super_admin';
}
