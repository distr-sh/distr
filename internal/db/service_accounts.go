package db

import (
	"context"
	"errors"
	"fmt"

	internalctx "github.com/distr-sh/distr/internal/context"
	"github.com/distr-sh/distr/internal/distrerr"
	"github.com/distr-sh/distr/internal/types"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

const serviceAccountFromExpr = `
	AccessToken tok
		INNER JOIN UserAccount u ON u.id = tok.user_account_id AND u.email IS NULL
		INNER JOIN Organization_UserAccount oua
			ON oua.user_account_id = tok.user_account_id AND oua.organization_id = tok.organization_id
`

// GetServiceAccounts returns the service accounts of the customer organization, or the vendor's own
// if there is none.
func GetServiceAccounts(ctx context.Context, orgID uuid.UUID, customerOrgID *uuid.UUID) (
	[]types.AccessTokenWithUserAccount, error,
) {
	db := internalctx.GetDb(ctx)
	rows, err := db.Query(ctx,
		`SELECT `+accessTokenWithUserAccountOutputExpr+`
		FROM `+serviceAccountFromExpr+`
		WHERE tok.organization_id = @orgId
			AND oua.customer_organization_id IS NOT DISTINCT FROM @customerOrgId::UUID
		ORDER BY u.name`,
		pgx.NamedArgs{"orgId": orgID, "customerOrgId": customerOrgID},
	)
	if err != nil {
		return nil, fmt.Errorf("could not query service accounts: %w", err)
	}
	result, err := pgx.CollectRows(rows, pgx.RowToStructByName[types.AccessTokenWithUserAccount])
	if err != nil {
		return nil, fmt.Errorf("could not collect service accounts: %w", err)
	}
	return result, nil
}

// GetServiceAccount takes the ID of the user account, not the one of its token.
func GetServiceAccount(ctx context.Context, id, orgID uuid.UUID) (*types.AccessTokenWithUserAccount, error) {
	db := internalctx.GetDb(ctx)
	rows, err := db.Query(ctx,
		`SELECT `+accessTokenWithUserAccountOutputExpr+`
		FROM `+serviceAccountFromExpr+`
		WHERE u.id = @id AND tok.organization_id = @orgId`,
		pgx.NamedArgs{"id": id, "orgId": orgID},
	)
	if err != nil {
		return nil, fmt.Errorf("could not query service account: %w", err)
	}
	result, err := pgx.CollectExactlyOneRow(rows, pgx.RowToAddrOfStructByName[types.AccessTokenWithUserAccount])
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, distrerr.ErrNotFound
	} else if err != nil {
		return nil, fmt.Errorf("could not collect service account: %w", err)
	}
	return result, nil
}

// CreateServiceAccount creates the account together with its membership and its only token, whose
// owner it sets. It returns distrerr.ErrConflict if the name is taken.
func CreateServiceAccount(
	ctx context.Context,
	name string,
	customerOrgID *uuid.UUID,
	token types.AccessToken,
) (*types.AccessTokenWithUserAccount, error) {
	var result *types.AccessTokenWithUserAccount
	err := RunTx(ctx, func(ctx context.Context) error {
		if err := reserveServiceAccountName(ctx, name, token.OrganizationID, customerOrgID, nil); err != nil {
			return err
		} else if id, err := insertServiceAccount(ctx, name); err != nil {
			return err
		} else if err := CreateUserAccountOrganizationAssignment(
			ctx, id, token.OrganizationID, types.UserRoleAdmin, customerOrgID, nil,
		); err != nil {
			return fmt.Errorf("could not create membership of service account: %w", err)
		} else {
			token.UserAccountID = id
			if err := CreateAccessToken(ctx, &token); err != nil {
				return err
			}
			result, err = GetServiceAccount(ctx, id, token.OrganizationID)
			return err
		}
	})
	return result, err
}

