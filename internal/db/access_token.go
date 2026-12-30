package db

import (
	"context"
	"errors"
	"fmt"
	"strings"

	"github.com/distr-sh/distr/internal/authkey"
	internalctx "github.com/distr-sh/distr/internal/context"
	"github.com/distr-sh/distr/internal/distrerr"
	"github.com/distr-sh/distr/internal/types"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// The column order of the secret row expressions must match the field order of
// types.AccessTokenSecret, because an anonymous record is decoded positionally.
const accessTokenOutputExpr = `
	tok.id, tok.created_at, tok.expires_at, tok.key_is_credential, tok.key_last_used_at,
	tok.last_used_at, tok.label, tok.key,
	tok.user_account_id, tok.organization_id, tok.user_role AS token_user_role,
	tok.scopes,
	CASE WHEN tok.secret_1_hash IS NOT NULL THEN
		(tok.secret_1_hash, tok.secret_1_created_at, tok.secret_1_expires_at, tok.secret_1_last_used_at)
	END AS secret_1,
	CASE WHEN tok.secret_2_hash IS NOT NULL THEN
		(tok.secret_2_hash, tok.secret_2_created_at, tok.secret_2_expires_at, tok.secret_2_last_used_at)
	END AS secret_2
`

var accessTokenWithUserAccountOutputExpr = accessTokenOutputExpr + `,
	(` + userAccountOutputExpr + `) AS user_account,
	oua.user_role,
	oua.customer_organization_id
`

func accessTokenSecretPrefix(slot types.AccessTokenSecretSlot) string {
	if slot == types.AccessTokenSecretSlot1 {
		return "secret_1"
	}
	return "secret_2"
}

func CreateAccessToken(ctx context.Context, token *types.AccessToken) error {
	if token.Secret1 == nil {
		return errors.New("could not create access token: no secret given")
	}
	db := internalctx.GetDb(ctx)
	rows, err := db.Query(
		ctx,
		fmt.Sprintf(
			`INSERT INTO AccessToken AS tok (label, key, user_account_id, organization_id, user_role,
				scopes, secret_1_hash, secret_1_created_at, secret_1_expires_at)
			VALUES (@label, @key, @userAccountId, @orgId, @userRole,
				coalesce(@scopes::ACCESS_TOKEN_SCOPE[], '{}'), @secretHash, now(), @secretExpiresAt)
			RETURNING %v`,
			accessTokenOutputExpr),
		pgx.NamedArgs{
			"label":           token.Label,
			"key":             token.Key[:],
			"userAccountId":   token.UserAccountID,
			"orgId":           token.OrganizationID,
			"userRole":        token.UserRole,
			"scopes":          token.Scopes,
			"secretHash":      token.Secret1.Hash,
			"secretExpiresAt": token.Secret1.ExpiresAt,
		},
	)
	if err != nil {
		return fmt.Errorf("could not create access token: %w", err)
	}
	if res, err := pgx.CollectExactlyOneRow(rows, pgx.RowToStructByName[types.AccessToken]); err != nil {
		return fmt.Errorf("could not create access token: %w", err)
	} else {
		*token = res
		return nil
	}
}

// UpdateAccessTokenLabel changes the only part of a token that is not fixed when it is created and
// returns the token as it is now.
func UpdateAccessTokenLabel(ctx context.Context, id, userID, orgID uuid.UUID, label string) (
	*types.AccessToken, error,
) {
	db := internalctx.GetDb(ctx)
	rows, err := db.Query(
		ctx,
		fmt.Sprintf(
			`UPDATE AccessToken AS tok
			SET label = nullif(@label, '')
			WHERE tok.id = @id AND tok.user_account_id = @userId AND tok.organization_id = @orgId
			RETURNING %v`,
			accessTokenOutputExpr),
		pgx.NamedArgs{"id": id, "userId": userID, "orgId": orgID, "label": label},
	)
	if err != nil {
		return nil, fmt.Errorf("could not update access token: %w", err)
	}
	if result, err := pgx.CollectExactlyOneRow(rows, pgx.RowToStructByName[types.AccessToken]); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			err = distrerr.ErrNotFound
		}
		return nil, fmt.Errorf("could not update access token: %w", err)
	} else {
		return &result, nil
	}
}

// UpdateAccessTokenScopes also removes the role a token may have been created with, so that from then on
// it acts under the role of its owner and only its scopes limit it further.
func UpdateAccessTokenScopes(ctx context.Context, id, userID, orgID uuid.UUID, scopes types.AccessTokenScopes) (
	*types.AccessToken, error,
) {
	db := internalctx.GetDb(ctx)
	rows, err := db.Query(
		ctx,
		fmt.Sprintf(
			`UPDATE AccessToken AS tok
			SET scopes = @scopes::ACCESS_TOKEN_SCOPE[], user_role = NULL
			WHERE tok.id = @id AND tok.user_account_id = @userId AND tok.organization_id = @orgId
			RETURNING %v`,
			accessTokenOutputExpr),
		pgx.NamedArgs{"id": id, "userId": userID, "orgId": orgID, "scopes": scopes},
	)
	if err != nil {
		return nil, fmt.Errorf("could not update access token scopes: %w", err)
	}
	if result, err := pgx.CollectExactlyOneRow(rows, pgx.RowToStructByName[types.AccessToken]); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			err = distrerr.ErrNotFound
		}
		return nil, fmt.Errorf("could not update access token scopes: %w", err)
	} else {
		return &result, nil
	}
}

