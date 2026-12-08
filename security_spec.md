# DRAINAGEX Firestore Security Specification

## Data Invariants
1. A `users/{userId}` document belongs exclusively to `request.auth.uid == userId`, requires `email_verified == true`, and stores user profile details isolated from public reads.
2. A `drainageNetworks/{networkId}` document cannot exist without a valid `ownerId == request.auth.uid`, valid coordinate bounds (`latitude` in `[-90, 90]`, `longitude` in `[-180, 180]`), bounded `nodes` (`<= 60`) and `edges` (`<= 120`), and server-enforced `createdAt == request.time`.
3. A `simulationRecords/{recordId}` document cannot exist without a valid `ownerId == request.auth.uid`, an allowed `mode` (`live-weather`, `custom-rainfall`, `disaster`), non-negative hydraulic metrics, and server-enforced `createdAt == request.time`.
4. `ownerId` and `createdAt` are immutable after document creation.

## Dirty Dozen Adversarial Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated read/write**: Read or write any collection with `request.auth == null`.
2. **Unverified email write**: Create a `drainageNetworks` doc with `request.auth.token.email_verified == false`.
3. **Cross-user impersonation**: Create a `drainageNetworks` doc with `ownerId: "victim_uid"` while authenticated as `"attacker_uid"`.
4. **Shadow field injection**: Create a `drainageNetworks` doc with an extra ghost key `isOfficialMunicipalData: true`.
5. **Oversized document ID**: Create `drainageNetworks/{id}` where `id` exceeds 128 characters or contains spaces/slashes.
6. **Timestamp spoofing**: Create a `simulationRecords` doc with a backdated `createdAt` not equal to `request.time`.
7. **Owner mutation on update**: Update an existing `drainageNetworks` doc attempting to change `ownerId`.
8. **CreatedAt mutation on update**: Update an existing `drainageNetworks` doc attempting to alter `createdAt`.
9. **Unbounded array DoS**: Create a `drainageNetworks` doc with 61 nodes or 121 edges.
10. **Invalid enum value**: Create a `simulationRecords` doc with `mode: "arbitrary_mode"`.
11. **PII cross-read**: Read `users/{otherUid}` as a different authenticated user.
12. **Unfiltered collection list**: Attempt `list` on `drainageNetworks` or `simulationRecords` without `where('ownerId', '==', request.auth.uid)`.
