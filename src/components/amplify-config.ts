// Copyright (c) 2024 Streetlives, Inc.
//
// Use of this source code is governed by an MIT-style
// license that can be found in the LICENSE file or at
// https://opensource.org/licenses/MIT.

import { Amplify } from "aws-amplify";
import outputs from "@/amplify/amplify_outputs.json";

// The identity-pool fields become optional: aws-amplify v6's fetchAuthSession
// skips the credentials provider when no identity pool is configured, so an
// overridden user pool can run without one. An override must strip them when
// no identity pool is provided, though - a staging user pool paired with the
// checked-in production identity pool silently breaks fetchAuthSession.
type CognitoAuthOutputs = Omit<
  typeof outputs.auth,
  "identity_pool_id" | "unauthenticated_identities_enabled"
> & {
  identity_pool_id?: string;
  unauthenticated_identities_enabled?: boolean;
};

// The env vars are read inside the function body rather than at module scope
// so tests can stub them with vi.stubEnv; the NEXT_PUBLIC_ prefix still has
// Next.js inline the values into the compiled output at build time.
export function getAmplifyOutputs(): CognitoAuthOutputs {
  const userPoolId = process.env.NEXT_PUBLIC_COGNITO_USER_POOL_ID;
  const userPoolClientId = process.env.NEXT_PUBLIC_COGNITO_USER_POOL_CLIENT_ID;
  const identityPoolId = process.env.NEXT_PUBLIC_COGNITO_IDENTITY_POOL_ID;

  if (!userPoolId && !userPoolClientId && !identityPoolId) {
    return outputs.auth;
  }

  if (!userPoolId || !userPoolClientId) {
    throw new Error(
      "Partial Cognito override: NEXT_PUBLIC_COGNITO_USER_POOL_ID and NEXT_PUBLIC_COGNITO_USER_POOL_CLIENT_ID must be set together.",
    );
  }

  const config: CognitoAuthOutputs = {
    ...outputs.auth,
    user_pool_id: userPoolId,
    user_pool_client_id: userPoolClientId,
    aws_region:
      process.env.NEXT_PUBLIC_COGNITO_REGION ?? outputs.auth.aws_region,
  };

  if (identityPoolId) {
    config.identity_pool_id = identityPoolId;
  } else {
    delete config.identity_pool_id;
    delete config.unauthenticated_identities_enabled;
  }

  return config;
}

export function configureAmplify() {
  Amplify.configure({ ...outputs, auth: getAmplifyOutputs() });
}
