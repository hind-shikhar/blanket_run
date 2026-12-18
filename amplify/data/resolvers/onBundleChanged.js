// Subscription passthrough. No enhanced filter: ClaimBundleResult carries no
// `city` field to filter on, and v1 is one city (§11). The client filters.
// OWNER: Aaryaa.
export function request() {
  return { payload: null };
}

export function response() {
  return null;
}
