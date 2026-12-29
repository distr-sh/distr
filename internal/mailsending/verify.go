package mailsending

import (
	"context"
	"errors"
	"fmt"

	"github.com/distr-sh/distr/internal/authjwt"
	internalctx "github.com/distr-sh/distr/internal/context"
	"github.com/distr-sh/distr/internal/customdomains"
	"github.com/distr-sh/distr/internal/custommail"
	"github.com/distr-sh/distr/internal/db"
	"github.com/distr-sh/distr/internal/distrerr"
	"github.com/distr-sh/distr/internal/mailtemplates"
	"github.com/distr-sh/distr/internal/types"
	"github.com/go-mailx/mailx"
	"github.com/google/uuid"
	"go.uber.org/zap"
)

func SendUserVerificationMail(
	ctx context.Context,
	userAccount types.UserAccount,
	org types.Organization,
	customerOrgID *uuid.UUID,
	greetWithOrgName bool,
) error {
	log := internalctx.GetLogger(ctx)

	branding, err := db.GetOrganizationBranding(ctx, org.ID)
	if err != nil && !errors.Is(err, distrerr.ErrNotFound) {
		return fmt.Errorf("failed to get organization branding for verification mail: %w", err)
	}

	owb := types.OrganizationWithBranding{Organization: org, Branding: branding}

	mailer, from, err := custommail.MailerAndFromAddressForUserAccount(ctx, userAccount, owb)
	if err != nil {
		return fmt.Errorf("failed to resolve mailer and from address for verification mail: %w", err)
	}

	host, err := customdomains.UserAccountDomainOrDefault(ctx, userAccount, owb, customerOrgID)
	if err != nil {
		return fmt.Errorf("failed to resolve host for verification mail: %w", err)
	}

	// TODO: Should probably use a different mechanism for invite tokens but for now this should work OK
	if _, token, err := authjwt.GenerateVerificationTokenValidFor(userAccount); err != nil {
		log.Error("could not generate verification token for email verification", zap.Error(err))
		return err
	} else {
		if err := mailer.Send(ctx,
			mailx.To(userAccount.Email),
			mailx.From(*from),
			mailx.Subject("Verify your Distr account"),
			mailtemplates.VerifyEmail(ctx, userAccount, owb, host, token, greetWithOrgName),
		); err != nil {
			log.Error(
				"could not send verification mail",
				zap.Error(err),
				zap.String("user", userAccount.Email),
			)
			return err
		} else {
			log.Info("verification mail has been sent", zap.String("user", userAccount.Email))
			return nil
		}
	}
}
