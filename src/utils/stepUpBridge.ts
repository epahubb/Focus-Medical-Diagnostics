/**
 * Small bridge between module-level API helpers and the React step-up modal.
 *
 * The modal lives in AppContext, but several fetch helpers are defined outside
 * the provider. Registering the handler here lets every request retry after a
 * successful second-factor confirmation without forcing a sign-out.
 */
type StepUpHandler = () => Promise<boolean>;

let stepUpHandler: StepUpHandler | null = null;
let inFlightVerification: Promise<boolean> | null = null;

export function registerStepUpHandler(handler: StepUpHandler | null): void {
  stepUpHandler = handler;
}

export async function requestStepUpVerification(): Promise<boolean> {
  if (!stepUpHandler) return false;
  if (inFlightVerification) return inFlightVerification;
  inFlightVerification = (async () => {
    try {
      return await stepUpHandler!();
    } catch {
      return false;
    } finally {
      inFlightVerification = null;
    }
  })();
  return inFlightVerification;
}

export function isStepUpCode(code: string | undefined): boolean {
  return code === 'mfa_step_up_required';
}

/**
 * Fetch wrapper that opens the in-app MFA modal when the server demands a
 * fresh step-up and retries the original request exactly once.
 */
export async function fetchWithStepUp(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<Response> {
  let response = await fetch(input, init);
  if (response.status !== 403) return response;

  const snapshot = await response.clone().json().catch(() => null);
  if (
    !snapshot ||
    typeof snapshot !== 'object' ||
    (snapshot as { code?: string }).code !== 'mfa_step_up_required'
  ) {
    return response;
  }

  const verified = await requestStepUpVerification();
  if (!verified) return response;
  response = await fetch(input, init);
  return response;
}
