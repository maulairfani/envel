-- ============================================================================
-- Better Auth 1.7: OAuth provider / MCP schema
--
-- - Replaces the 1.6 in-core MCP tables (auth_oauth_applications,
--   auth_oauth_access_tokens, auth_oauth_consents) with the 1.7 OAuth provider
--   tables.
-- - Copies existing OAuth clients (redirect URLs were stored comma-joined).
-- - Old access/refresh tokens and consents are intentionally dropped; clients
--   re-authenticate after the upgrade.
-- ============================================================================

ALTER TABLE auth_oauth_access_tokens RENAME TO auth_oauth_access_tokens_legacy;
--> statement-breakpoint
ALTER TABLE auth_oauth_consents RENAME TO auth_oauth_consents_legacy;
--> statement-breakpoint

CREATE TABLE auth_jwks (
    id         UUID PRIMARY KEY DEFAULT uuidv7(),
    public_key TEXT NOT NULL,
    private_key TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL,
    expires_at TIMESTAMPTZ,
    alg        TEXT,
    crv        TEXT
);
--> statement-breakpoint

CREATE TABLE auth_oauth_clients (
    id                               UUID PRIMARY KEY DEFAULT uuidv7(),
    client_id                        TEXT NOT NULL UNIQUE,
    client_secret                    TEXT,
    client_discovery_id              TEXT,
    disabled                         BOOLEAN DEFAULT FALSE,
    skip_consent                     BOOLEAN,
    enable_end_session               BOOLEAN,
    subject_type                     TEXT,
    scopes                           TEXT[],
    client_credentials_scopes        TEXT[] DEFAULT '{}',
    user_id                          UUID REFERENCES auth_users(id) ON DELETE CASCADE,
    created_at                       TIMESTAMPTZ,
    updated_at                       TIMESTAMPTZ,
    name                             TEXT,
    uri                              TEXT,
    icon                             TEXT,
    contacts                         TEXT[],
    tos                              TEXT,
    policy                           TEXT,
    software_id                      TEXT,
    software_version                 TEXT,
    software_statement               TEXT,
    redirect_uris                    TEXT[] NOT NULL,
    post_logout_redirect_uris        TEXT[],
    backchannel_logout_uri           TEXT,
    backchannel_logout_session_required BOOLEAN,
    token_endpoint_auth_method       TEXT,
    application_type                 TEXT,
    jwks                             TEXT,
    jwks_uri                         TEXT,
    grant_types                      TEXT[],
    response_types                   TEXT[],
    require_pkce                     BOOLEAN,
    dpop_bound_access_tokens         BOOLEAN DEFAULT FALSE,
    reference_id                     TEXT,
    metadata                         JSONB
);
--> statement-breakpoint

CREATE TABLE auth_oauth_resources (
    id                                UUID PRIMARY KEY DEFAULT uuidv7(),
    identifier                        TEXT NOT NULL UNIQUE,
    name                              TEXT NOT NULL,
    access_token_ttl                  INTEGER,
    refresh_token_ttl                 INTEGER,
    signing_algorithm                 TEXT,
    signing_key_id                    TEXT,
    allowed_scopes                    TEXT[],
    custom_claims                     JSONB,
    dpop_bound_access_tokens_required BOOLEAN DEFAULT FALSE,
    disabled                          BOOLEAN DEFAULT FALSE,
    created_at                        TIMESTAMPTZ,
    updated_at                        TIMESTAMPTZ,
    policy_version                    INTEGER DEFAULT 1,
    metadata                          JSONB
);
--> statement-breakpoint

CREATE TABLE auth_oauth_client_resources (
    id          UUID PRIMARY KEY DEFAULT uuidv7(),
    client_id   TEXT NOT NULL REFERENCES auth_oauth_clients(client_id) ON DELETE CASCADE,
    resource_id TEXT NOT NULL REFERENCES auth_oauth_resources(identifier) ON DELETE CASCADE,
    metadata    JSONB,
    created_at  TIMESTAMPTZ
);
--> statement-breakpoint

CREATE TABLE auth_oauth_refresh_tokens (
    id                         UUID PRIMARY KEY DEFAULT uuidv7(),
    token                      TEXT NOT NULL UNIQUE,
    client_id                  TEXT NOT NULL REFERENCES auth_oauth_clients(client_id) ON DELETE CASCADE,
    session_id                 UUID REFERENCES auth_sessions(id) ON DELETE SET NULL,
    user_id                    UUID NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE,
    reference_id               TEXT,
    authorization_code_id      TEXT,
    resources                  TEXT[],
    requested_user_info_claims TEXT[],
    expires_at                 TIMESTAMPTZ NOT NULL,
    created_at                 TIMESTAMPTZ NOT NULL,
    revoked                    TIMESTAMPTZ,
    rotated_at                 TIMESTAMPTZ,
    rotation_replay_response   TEXT,
    rotation_replay_expires_at TIMESTAMPTZ,
    auth_time                  TIMESTAMPTZ,
    confirmation               JSONB,
    scopes                     TEXT[] NOT NULL
);
--> statement-breakpoint

