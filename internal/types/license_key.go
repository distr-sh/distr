package types

import (
	"encoding/json"
	"time"

	"github.com/google/uuid"
)

type LicenseKey struct {
	ID                     uuid.UUID       `db:"id"                      json:"id"`
	CreatedAt              time.Time       `db:"created_at"              json:"createdAt"`
	Name                   string          `db:"name"                    json:"name"`
	Description            *string         `db:"description"             json:"description,omitempty"`
	Payload                json.RawMessage `db:"payload"                 json:"payload,omitempty"`
	NotBefore              *time.Time      `db:"not_before"              json:"notBefore,omitempty"`
	ExpiresAt              *time.Time      `db:"expires_at"              json:"expiresAt,omitempty"`
	LastRevisedAt          *time.Time      `db:"last_revised_at"         json:"lastRevisedAt,omitempty"`
	OrganizationID         uuid.UUID       `db:"organization_id"         json:"-"`
	CustomerOrganizationID *uuid.UUID      `db:"customer_organization_id" json:"customerOrganizationId,omitempty"`
	LicenseTemplateID      *uuid.UUID      `db:"license_template_id"     json:"licenseTemplateId,omitempty"`
}

type LicenseKeyEventType string

const (
	LicenseKeyEventCreated LicenseKeyEventType = "created"
	LicenseKeyEventRevised LicenseKeyEventType = "revised"
)

// LicenseKeyEvent is a revision of a license key with what an activity feed shows.
type LicenseKeyEvent struct {
	ID                     uuid.UUID           `db:"id"`
	LicenseKeyID           uuid.UUID           `db:"license_key_id"`
	CreatedAt              time.Time           `db:"created_at"`
	Name                   string              `db:"name"`
	CustomerOrganizationID uuid.UUID           `db:"customer_organization_id"`
	Event                  LicenseKeyEventType `db:"event"`
}

type LicenseKeyRevision struct {
	ID           uuid.UUID       `db:"id"             json:"id"`
	CreatedAt    time.Time       `db:"created_at"     json:"createdAt"`
	LicenseKeyID uuid.UUID       `db:"license_key_id" json:"-"`
	NotBefore    time.Time       `db:"not_before"     json:"notBefore"`
	ExpiresAt    time.Time       `db:"expires_at"     json:"expiresAt"`
	Payload      json.RawMessage `db:"payload"        json:"payload"`
}