func insertServiceAccount(ctx context.Context, name string) (uuid.UUID, error) {
	db := internalctx.GetDb(ctx)
	rows, err := db.Query(ctx,
		`INSERT INTO UserAccount (name) VALUES (@name) RETURNING id`,
		pgx.NamedArgs{"name": name},
	)
	if err != nil {
		return uuid.Nil, fmt.Errorf("could not create service account: %w", err)
	} else if id, err := pgx.CollectExactlyOneRow(rows, pgx.RowTo[uuid.UUID]); err != nil {
		return uuid.Nil, fmt.Errorf("could not create service account: %w", err)
	} else {
		return id, nil
	}
}

// RenameServiceAccount returns distrerr.ErrConflict if the name is taken.
func RenameServiceAccount(
	ctx context.Context,
	id, orgID uuid.UUID,
	customerOrgID *uuid.UUID,
	name string,
) error {
	return RunTx(ctx, func(ctx context.Context) error {
		if err := reserveServiceAccountName(ctx, name, orgID, customerOrgID, &id); err != nil {
			return err
		}
		db := internalctx.GetDb(ctx)
		cmd, err := db.Exec(ctx,
			`UPDATE UserAccount SET name = @name WHERE id = @id AND email IS NULL`,
			pgx.NamedArgs{"id": id, "name": name},
		)
		if err != nil {
			return fmt.Errorf("could not rename service account: %w", err)
		} else if cmd.RowsAffected() == 0 {
			return distrerr.ErrNotFound
		}
		return nil
	})
}

// reserveServiceAccountName returns distrerr.ErrConflict if another service account of the same
// owner has the name, and otherwise keeps it free until the transaction it has to run in ends. A
// unique constraint cannot do this, since the name and its owner are in different tables.
func reserveServiceAccountName(
	ctx context.Context,
	name string,
	orgID uuid.UUID,
	customerOrgID *uuid.UUID,
	exceptID *uuid.UUID,
) error {
	db := internalctx.GetDb(ctx)
	// Advisory locks share one namespace instance-wide, hence the entity prefix in the key.
	if _, err := db.Exec(ctx,
		`SELECT pg_advisory_xact_lock(hashtextextended('ServiceAccount:' || @orgId::TEXT, 0))`,
		pgx.NamedArgs{"orgId": orgID},
	); err != nil {
		return fmt.Errorf("could not lock service account names: %w", err)
	}
	rows, err := db.Query(ctx,
		`SELECT EXISTS (
			SELECT 1
			FROM UserAccount u
			INNER JOIN Organization_UserAccount oua ON oua.user_account_id = u.id
			WHERE u.email IS NULL
				AND u.name = @name
				AND u.id IS DISTINCT FROM @exceptId::UUID
				AND oua.organization_id = @orgId
				AND oua.customer_organization_id IS NOT DISTINCT FROM @customerOrgId::UUID
		)`,
		pgx.NamedArgs{"name": name, "exceptId": exceptID, "orgId": orgID, "customerOrgId": customerOrgID},
	)
	if err != nil {
		return fmt.Errorf("could not query service account names: %w", err)
	} else if taken, err := pgx.CollectExactlyOneRow(rows, pgx.RowTo[bool]); err != nil {
		return fmt.Errorf("could not check service account name: %w", err)
	} else if taken {
		return distrerr.ErrConflict
	}
	return nil
}

// DeleteServiceAccount keeps the user account itself, so that what the service account did stays
// attributed to its name until DeleteUserAccountsOlderThan removes it.
func DeleteServiceAccount(ctx context.Context, id, orgID uuid.UUID) error {
	return RunTx(ctx, func(ctx context.Context) error {
		if err := DeleteAccessTokensOfUserInOrg(ctx, id, orgID); err != nil {
			return err
		} else if err := DeleteUserAccountFromOrganization(ctx, id, orgID); err != nil {
			return fmt.Errorf("could not delete membership of service account: %w", err)
		} else {
			return nil
		}
	})
}