CREATE TABLE auth_oauth_access_tokens (
    id                         UUID PRIMARY KEY DEFAULT uuidv7(),
    token                      TEXT NOT NULL UNIQUE,
    client_id                  TEXT NOT NULL REFERENCES auth_oauth_clients(client_id) ON DELETE CASCADE,
    session_id                 UUID REFERENCES auth_sessions(id) ON DELETE SET NULL,
    user_id                    UUID REFERENCES auth_users(id) ON DELETE CASCADE,
    reference_id               TEXT,
    authorization_code_id      TEXT,
    resources                  TEXT[],
    requested_user_info_claims TEXT[],
    refresh_id                 UUID REFERENCES auth_oauth_refresh_tokens(id) ON DELETE CASCADE,
    expires_at                 TIMESTAMPTZ NOT NULL,
    created_at                 TIMESTAMPTZ NOT NULL,
    revoked                    TIMESTAMPTZ,
    confirmation               JSONB,
    scopes                     TEXT[] NOT NULL
);
--> statement-breakpoint

CREATE TABLE auth_oauth_consents (
    id                         UUID PRIMARY KEY DEFAULT uuidv7(),
    client_id                  TEXT NOT NULL REFERENCES auth_oauth_clients(client_id) ON DELETE CASCADE,
    user_id                    UUID REFERENCES auth_users(id) ON DELETE CASCADE,
    reference_id               TEXT,
    resources                  TEXT[],
    requested_user_info_claims TEXT[],
    scopes                     TEXT[] NOT NULL,
    created_at                 TIMESTAMPTZ NOT NULL,
    updated_at                 TIMESTAMPTZ NOT NULL
);
--> statement-breakpoint

CREATE TABLE auth_oauth_client_assertions (
    id         UUID PRIMARY KEY DEFAULT uuidv7(),
    expires_at TIMESTAMPTZ NOT NULL
);
--> statement-breakpoint

INSERT INTO auth_oauth_clients (
    id,
    client_id,
    client_secret,
    disabled,
    user_id,
    created_at,
    updated_at,
    name,
    icon,
    redirect_uris,
    application_type,
    token_endpoint_auth_method,
    grant_types,
    response_types,
    require_pkce
)
SELECT
    id,
    client_id,
    client_secret,
    COALESCE(disabled, FALSE),
    user_id,
    created_at,
    updated_at,
    name,
    icon,
    CASE
        WHEN redirect_urls IS NULL OR btrim(redirect_urls) = '' THEN ARRAY[]::text[]
        ELSE regexp_split_to_array(btrim(redirect_urls), '\s*,\s*')
    END,
    CASE WHEN type IN ('web', 'native') THEN type ELSE 'web' END,
    CASE WHEN client_secret IS NULL THEN 'none' ELSE 'client_secret_basic' END,
    ARRAY['authorization_code', 'refresh_token']::text[],
    ARRAY['code']::text[],
    TRUE
FROM auth_oauth_applications
ON CONFLICT (client_id) DO NOTHING;
--> statement-breakpoint

CREATE UNIQUE INDEX auth_oauth_client_resources_client_id_resource_id_uidx
    ON auth_oauth_client_resources (client_id, resource_id);
--> statement-breakpoint
CREATE INDEX auth_oauth_client_resources_client_id_idx
    ON auth_oauth_client_resources (client_id);
--> statement-breakpoint
CREATE INDEX auth_oauth_client_resources_resource_id_idx
    ON auth_oauth_client_resources (resource_id);
--> statement-breakpoint
CREATE INDEX auth_oauth_clients_user_id_idx
    ON auth_oauth_clients (user_id);
--> statement-breakpoint
CREATE INDEX auth_oauth_consents_client_id_idx
    ON auth_oauth_consents (client_id);
--> statement-breakpoint
CREATE INDEX auth_oauth_consents_user_id_idx
    ON auth_oauth_consents (user_id);
--> statement-breakpoint
CREATE INDEX auth_oauth_refresh_tokens_client_id_idx
    ON auth_oauth_refresh_tokens (client_id);
--> statement-breakpoint
CREATE INDEX auth_oauth_refresh_tokens_session_id_idx
    ON auth_oauth_refresh_tokens (session_id);
--> statement-breakpoint
CREATE INDEX auth_oauth_refresh_tokens_user_id_idx
    ON auth_oauth_refresh_tokens (user_id);
--> statement-breakpoint
CREATE INDEX auth_oauth_refresh_tokens_authorization_code_id_idx
    ON auth_oauth_refresh_tokens (authorization_code_id);
--> statement-breakpoint
CREATE INDEX auth_oauth_access_tokens_client_id_idx
    ON auth_oauth_access_tokens (client_id);
--> statement-breakpoint
CREATE INDEX auth_oauth_access_tokens_session_id_idx
    ON auth_oauth_access_tokens (session_id);
--> statement-breakpoint
CREATE INDEX auth_oauth_access_tokens_user_id_idx
    ON auth_oauth_access_tokens (user_id);
--> statement-breakpoint
CREATE INDEX auth_oauth_access_tokens_authorization_code_id_idx
    ON auth_oauth_access_tokens (authorization_code_id);
--> statement-breakpoint
CREATE INDEX auth_oauth_access_tokens_refresh_id_idx
    ON auth_oauth_access_tokens (refresh_id);
--> statement-breakpoint

DROP TABLE auth_oauth_access_tokens_legacy;
--> statement-breakpoint
DROP TABLE auth_oauth_consents_legacy;
--> statement-breakpoint
DROP TABLE auth_oauth_applications;
--> statement-breakpoint

GRANT SELECT, INSERT, UPDATE, DELETE ON
    auth_jwks,
    auth_oauth_clients,
    auth_oauth_resources,
    auth_oauth_client_resources,
    auth_oauth_refresh_tokens,
    auth_oauth_access_tokens,
    auth_oauth_consents,
    auth_oauth_client_assertions
TO envel_app;
