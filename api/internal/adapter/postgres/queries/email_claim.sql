-- A claim is live while neither completed_at nor closed_at is set. The
-- live-ness guard sits in each statement, not the caller, so a read/write
-- race is settled by the row count.

-- CloseOpenEmailClaimsForUser supersedes the person's earlier request; the
-- partial unique index allows only one open row per user.
-- name: CloseOpenEmailClaimsForUser :exec
UPDATE email_claims SET closed_at = $2, password_hash = NULL
WHERE user_id = $1 AND completed_at IS NULL AND closed_at IS NULL;

-- name: CreateEmailClaim :one
INSERT INTO email_claims (user_id, email, password_hash, approve_token_hash, approve_expires_at, created_at)
VALUES ($1, $2, $3, $4, $5, $6)
RETURNING id;

-- name: GetEmailClaim :one
SELECT id, user_id, email, password_hash, approve_expires_at, approved_at,
       (verify_token_hash IS NOT NULL)::boolean AS has_verify_token,
       verify_expires_at, completed_at, closed_at
FROM email_claims WHERE id = $1;

-- name: GetLiveEmailClaimByApproveToken :one
SELECT id, user_id, email, password_hash, approve_expires_at, approved_at,
       (verify_token_hash IS NOT NULL)::boolean AS has_verify_token,
       verify_expires_at, completed_at, closed_at
FROM email_claims
WHERE approve_token_hash = $1
  AND approved_at IS NULL AND completed_at IS NULL AND closed_at IS NULL
  AND approve_expires_at > $2;

-- ApproveEmailClaim is the single-use gate for the approve link. The verify
-- token is NULL on the taken-address branch, but verify_expires_at is set
-- either way.
-- name: ApproveEmailClaim :one
UPDATE email_claims
SET approved_at = $2, verify_token_hash = $3, verify_expires_at = $4
WHERE approve_token_hash = $1
  AND approved_at IS NULL AND completed_at IS NULL AND closed_at IS NULL
  AND approve_expires_at > $2
RETURNING id, user_id, email, password_hash, approve_expires_at, approved_at,
          (verify_token_hash IS NOT NULL)::boolean AS has_verify_token,
          verify_expires_at, completed_at, closed_at;

-- name: GetLiveEmailClaimByVerifyToken :one
SELECT id, user_id, email, password_hash, approve_expires_at, approved_at,
       (verify_token_hash IS NOT NULL)::boolean AS has_verify_token,
       verify_expires_at, completed_at, closed_at
FROM email_claims
WHERE verify_token_hash = $1
  AND approved_at IS NOT NULL AND completed_at IS NULL AND closed_at IS NULL
  AND verify_expires_at > $2;

-- CompleteEmailClaim spends the verify token: the guard and the stamp are
-- one statement, so of two clicks on the link exactly one gets a row. It
-- hands back password_hash because the caller still has to copy it onto
-- the user; ClearEmailClaimPassword removes it afterwards. verify_token_hash
-- is kept, because a completed row must still show it had a token.
-- name: CompleteEmailClaim :one
UPDATE email_claims SET completed_at = $2
WHERE verify_token_hash = $1
  AND approved_at IS NOT NULL AND completed_at IS NULL AND closed_at IS NULL
  AND verify_expires_at > $2
RETURNING id, user_id, email, password_hash, approve_expires_at, approved_at,
          (verify_token_hash IS NOT NULL)::boolean AS has_verify_token,
          verify_expires_at, completed_at, closed_at;

-- name: ClearEmailClaimPassword :exec
UPDATE email_claims SET password_hash = NULL WHERE id = $1;

-- CloseEmailClaim is idempotent: a claim already completed or closed is
-- left as it is, and the password hash is gone either way.
-- name: CloseEmailClaim :exec
UPDATE email_claims SET closed_at = $2, password_hash = NULL
WHERE id = $1 AND completed_at IS NULL AND closed_at IS NULL;

-- name: CountEmailClaimsSince :one
SELECT count(*) FROM email_claims WHERE user_id = $1 AND created_at >= $2;

-- PruneEmailClaims removes rows that finished, or whose last expiry passed,
-- before the cutoff.
-- name: PruneEmailClaims :execrows
DELETE FROM email_claims
WHERE completed_at < $1
   OR closed_at < $1
   OR (completed_at IS NULL AND closed_at IS NULL
       AND GREATEST(approve_expires_at, COALESCE(verify_expires_at, approve_expires_at)) < $1);
