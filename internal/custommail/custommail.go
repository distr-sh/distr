// Package custommail resolves the mail transport and sender address to use for mails sent on
// behalf of an organization. An organization may configure its own SMTP server, which overrides
// the instance mailer built from the MAILER_* environment variables.
package custommail

import (
	"context"
	"errors"
	"fmt"
	"net/mail"

	internalctx "github.com/distr-sh/distr/internal/context"
	"github.com/distr-sh/distr/internal/db"
	"github.com/distr-sh/distr/internal/distrerr"
	"github.com/distr-sh/distr/internal/env"
	"github.com/distr-sh/distr/internal/types"
	"github.com/distr-sh/distr/internal/userauth"
	"github.com/go-mailx/mailx"
	smtp "github.com/go-mailx/mailx-smtp"
	"github.com/google/uuid"
)

// An error is never turned into a fallback to the instance mailer: that one sends from a domain
// the organization's sender address does not belong to, which fails SPF/DKIM/DMARC.
func MailerForOrganization(ctx context.Context, orgID uuid.UUID) (*mailx.Mailer, error) {
	config, err := configuration(ctx, orgID)
	if err != nil {
		return nil, err
	} else if config == nil {
		return internalctx.GetMailer(ctx), nil
	}
	return MailerForConfiguration(*config)
}

// MailerAndFromAddressForUserAccount is for mails about the account of user, such as an invitation or an email
// verification. An account is shared by all organizations of its user, so an organization sends these mails through
// its own SMTP server only if the user belongs to no other one.
func MailerAndFromAddressForUserAccount(
	ctx context.Context,
	user types.UserAccount,
	org types.OrganizationWithBranding,
) (*mailx.Mailer, *mail.Address, error) {
	if onlyOrg, err := userauth.OnlyOrganization(ctx, user); err != nil {
		return nil, nil, err
	} else if onlyOrg == nil || onlyOrg.ID != org.ID {
		from, err := brandingFromAddressOrDefault(org.Branding)
		return internalctx.GetMailer(ctx), from, err
	} else if mailer, err := MailerForOrganization(ctx, org.ID); err != nil {
		return nil, nil, err
	} else {
		from, err := FromAddressOrDefault(ctx, org.ID, org.Branding)
		return mailer, from, err
	}
}

// MailerForConfiguration does not consult the database, so that a configuration can be tested
// before it is stored.
func MailerForConfiguration(config types.CustomEmailConfiguration) (*mailx.Mailer, error) {
	adapter, err := smtp.New(smtp.Config{
		Host:        config.SMTPHost,
		Port:        config.SMTPPort,
		Username:    string(config.SMTPUsername),
		Password:    string(config.SMTPPassword),
		ImplicitTLS: config.SMTPImplicitTLS,
		TLSPolicy:   smtp.TLSOpportunistic,
	})
	if err != nil {
		return nil, fmt.Errorf("could not create mailer for custom email configuration: %w", err)
	}
	return &mailx.Mailer{MailerAdapter: adapter, Config: &mailx.MailerConfig{
		FromAddressSrc: []mailx.FromAddressFunc{
			mailx.MailOverrideFromAddress(),
			mailx.StaticFromAddress(config.FromAddress),
		},
	}}, nil
}

func FromAddressOrDefault(
	ctx context.Context,
	orgID uuid.UUID,
	b *types.OrganizationBranding,
) (*mail.Address, error) {
	config, err := configuration(ctx, orgID)
	if err != nil {
		return nil, err
	} else if config != nil {
		return mail.ParseAddress(config.FromAddress)
	}
	return brandingFromAddressOrDefault(b)
}

func brandingFromAddressOrDefault(b *types.OrganizationBranding) (*mail.Address, error) {
	if b != nil && b.EmailFromAddress != nil {
		return mail.ParseAddress(*b.EmailFromAddress)
	}
	return new(env.GetMailerConfig().FromAddress), nil
}

// A disabled configuration is reported as none, so that callers fall back to the instance mailer.
func configuration(ctx context.Context, orgID uuid.UUID) (*types.CustomEmailConfiguration, error) {
	config, err := db.GetCustomEmailConfiguration(ctx, orgID)
	if errors.Is(err, distrerr.ErrNotFound) {
		return nil, nil
	} else if err != nil {
		return nil, err
	} else if !config.Enabled {
		return nil, nil
	}
	return config, nil
}