func DeleteAccessToken(ctx context.Context, id, userID uuid.UUID) error {
	db := internalctx.GetDb(ctx)
	if _, err := db.Exec(
		ctx,
		"DELETE FROM AccessToken WHERE id = @id AND user_account_id = @userId",
		pgx.NamedArgs{"id": id, "userId": userID},
	); err != nil {
		return fmt.Errorf("could not delete token: %w", err)
	}
	return nil
}

func GetAccessTokens(ctx context.Context, userID, orgID uuid.UUID) ([]types.AccessToken, error) {
	db := internalctx.GetDb(ctx)
	rows, err := db.Query(
		ctx,
		fmt.Sprintf(`
			SELECT %v
			FROM AccessToken tok
			WHERE tok.user_account_id = @userId AND tok.organization_id = @orgId`, accessTokenOutputExpr),
		pgx.NamedArgs{"userId": userID, "orgId": orgID},
	)
	if err != nil {
		return nil, fmt.Errorf("error querying access tokens: %w", err)
	}
	if result, err := pgx.CollectRows(rows, pgx.RowToStructByName[types.AccessToken]); err != nil {
		return nil, fmt.Errorf("could not get tokens: %w", err)
	} else {
		return result, nil
	}
}

func GetAccessToken(ctx context.Context, id, userID, orgID uuid.UUID) (*types.AccessToken, error) {
	db := internalctx.GetDb(ctx)
	rows, err := db.Query(
		ctx,
		fmt.Sprintf(`
			SELECT %v
			FROM AccessToken tok
			WHERE tok.id = @id AND tok.user_account_id = @userId AND tok.organization_id = @orgId`,
			accessTokenOutputExpr),
		pgx.NamedArgs{"id": id, "userId": userID, "orgId": orgID},
	)
	if err != nil {
		return nil, fmt.Errorf("error querying access token: %w", err)
	}
	if result, err := pgx.CollectExactlyOneRow(rows, pgx.RowToStructByName[types.AccessToken]); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			err = distrerr.ErrNotFound
		}
		return nil, fmt.Errorf("could not get token: %w", err)
	} else {
		return &result, nil
	}
}

// AuthenticateAccessToken returns the token the given credential authenticates, and records the use
// on the token and on the secret that matched. A secret needs no salt, so its hash is a value the
// database can compare, which is why verification, expiration and the usage timestamps are a single
// statement: a secret deleted or expired while the request is on its way can then not authenticate
// it. distrerr.ErrNotFound means the credential is not valid, without saying which part of it was
// wrong. The comparison is deliberately not constant-time, unlike one against a password hash,
// because a digest of CSPRNG output only helps somebody who can invert SHA-256.
func AuthenticateAccessToken(ctx context.Context, token authkey.Token) (
	*types.AccessTokenWithUserAccount, error,
) {
	db := internalctx.GetDb(ctx)
	key := token.Key()
	args := pgx.NamedArgs{"key": key[:]}
	// A key that is a credential of its own is only accepted when no secret is presented for it, and
	// carries its own expiration and last use, since a secret of the same token has its own.
	secretExpr := ", key_last_used_at = now()"
	secretCondition := `tok.key_is_credential
		AND (tok.expires_at IS NULL OR tok.expires_at > now())`
	if secure, ok := token.(authkey.SecureToken); ok {
		secretExpr = ""
		matches := make([]string, 0, len(types.AccessTokenSecretSlots))
		for _, slot := range types.AccessTokenSecretSlots {
			prefix := accessTokenSecretPrefix(slot)
			secretExpr += fmt.Sprintf(
				`, %[1]v_last_used_at = CASE WHEN tok.%[1]v_hash = @hash
					THEN now() ELSE tok.%[1]v_last_used_at END`, prefix)
			matches = append(matches, fmt.Sprintf(
				`(tok.%[1]v_hash = @hash AND (tok.%[1]v_expires_at IS NULL OR tok.%[1]v_expires_at > now()))`,
				prefix))
		}
		secretCondition = strings.Join(matches, " OR ")
		args["hash"] = secure.Secret().Hash()
	}

	rows, err := db.Query(
		ctx,
		fmt.Sprintf(
			`UPDATE AccessToken AS tok
			SET last_used_at = now()%v
			FROM UserAccount u, Organization_UserAccount oua
			WHERE tok.key = @key
				AND u.id = tok.user_account_id
				AND oua.user_account_id = tok.user_account_id AND oua.organization_id = tok.organization_id
				AND (%v)
			RETURNING %v`,
			secretExpr, secretCondition, accessTokenWithUserAccountOutputExpr,
		),
		args,
	)
	if err != nil {
		return nil, fmt.Errorf("error querying access token: %w", err)
	}
	if result, err := pgx.CollectExactlyOneRow(rows, pgx.RowToStructByName[types.AccessTokenWithUserAccount]); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			err = distrerr.ErrNotFound
		}
		return nil, fmt.Errorf("could not get token: %w", err)
	} else {
		return &result, nil
	}
}

