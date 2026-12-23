package svc

import (
	"context"
	"fmt"
	"time"

	"github.com/distr-sh/distr/internal/buildconfig"
	"github.com/distr-sh/distr/internal/env"
	"github.com/exaring/otelpgx"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"go.opentelemetry.io/otel/codes"
	semconv "go.opentelemetry.io/otel/semconv/v1.40.0"
	"go.opentelemetry.io/otel/trace"
	"go.uber.org/zap"
)

type loggingQueryTracer struct {
	log *zap.Logger
}

var _ pgx.QueryTracer = &loggingQueryTracer{}

func (tracer *loggingQueryTracer) TraceQueryStart(
	ctx context.Context,
	_ *pgx.Conn,
	data pgx.TraceQueryStartData,
) context.Context {
	tracer.log.Debug("executing query", zap.String("sql", data.SQL), zap.Any("args", data.Args))
	return ctx
}

func (tracer *loggingQueryTracer) TraceQueryEnd(ctx context.Context, conn *pgx.Conn, data pgx.TraceQueryEndData) {
}

// Taking an idle connection from the pool takes microseconds, so an acquire above this threshold had to wait for an
// exhausted pool or to open a connection.
const slowAcquireThreshold = 5 * time.Millisecond

type acquireStartKey struct{}

// slowAcquireTracer replaces the acquire spans of otelpgx, which add one span per query, with a span for slow or
// failed acquires only. Since that span is created once the acquire has ended, the connect span and the queries of
// AfterConnect are not nested under it.
type slowAcquireTracer struct {
	*otelpgx.Tracer
	tracer trace.Tracer
}

var _ pgxpool.AcquireTracer = &slowAcquireTracer{}

func (t *slowAcquireTracer) TraceAcquireStart(
	ctx context.Context,
	_ *pgxpool.Pool,
	_ pgxpool.TraceAcquireStartData,
) context.Context {
	return context.WithValue(ctx, acquireStartKey{}, time.Now())
}

func (t *slowAcquireTracer) TraceAcquireEnd(ctx context.Context, _ *pgxpool.Pool, data pgxpool.TraceAcquireEndData) {
	start, ok := ctx.Value(acquireStartKey{}).(time.Time)
	if !ok || !trace.SpanFromContext(ctx).IsRecording() {
		return
	}
	end := time.Now()
	if data.Err == nil && end.Sub(start) < slowAcquireThreshold {
		return
	}
	_, span := t.tracer.Start(ctx, "pool.acquire",
		trace.WithSpanKind(trace.SpanKindClient),
		trace.WithTimestamp(start),
		trace.WithAttributes(semconv.DBSystemNamePostgreSQL),
	)
	if data.Err != nil {
		span.RecordError(data.Err)
		span.SetStatus(codes.Error, data.Err.Error())
	}
	span.End(trace.WithTimestamp(end))
}

func (r *Registry) GetDbPool() *pgxpool.Pool {
	return r.dbPool
}

func (r *Registry) GetDbReadonlyPool() *pgxpool.Pool {
	return r.dbReadonlyPool
}

func (reg *Registry) createDBPool(ctx context.Context) (*pgxpool.Pool, error) {
	return reg.createDBPoolFor(ctx, env.DatabaseUrl(), env.DatabaseMaxConns())
}

// createDBReadonlyPool creates a connection pool for the optional read-only database. When no
// read-only URL is configured, it returns nil and callers should keep using the primary pool.
func (reg *Registry) createDBReadonlyPool(ctx context.Context) (*pgxpool.Pool, error) {
	readonlyUrl := env.DatabaseReadonlyUrl()
	if readonlyUrl == nil {
		reg.logger.Info("no read-only database configured, using primary db pool for all queries")
		return nil, nil
	}
	reg.logger.Info("setting up read-only db pool")
	return reg.createDBPoolFor(ctx, *readonlyUrl, env.DatabaseReadonlyMaxConns())
}

func (reg *Registry) createDBPoolFor(ctx context.Context, url string, maxConns *int) (*pgxpool.Pool, error) {
	config, err := pgxpool.ParseConfig(url)
	if err != nil {
		return nil, err
	}
	config.AfterConnect = func(ctx context.Context, conn *pgx.Conn) error {
		// Every custom type used as a query parameter or scanned into a Go value needs a codec
		// here, otherwise pgx cannot encode it for the OID the server deduced. An array type is
		// resolved through its element type, so the `_`-prefixed names must follow theirs.
		typeNames := []string{
			"DEPLOYMENT_TYPE",
			"USER_ROLE",
			"HELM_CHART_TYPE",
			"DEPLOYMENT_STATUS_TYPE",
			"DEPLOYMENT_REVISION_TRIGGER",
			"DEPLOYMENT_CONFIGURATION_MODE",
			"FEATURE",
			"_FEATURE",
			"TUTORIAL",
			"SUBSCRIPTIONTYPE",
			"_SUBSCRIPTIONTYPE",
			"CUSTOMER_ORGANIZATION_FEATURE",
			"_CUSTOMER_ORGANIZATION_FEATURE",
			"UPSTREAM_AUTH_TYPE",
			"CUSTOM_DOMAIN_TYPE",
			"_CUSTOM_DOMAIN_TYPE",
			"OIDC_PROVIDER",
			"_OIDC_PROVIDER",
			"OIDC_FLOW",
			"_OIDC_FLOW",
			"ADVISORY_STATUS",
			"_ADVISORY_STATUS",
			"ADVISORY_SEVERITY",
			"_ADVISORY_SEVERITY",
			"ADVISORY_VERSION_RELATION",
			"ADVISORY_EVENT_TYPE",
			"NOTIFICATION_RECORD_TYPE",
			"VERSIONING_STRATEGY",
			"_VERSIONING_STRATEGY",
			"ACCESS_TOKEN_SCOPE",
			"_ACCESS_TOKEN_SCOPE",
		}
		for _, typeName := range typeNames {
			if pgType, err := conn.LoadType(ctx, typeName); err != nil {
				return err
			} else {
				conn.TypeMap().RegisterType(pgType)
			}
		}
		return nil
	}
	if maxConns != nil {
		config.MaxConns = int32(*maxConns)
	}
	if env.EnableQueryLogging() {
		config.ConnConfig.Tracer = &loggingQueryTracer{reg.logger}
	} else {
		config.ConnConfig.Tracer = &slowAcquireTracer{
			Tracer: otelpgx.NewTracer(otelpgx.WithTracerProvider(reg.GetTracers().Default())),
			tracer: reg.GetTracers().Default().Tracer(
				"github.com/distr-sh/distr/internal/svc",
				trace.WithInstrumentationVersion(buildconfig.Version()),
			),
		}
	}
	db, err := pgxpool.NewWithConfig(ctx, config)
	if err != nil {
		return nil, fmt.Errorf("cannot set up db pool: %w", err)
	} else if conn, err := db.Acquire(ctx); err != nil {
		// this actually checks whether the DB can be connected to
		return nil, fmt.Errorf("cannot acquire connection: %w", err)
	} else {
		conn.Release()
		return db, nil
	}
}
