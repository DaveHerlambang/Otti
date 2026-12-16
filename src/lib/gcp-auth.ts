import { getVercelOidcToken } from "@vercel/oidc";
import { IdentityPoolClient } from "google-auth-library";

let cachedWifClient: IdentityPoolClient | null | undefined;

export function hasVercelWifConfig(): boolean {
  return Boolean(
    process.env.GCP_PROJECT_NUMBER?.trim() &&
      process.env.GCP_WORKLOAD_IDENTITY_POOL_ID?.trim() &&
      process.env.GCP_WORKLOAD_IDENTITY_POOL_PROVIDER_ID?.trim() &&
      process.env.GCP_SERVICE_ACCOUNT_EMAIL?.trim()
  );
}

/**
 * Creates a keyless GCP IdentityPoolClient backed by Vercel OIDC +
 * Workload Identity Federation (WIF). Returns null when WIF env vars are not
 * configured (e.g. local dev using gcloud ADC).
 */
export function getVercelWifAuthClient(): IdentityPoolClient | null {
  if (cachedWifClient !== undefined) return cachedWifClient;

  const projectNumber = process.env.GCP_PROJECT_NUMBER?.trim();
  const poolId = process.env.GCP_WORKLOAD_IDENTITY_POOL_ID?.trim();
  const providerId = process.env.GCP_WORKLOAD_IDENTITY_POOL_PROVIDER_ID?.trim();
  const serviceAccountEmail = process.env.GCP_SERVICE_ACCOUNT_EMAIL?.trim();

  if (!projectNumber || !poolId || !providerId || !serviceAccountEmail) {
    cachedWifClient = null;
    return null;
  }

  const useVercelDefaultAudience =
    process.env.GCP_WIF_USE_DEFAULT_VERCEL_AUDIENCE === "true";
  // GCP STS endpoint requires scheme-less `//iam.googleapis.com/...` resource name,
  // while GCP OIDC default JWT `aud` claim expects `https://iam.googleapis.com/...`.
  const stsAudience = `//iam.googleapis.com/projects/${projectNumber}/locations/global/workloadIdentityPools/${poolId}/providers/${providerId}`;
  const jwtAudience = `https:${stsAudience}`;

  cachedWifClient = new IdentityPoolClient({
    type: "external_account",
    audience: stsAudience,
    subject_token_type: "urn:ietf:params:oauth:token-type:jwt",
    token_url: "https://sts.googleapis.com/v1/token",
    service_account_impersonation_url: `https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${serviceAccountEmail}:generateAccessToken`,
    subject_token_supplier: {
      getSubjectToken: () =>
        useVercelDefaultAudience
          ? getVercelOidcToken()
          : getVercelOidcToken({ audience: jwtAudience }),
    },
  });

  return cachedWifClient;
}