// CreateAccessTokenSecret fills the given slot and returns distrerr.ErrConflict if it is
// already occupied, so that a concurrent request can never overwrite a secret that is in use.
// It also clears the expiration of the token itself, which only ever belonged to a token that
// predates secrets: from here on the token expires with the secrets it now has.
func CreateAccessTokenSecret(
	ctx context.Context,
	id, userID, orgID uuid.UUID,
	slot types.AccessTokenSecretSlot,
	secret types.AccessTokenSecret,
) (*types.AccessToken, error) {
	db := internalctx.GetDb(ctx)
	prefix := accessTokenSecretPrefix(slot)
	rows, err := db.Query(
		ctx,
		fmt.Sprintf(
			`UPDATE AccessToken AS tok
			SET %[1]v_hash = @hash, %[1]v_created_at = now(), %[1]v_expires_at = @expiresAt,
				%[1]v_last_used_at = NULL
			WHERE tok.id = @id AND tok.user_account_id = @userId AND tok.organization_id = @orgId
				AND tok.%[1]v_hash IS NULL
				AND num_nonnulls(tok.secret_1_hash, tok.secret_2_hash)
					+ tok.key_is_credential::INT < 2
			RETURNING %[2]v`,
			prefix, accessTokenOutputExpr,
		),
		pgx.NamedArgs{
			"id":        id,
			"userId":    userID,
			"orgId":     orgID,
			"hash":      secret.Hash,
			"expiresAt": secret.ExpiresAt,
		},
	)
	if err != nil {
		return nil, fmt.Errorf("could not create access token secret: %w", err)
	}
	if result, err := pgx.CollectExactlyOneRow(rows, pgx.RowToStructByName[types.AccessToken]); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			err = distrerr.ErrConflict
		}
		return nil, fmt.Errorf("could not create access token secret: %w", err)
	} else {
		return &result, nil
	}
}

// DeleteAccessTokenSecret clears the given slot. It requires the other slot to be filled,
// because a token whose last secret was removed would fall back to authenticating on its key
// alone. Deleting the last secret returns distrerr.ErrConflict.
func DeleteAccessTokenSecret(
	ctx context.Context,
	id, userID, orgID uuid.UUID,
	slot types.AccessTokenSecretSlot,
) error {
	db := internalctx.GetDb(ctx)
	prefix := accessTokenSecretPrefix(slot)
	cmd, err := db.Exec(
		ctx,
		fmt.Sprintf(
			`UPDATE AccessToken AS tok
			SET %[1]v_hash = NULL, %[1]v_created_at = NULL, %[1]v_expires_at = NULL,
				%[1]v_last_used_at = NULL
			WHERE tok.id = @id AND tok.user_account_id = @userId AND tok.organization_id = @orgId
				AND tok.%[1]v_hash IS NOT NULL
				AND (tok.%[2]v_hash IS NOT NULL OR tok.key_is_credential)`,
			prefix, accessTokenSecretPrefix(slot.Other()),
		),
		pgx.NamedArgs{"id": id, "userId": userID, "orgId": orgID},
	)
	if err != nil {
		return fmt.Errorf("could not delete access token secret: %w", err)
	} else if cmd.RowsAffected() == 0 {
		return distrerr.ErrConflict
	}
	return nil
}

// RetireAccessTokenKeyCredential stops the key from authenticating on its own, which is how a token
// issued before secrets existed is migrated once a secret has taken over. The key itself stays, as
// it identifies the row for every credential of it.
func RetireAccessTokenKeyCredential(ctx context.Context, id, userID, orgID uuid.UUID) error {
	db := internalctx.GetDb(ctx)
	cmd, err := db.Exec(
		ctx,
		`UPDATE AccessToken AS tok
		SET key_is_credential = false, expires_at = NULL, key_last_used_at = NULL
		WHERE tok.id = @id AND tok.user_account_id = @userId AND tok.organization_id = @orgId
			AND tok.key_is_credential
			AND num_nonnulls(tok.secret_1_hash, tok.secret_2_hash) > 0`,
		pgx.NamedArgs{"id": id, "userId": userID, "orgId": orgID},
	)
	if err != nil {
		return fmt.Errorf("could not retire access token key: %w", err)
	} else if cmd.RowsAffected() == 0 {
		return distrerr.ErrConflict
	}
	return nil
}

func DeleteAccessTokensOfUserInOrg(ctx context.Context, userID, orgID uuid.UUID) error {
	db := internalctx.GetDb(ctx)
	if _, err := db.Exec(
		ctx,
		"DELETE FROM AccessToken WHERE user_account_id = @userId AND organization_id = @orgId",
		pgx.NamedArgs{"userId": userID, "orgId": orgID},
	); err != nil {
		return fmt.Errorf("could not delete tokens: %w", err)
	}
	return nil
}
