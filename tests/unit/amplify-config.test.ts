// STREET-32: the opt-in staging Cognito override for yourpeer.nyc.
//
// Nothing here touches AWS. The specs pin the contract the design set out:
// unset env vars reproduce today's checked-in amplify_outputs.json exactly,
// a full override swaps the pool while preserving every UI-relevant field,
// and a half-configured override fails loudly rather than half-working.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import outputs from "@/amplify/amplify_outputs.json";
import { getAmplifyOutputs } from "@/components/amplify-config";

// The default spec must observe the same baseline a production build gets:
// none of the override variables defined, whether or not the machine running
// the suite happens to have them in its environment.
beforeEach(() => {
  delete process.env.NEXT_PUBLIC_COGNITO_USER_POOL_ID;
  delete process.env.NEXT_PUBLIC_COGNITO_USER_POOL_CLIENT_ID;
  delete process.env.NEXT_PUBLIC_COGNITO_IDENTITY_POOL_ID;
  delete process.env.NEXT_PUBLIC_COGNITO_REGION;
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("getAmplifyOutputs with no Cognito env vars set", () => {
  it("returns the checked-in outputs unchanged", () => {
    // The very object Amplify was configured with before this module existed.
    // When no NEXT_PUBLIC_COGNITO_* variables are set, production behavior is
    // byte-identical to what amplify_outputs.json describes today.
    expect(getAmplifyOutputs()).toEqual(outputs.auth);
  });
});

describe("getAmplifyOutputs with a full pool override", () => {
  it("applies the override and preserves the UI-relevant fields", () => {
    vi.stubEnv("NEXT_PUBLIC_COGNITO_USER_POOL_ID", "us-east-1_StagingPool");
    vi.stubEnv(
      "NEXT_PUBLIC_COGNITO_USER_POOL_CLIENT_ID",
      "staging-client-id-1234567890abcdef",
    );

    const overridden = getAmplifyOutputs();

    expect(overridden.user_pool_id).toBe("us-east-1_StagingPool");
    expect(overridden.user_pool_client_id).toBe(
      "staging-client-id-1234567890abcdef",
    );
    // username_attributes drives the Authenticator's username field;
    // password_policy drives its password rules; standard_required_attributes
    // drives the sign-in form's required fields.
    expect(overridden.username_attributes).toEqual(
      outputs.auth.username_attributes,
    );
    expect(overridden.password_policy).toEqual(outputs.auth.password_policy);
    expect(overridden.standard_required_attributes).toEqual(
      outputs.auth.standard_required_attributes,
    );
    expect(overridden.mfa_configuration).toBe(outputs.auth.mfa_configuration);
    expect(overridden.aws_region).toBe(outputs.auth.aws_region);
  });

  it("honours NEXT_PUBLIC_COGNITO_REGION when provided", () => {
    vi.stubEnv("NEXT_PUBLIC_COGNITO_USER_POOL_ID", "us-east-1_StagingPool");
    vi.stubEnv(
      "NEXT_PUBLIC_COGNITO_USER_POOL_CLIENT_ID",
      "staging-client-id-1234567890abcdef",
    );
    vi.stubEnv("NEXT_PUBLIC_COGNITO_REGION", "eu-west-1");

    expect(getAmplifyOutputs().aws_region).toBe("eu-west-1");
  });
});

describe("getAmplifyOutputs identity pool handling", () => {
  it("drops the identity pool fields when no replacement is provided", () => {
    vi.stubEnv("NEXT_PUBLIC_COGNITO_USER_POOL_ID", "us-east-1_StagingPool");
    vi.stubEnv(
      "NEXT_PUBLIC_COGNITO_USER_POOL_CLIENT_ID",
      "staging-client-id-1234567890abcdef",
    );

    const overridden = getAmplifyOutputs();

    expect(overridden.identity_pool_id).toBeUndefined();
    expect(overridden.unauthenticated_identities_enabled).toBeUndefined();
    // And nothing else was dropped along with them.
    expect(Object.keys(overridden).sort()).toEqual(
      Object.keys(outputs.auth)
        .filter((key) => key !== "identity_pool_id")
        .filter((key) => key !== "unauthenticated_identities_enabled")
        .sort(),
    );
  });

  it("keeps an explicitly provided identity pool", () => {
    vi.stubEnv("NEXT_PUBLIC_COGNITO_USER_POOL_ID", "us-east-1_StagingPool");
    vi.stubEnv(
      "NEXT_PUBLIC_COGNITO_USER_POOL_CLIENT_ID",
      "staging-client-id-1234567890abcdef",
    );
    vi.stubEnv(
      "NEXT_PUBLIC_COGNITO_IDENTITY_POOL_ID",
      "us-east-1:00000000-0000-0000-0000-000000000000",
    );

    const overridden = getAmplifyOutputs();

    expect(overridden.identity_pool_id).toBe(
      "us-east-1:00000000-0000-0000-0000-000000000000",
    );
    // unauthenticated_identities_enabled survives with the replacement pool
    // rather than being stripped along with the production identity pool.
    expect(overridden.unauthenticated_identities_enabled).toBe(
      outputs.auth.unauthenticated_identities_enabled,
    );
  });
});

describe("getAmplifyOutputs partial override", () => {
  it("throws when only the pool id is set", () => {
    vi.stubEnv("NEXT_PUBLIC_COGNITO_USER_POOL_ID", "us-east-1_StagingPool");

    expect(() => getAmplifyOutputs()).toThrow(
      "Partial Cognito override: NEXT_PUBLIC_COGNITO_USER_POOL_ID and NEXT_PUBLIC_COGNITO_USER_POOL_CLIENT_ID must be set together.",
    );
  });

  it("throws when only the client id is set", () => {
    vi.stubEnv(
      "NEXT_PUBLIC_COGNITO_USER_POOL_CLIENT_ID",
      "staging-client-id-1234567890abcdef",
    );

    expect(() => getAmplifyOutputs()).toThrow(
      "Partial Cognito override: NEXT_PUBLIC_COGNITO_USER_POOL_ID and NEXT_PUBLIC_COGNITO_USER_POOL_CLIENT_ID must be set together.",
    );
  });

  it("throws when only the identity pool id is set", () => {
    vi.stubEnv(
      "NEXT_PUBLIC_COGNITO_IDENTITY_POOL_ID",
      "us-east-1:00000000-0000-0000-0000-000000000000",
    );

    expect(() => getAmplifyOutputs()).toThrow(
      "Partial Cognito override: NEXT_PUBLIC_COGNITO_USER_POOL_ID and NEXT_PUBLIC_COGNITO_USER_POOL_CLIENT_ID must be set together.",
    );
  });
});
