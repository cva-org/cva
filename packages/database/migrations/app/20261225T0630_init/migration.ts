#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/de542915018be4d500a39749e38ac0afc5ebfb5f973121d9cdc15a6c274caebb/contract.js';
import endContract from '../../snapshots/de542915018be4d500a39749e38ac0afc5ebfb5f973121d9cdc15a6c274caebb/contract.json' with { type: 'json' };
import {
  Migration,
  MigrationCLI,
  checkExpression,
  col,
  fn,
  lit,
  primaryKey,
  rawSql,
  sql,
} from '@prisma/orm-postgres/migration';

/** DDL the contract language cannot express. `exists` is true once the step was applied. */
function raw(name: string, execute: string, exists: string) {
  const step = (sql: string) => ({ description: name, sql });
  return rawSql({
    id: `raw.${name}`,
    label: name,
    operationClass: 'additive',
    target: { id: 'postgres' },
    precheck: [],
    execute: [step(execute)],
    postcheck: [step(`SELECT ${exists}`)],
  });
}

const hasConstraint = (name: string) =>
  `EXISTS (SELECT 1 FROM pg_constraint WHERE conname = '${name}' AND connamespace = 'api'::regnamespace)`;
const hasIndex = (name: string) => `to_regclass('api.${name}') IS NOT NULL`;

const VERSION_KEY = 'movie_versions_movie_id_dimension_experience_audio_language_key';

export default class M extends Migration<never, End> {
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createSchema({ schema: 'api' }),
      this.createSchema({ schema: 'extensions' }),
      this.createSchema({ schema: 'notification' }),
      this.createSchema({ schema: 'public' }),
      this.createExtension({ schema: 'extensions', extension: 'btree_gist' }),
      this.createExtension({ schema: 'extensions', extension: 'pg_trgm' }),
      raw(
        'catalog_distinct_values',
        `CREATE FUNCTION api.catalog_distinct_values(items anyarray) RETURNS boolean
          LANGUAGE sql IMMUTABLE STRICT AS $$
            SELECT cardinality(items) = count(DISTINCT item) FROM unnest(items) AS item
          $$`,
        `to_regprocedure('api.catalog_distinct_values(anyarray)') IS NOT NULL`,
      ),
      this.createTable({
        schema: 'api',
        table: 'audit_logs',
        columns: [
          col('action', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('actor_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('changes', 'jsonb', { codecRef: { codecId: 'pg/jsonb@1' } }),
          col('cinema_id', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
          col('created_at', 'timestamptz(6)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 6 } },
          }),
          col('id', 'uuid', {
            notNull: true,
            default: fn(sql`gen_random_uuid()`),
            codecRef: { codecId: 'pg/uuid@1' },
          }),
          col('ip_address', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('reason', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('request_id', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('target_id', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
          col('target_key', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('target_type', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [
          primaryKey(['id'], { name: 'audit_logs_pkey' }),
          checkExpression(
            'audit_logs_action_check',
            sql`(((target_type = 'user'::text) AND (target_id IS NOT NULL) AND (action = ANY (ARRAY['user.create'::text, 'user.update'::text, 'user.role_change'::text, 'user.ban'::text, 'user.unban'::text, 'user.password_reset'::text, 'user.cinema_change'::text]))) OR ((target_type = split_part(action, '.'::text, 1)) AND ((target_type = ANY (ARRAY['seat_type'::text, 'cinema_concession'::text])) = (target_key IS NOT NULL)) AND (action = ANY (ARRAY['cinema.create'::text, 'cinema.update'::text, 'cinema.delete'::text, 'cinema.status_change'::text, 'room.create'::text, 'room.update'::text, 'room.delete'::text, 'room.status_change'::text, 'room_layout.create'::text, 'room_layout.update'::text, 'room_layout.publish'::text, 'room_layout.delete'::text, 'seat.status_change'::text, 'seat_type.create'::text, 'seat_type.update'::text, 'seat_type.delete'::text, 'movie.create'::text, 'movie.update'::text, 'movie.delete'::text, 'movie.publish'::text, 'movie.archive'::text, 'movie_version.create'::text, 'movie_version.update'::text, 'movie_version.delete'::text, 'movie_version.status_change'::text, 'showtime.create'::text, 'showtime.update'::text, 'showtime.publish'::text, 'showtime.cancel'::text, 'showtime.delete'::text, 'price_list.create'::text, 'price_list.update'::text, 'price_list.delete'::text, 'concession.create'::text, 'concession.update'::text, 'concession.delete'::text, 'concession.status_change'::text, 'cinema_concession.create'::text, 'cinema_concession.update'::text, 'cinema_concession.delete'::text]))))`,
          ),
          checkExpression(
            'audit_logs_target_check',
            sql`(num_nonnulls(target_id, target_key) = 1)`,
          ),
          checkExpression('audit_logs_target_key_check', sql`(btrim(target_key) <> ''::text)`),
        ],
      }),
      this.createTable({
        schema: 'api',
        table: 'auth_identities',
        columns: [
          col('created_at', 'timestamptz(6)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 6 } },
          }),
          col('id', 'uuid', {
            notNull: true,
            default: fn(sql`gen_random_uuid()`),
            codecRef: { codecId: 'pg/uuid@1' },
          }),
          col('last_used_at', 'timestamptz(6)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 6 } },
          }),
          col('provider', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('secret_hash', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('subject', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('updated_at', 'timestamptz(6)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 6 } },
          }),
          col('user_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [
          primaryKey(['id'], { name: 'auth_identities_pkey' }),
          checkExpression(
            'auth_identities_check',
            sql`((provider = 'password'::text) = (secret_hash IS NOT NULL))`,
          ),
          checkExpression(
            'auth_identities_check1',
            sql`((provider <> 'password'::text) OR (subject = (user_id)::text))`,
          ),
          checkExpression(
            'auth_identities_provider_check',
            sql`(provider = ANY (ARRAY['password'::text, 'google'::text]))`,
          ),
        ],
      }),
      this.createTable({
        schema: 'api',
        table: 'auth_refresh_tokens',
        columns: [
          col('consumed_at', 'timestamptz(6)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 6 } },
          }),
          col('created_at', 'timestamptz(6)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 6 } },
          }),
          col('id', 'uuid', {
            notNull: true,
            default: fn(sql`gen_random_uuid()`),
            codecRef: { codecId: 'pg/uuid@1' },
          }),
          col('session_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('token_digest', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['id'], { name: 'auth_refresh_tokens_pkey' })],
      }),
      this.createTable({
        schema: 'api',
        table: 'auth_sessions',
        columns: [
          col('absolute_expires_at', 'timestamptz(6)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 6 } },
          }),
          col('created_at', 'timestamptz(6)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 6 } },
          }),
          col('id', 'uuid', {
            notNull: true,
            default: fn(sql`gen_random_uuid()`),
            codecRef: { codecId: 'pg/uuid@1' },
          }),
          col('idle_expires_at', 'timestamptz(6)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 6 } },
          }),
          col('ip_address', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('last_refreshed_at', 'timestamptz(6)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 6 } },
          }),
          col('remember', 'bool', { notNull: true, codecRef: { codecId: 'pg/bool@1' } }),
          col('revoked_at', 'timestamptz(6)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 6 } },
          }),
          col('revoked_reason', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('user_agent', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('user_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [
          primaryKey(['id'], { name: 'auth_sessions_pkey' }),
          checkExpression(
            'auth_sessions_check',
            sql`((revoked_at IS NULL) = (revoked_reason IS NULL))`,
          ),
          checkExpression('auth_sessions_check1', sql`(idle_expires_at <= absolute_expires_at)`),
          checkExpression(
            'auth_sessions_revoked_reason_check',
            sql`(revoked_reason = ANY (ARRAY['logout'::text, 'logout_all'::text, 'session_deleted'::text, 'session_limit'::text, 'replay'::text, 'password_changed'::text, 'password_reset'::text, 'account_banned'::text, 'google_linked'::text, 'role_changed'::text, 'cinema_changed'::text]))`,
          ),
        ],
      }),
      this.createTable({
        schema: 'api',
        table: 'cinema_concessions',
        columns: [
          col('active', 'bool', {
            notNull: true,
            default: lit(true),
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('cinema_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('concession_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('created_at', 'timestamptz(6)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 6 } },
          }),
          col('price_override', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
          col('updated_at', 'timestamptz(6)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 6 } },
          }),
        ],
        constraints: [
          primaryKey(['cinema_id', 'concession_id'], { name: 'cinema_concessions_pkey' }),
          checkExpression('cinema_concessions_price_override_check', sql`(price_override >= 0)`),
        ],
      }),
      this.createTable({
        schema: 'api',
        table: 'cinemas',
        columns: [
          col('created_at', 'timestamptz(6)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 6 } },
          }),
          col('id', 'uuid', {
            notNull: true,
            default: fn(sql`gen_random_uuid()`),
            codecRef: { codecId: 'pg/uuid@1' },
          }),
          col('name', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('phone', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('province', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('slug', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('status', 'text', {
            notNull: true,
            default: lit('draft'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('street_address', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('updated_at', 'timestamptz(6)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 6 } },
          }),
          col('ward', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [
          primaryKey(['id'], { name: 'cinemas_pkey' }),
          checkExpression('cinemas_name_check', sql`(btrim(name) <> ''::text)`),
          checkExpression('cinemas_province_check', sql`(btrim(province) <> ''::text)`),
          checkExpression('cinemas_slug_check', sql`(slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'::text)`),
          checkExpression(
            'cinemas_status_check',
            sql`(status = ANY (ARRAY['draft'::text, 'active'::text, 'inactive'::text, 'closed'::text]))`,
          ),
          checkExpression('cinemas_street_address_check', sql`(btrim(street_address) <> ''::text)`),
          checkExpression('cinemas_ward_check', sql`(btrim(ward) <> ''::text)`),
        ],
      }),
      this.createTable({
        schema: 'api',
        table: 'concessions',
        columns: [
          col('code', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('created_at', 'timestamptz(6)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 6 } },
          }),
          col('description', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'uuid', {
            notNull: true,
            default: fn(sql`gen_random_uuid()`),
            codecRef: { codecId: 'pg/uuid@1' },
          }),
          col('image_url', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('name', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('price', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('status', 'text', {
            notNull: true,
            default: lit('active'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('type', 'text', {
            notNull: true,
            default: lit('combo'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('updated_at', 'timestamptz(6)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 6 } },
          }),
        ],
        constraints: [
          primaryKey(['id'], { name: 'concessions_pkey' }),
          checkExpression(
            'concessions_code_check',
            sql`((code = upper(btrim(code))) AND (code <> ''::text))`,
          ),
          checkExpression('concessions_name_check', sql`(btrim(name) <> ''::text)`),
          checkExpression('concessions_price_check', sql`(price >= 0)`),
          checkExpression(
            'concessions_status_check',
            sql`(status = ANY (ARRAY['active'::text, 'inactive'::text]))`,
          ),
          checkExpression(
            'concessions_type_check',
            sql`(type = ANY (ARRAY['food'::text, 'drink'::text, 'combo'::text]))`,
          ),
        ],
      }),
      this.createTable({
        schema: 'api',
        table: 'dimension_surcharges',
        columns: [
          col('amount', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('dimension', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('price_list_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [
          primaryKey(['price_list_id', 'dimension'], { name: 'dimension_surcharges_pkey' }),
          checkExpression('dimension_surcharges_amount_check', sql`(amount >= 0)`),
          checkExpression(
            'dimension_surcharges_dimension_check',
            sql`(dimension = ANY (ARRAY['2D'::text, '3D'::text]))`,
          ),
        ],
      }),
      this.createTable({
        schema: 'api',
        table: 'experience_surcharges',
        columns: [
          col('amount', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('experience', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('price_list_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [
          primaryKey(['price_list_id', 'experience'], { name: 'experience_surcharges_pkey' }),
          checkExpression('experience_surcharges_amount_check', sql`(amount >= 0)`),
          checkExpression(
            'experience_surcharges_experience_check',
            sql`(experience = ANY (ARRAY['STANDARD'::text, 'IMAX'::text, '4DX'::text, 'SCREENX'::text]))`,
          ),
        ],
      }),
      this.createTable({
        schema: 'api',
        table: 'movie_versions',
        columns: [
          col('audio_language_code', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('created_at', 'timestamptz(6)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 6 } },
          }),
          col('dimension', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('experience', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'uuid', {
            notNull: true,
            default: fn(sql`gen_random_uuid()`),
            codecRef: { codecId: 'pg/uuid@1' },
          }),
          col('movie_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('status', 'text', {
            notNull: true,
            default: lit('active'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('subtitle_language_code', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('updated_at', 'timestamptz(6)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 6 } },
          }),
        ],
        constraints: [
          primaryKey(['id'], { name: 'movie_versions_pkey' }),
          checkExpression(
            'movie_versions_audio_language_code_check',
            sql`(audio_language_code ~ '^[a-z]{2}$'::text)`,
          ),
          checkExpression(
            'movie_versions_dimension_check',
            sql`(dimension = ANY (ARRAY['2D'::text, '3D'::text]))`,
          ),
          checkExpression(
            'movie_versions_experience_check',
            sql`(experience = ANY (ARRAY['STANDARD'::text, 'IMAX'::text, '4DX'::text, 'SCREENX'::text]))`,
          ),
          checkExpression(
            'movie_versions_status_check',
            sql`(status = ANY (ARRAY['active'::text, 'inactive'::text]))`,
          ),
          checkExpression(
            'movie_versions_subtitle_language_code_check',
            sql`(subtitle_language_code ~ '^[a-z]{2}$'::text)`,
          ),
        ],
      }),
      this.createTable({
        schema: 'api',
        table: 'movies',
        columns: [
          col('age_rating', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('backdrop_url', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('cast_names', 'text[]', {
            notNull: true,
            default: lit([]),
            codecRef: { codecId: 'pg/text@1', many: true },
          }),
          col('created_at', 'timestamptz(6)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 6 } },
          }),
          col('director_names', 'text[]', {
            notNull: true,
            default: lit([]),
            codecRef: { codecId: 'pg/text@1', many: true },
          }),
          col('duration_minutes', 'int2', { codecRef: { codecId: 'pg/int2@1' } }),
          col('genres', 'text[]', {
            notNull: true,
            default: lit([]),
            codecRef: { codecId: 'pg/text@1', many: true },
          }),
          col('id', 'uuid', {
            notNull: true,
            default: fn(sql`gen_random_uuid()`),
            codecRef: { codecId: 'pg/uuid@1' },
          }),
          col('is_featured', 'bool', {
            notNull: true,
            default: lit(false),
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('original_title', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('poster_url', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('release_date', 'date', { codecRef: { codecId: 'pg/date-string@1' } }),
          col('slug', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('status', 'text', {
            notNull: true,
            default: lit('draft'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('synopsis', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('title', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('tmdb_id', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
          col('trailer_url', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('updated_at', 'timestamptz(6)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 6 } },
          }),
        ],
        constraints: [
          primaryKey(['id'], { name: 'movies_pkey' }),
          checkExpression('movies_age_rating_check', sql`(btrim(age_rating) <> ''::text)`),
          checkExpression(
            'movies_cast_names_elem_not_null_cf15cc90',
            sql`array_position("cast_names", NULL) IS NULL`,
          ),
          checkExpression(
            'movies_check',
            sql`((status <> 'published'::text) OR ((duration_minutes IS NOT NULL) AND (release_date IS NOT NULL) AND (age_rating IS NOT NULL) AND (poster_url IS NOT NULL)))`,
          ),
          checkExpression(
            'movies_director_names_elem_not_null_b13e02af',
            sql`array_position("director_names", NULL) IS NULL`,
          ),
          checkExpression('movies_duration_minutes_check', sql`(duration_minutes > 0)`),
          checkExpression(
            'movies_genres_check',
            sql`((cardinality(genres) = 0) OR ((array_ndims(genres) = 1) AND api.catalog_distinct_values(genres) AND (NOT (''::text = ANY (genres)))))`,
          ),
          checkExpression(
            'movies_genres_elem_not_null_6dc02271',
            sql`array_position("genres", NULL) IS NULL`,
          ),
          checkExpression('movies_poster_url_check', sql`(btrim(poster_url) <> ''::text)`),
          checkExpression('movies_slug_check', sql`(slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'::text)`),
          checkExpression(
            'movies_status_check',
            sql`(status = ANY (ARRAY['draft'::text, 'published'::text, 'archived'::text]))`,
          ),
          checkExpression('movies_title_check', sql`(btrim(title) <> ''::text)`),
          checkExpression('movies_tmdb_id_check', sql`(tmdb_id > 0)`),
        ],
      }),
      this.createTable({
        schema: 'api',
        table: 'price_lists',
        columns: [
          col('active', 'bool', {
            notNull: true,
            default: lit(true),
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('cinema_id', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
          col('created_at', 'timestamptz(6)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 6 } },
          }),
          col('id', 'uuid', {
            notNull: true,
            default: fn(sql`gen_random_uuid()`),
            codecRef: { codecId: 'pg/uuid@1' },
          }),
          col('name', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('updated_at', 'timestamptz(6)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 6 } },
          }),
          col('valid_from', 'date', { notNull: true, codecRef: { codecId: 'pg/date-string@1' } }),
          col('valid_to', 'date', { codecRef: { codecId: 'pg/date-string@1' } }),
        ],
        constraints: [
          primaryKey(['id'], { name: 'price_lists_pkey' }),
          checkExpression('price_lists_check', sql`(valid_to >= valid_from)`),
          checkExpression('price_lists_name_check', sql`(btrim(name) <> ''::text)`),
        ],
      }),
      this.createTable({
        schema: 'api',
        table: 'room_layouts',
        columns: [
          col('created_at', 'timestamptz(6)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 6 } },
          }),
          col('grid_cols', 'int2', { notNull: true, codecRef: { codecId: 'pg/int2@1' } }),
          col('grid_rows', 'int2', { notNull: true, codecRef: { codecId: 'pg/int2@1' } }),
          col('id', 'uuid', {
            notNull: true,
            default: fn(sql`gen_random_uuid()`),
            codecRef: { codecId: 'pg/uuid@1' },
          }),
          col('published_at', 'timestamptz(6)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 6 } },
          }),
          col('room_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('status', 'text', {
            notNull: true,
            default: lit('draft'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('updated_at', 'timestamptz(6)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 6 } },
          }),
          col('version', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
        ],
        constraints: [
          primaryKey(['id'], { name: 'room_layouts_pkey' }),
          checkExpression(
            'room_layouts_check',
            sql`((status = 'draft'::text) = (published_at IS NULL))`,
          ),
          checkExpression('room_layouts_grid_cols_check', sql`(grid_cols > 0)`),
          checkExpression('room_layouts_grid_rows_check', sql`(grid_rows > 0)`),
          checkExpression(
            'room_layouts_status_check',
            sql`(status = ANY (ARRAY['draft'::text, 'published'::text, 'retired'::text]))`,
          ),
          checkExpression('room_layouts_version_check', sql`(version > 0)`),
        ],
      }),
      this.createTable({
        schema: 'api',
        table: 'rooms',
        columns: [
          col('cinema_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('code', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('created_at', 'timestamptz(6)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 6 } },
          }),
          col('experiences', 'text[]', {
            notNull: true,
            default: lit(['STANDARD']),
            codecRef: { codecId: 'pg/text@1', many: true },
          }),
          col('id', 'uuid', {
            notNull: true,
            default: fn(sql`gen_random_uuid()`),
            codecRef: { codecId: 'pg/uuid@1' },
          }),
          col('name', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('status', 'text', {
            notNull: true,
            default: lit('draft'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('supports_3d', 'bool', {
            notNull: true,
            default: lit(false),
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('updated_at', 'timestamptz(6)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 6 } },
          }),
        ],
        constraints: [
          primaryKey(['id'], { name: 'rooms_pkey' }),
          checkExpression(
            'rooms_code_check',
            sql`((code = upper(btrim(code))) AND (code <> ''::text))`,
          ),
          checkExpression(
            'rooms_experiences_check',
            sql`((array_ndims(experiences) = 1) AND (cardinality(experiences) > 0) AND api.catalog_distinct_values(experiences) AND (experiences <@ ARRAY['STANDARD'::text, 'IMAX'::text, '4DX'::text, 'SCREENX'::text]))`,
          ),
          checkExpression(
            'rooms_experiences_elem_not_null_88ed948d',
            sql`array_position("experiences", NULL) IS NULL`,
          ),
          checkExpression('rooms_name_check', sql`(btrim(name) <> ''::text)`),
          checkExpression(
            'rooms_status_check',
            sql`(status = ANY (ARRAY['draft'::text, 'active'::text, 'inactive'::text, 'closed'::text]))`,
          ),
        ],
      }),
      this.createTable({
        schema: 'api',
        table: 'seat_prices',
        columns: [
          col('amount', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('price_list_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('seat_type_code', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [
          primaryKey(['price_list_id', 'seat_type_code'], { name: 'seat_prices_pkey' }),
          checkExpression('seat_prices_amount_check', sql`(amount >= 0)`),
        ],
      }),
      this.createTable({
        schema: 'api',
        table: 'seat_types',
        columns: [
          col('code', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('created_at', 'timestamptz(6)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 6 } },
          }),
          col('max_occupancy', 'int2', { notNull: true, codecRef: { codecId: 'pg/int2@1' } }),
          col('name', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('updated_at', 'timestamptz(6)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 6 } },
          }),
          col('width', 'int2', { notNull: true, codecRef: { codecId: 'pg/int2@1' } }),
        ],
        constraints: [
          primaryKey(['code'], { name: 'seat_types_pkey' }),
          checkExpression('seat_types_code_check', sql`(code ~ '^[A-Z][A-Z0-9_]*$'::text)`),
          checkExpression(
            'seat_types_max_occupancy_check',
            sql`((max_occupancy >= 1) AND (max_occupancy <= 4))`,
          ),
          checkExpression('seat_types_name_check', sql`(btrim(name) <> ''::text)`),
          checkExpression('seat_types_width_check', sql`((width >= 1) AND (width <= 4))`),
        ],
      }),
      this.createTable({
        schema: 'api',
        table: 'seats',
        columns: [
          col('column_number', 'int2', { notNull: true, codecRef: { codecId: 'pg/int2@1' } }),
          col('created_at', 'timestamptz(6)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 6 } },
          }),
          col('id', 'uuid', {
            notNull: true,
            default: fn(sql`gen_random_uuid()`),
            codecRef: { codecId: 'pg/uuid@1' },
          }),
          col('layout_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('row_label', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('seat_type_code', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('status', 'text', {
            notNull: true,
            default: lit('active'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('updated_at', 'timestamptz(6)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 6 } },
          }),
          col('x', 'int2', { notNull: true, codecRef: { codecId: 'pg/int2@1' } }),
          col('y', 'int2', { notNull: true, codecRef: { codecId: 'pg/int2@1' } }),
        ],
        constraints: [
          primaryKey(['id'], { name: 'seats_pkey' }),
          checkExpression('seats_column_number_check', sql`(column_number > 0)`),
          checkExpression('seats_row_label_check', sql`(row_label ~ '^[A-Z]+$'::text)`),
          checkExpression(
            'seats_status_check',
            sql`(status = ANY (ARRAY['active'::text, 'inactive'::text]))`,
          ),
          checkExpression('seats_x_check', sql`(x >= 0)`),
          checkExpression('seats_y_check', sql`(y >= 0)`),
        ],
      }),
      this.createTable({
        schema: 'api',
        table: 'showtimes',
        columns: [
          col('blocked_until', 'timestamptz(6)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 6 } },
          }),
          col('cancel_note', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('cancel_reason', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('cancelled_at', 'timestamptz(6)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 6 } },
          }),
          col('cinema_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('created_at', 'timestamptz(6)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 6 } },
          }),
          col('duration_minutes', 'int2', { notNull: true, codecRef: { codecId: 'pg/int2@1' } }),
          col('end_at', 'timestamptz(6)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 6 } },
          }),
          col('id', 'uuid', {
            notNull: true,
            default: fn(sql`gen_random_uuid()`),
            codecRef: { codecId: 'pg/uuid@1' },
          }),
          col('layout_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('movie_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('movie_version_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('preroll_minutes', 'int2', { notNull: true, codecRef: { codecId: 'pg/int2@1' } }),
          col('published_at', 'timestamptz(6)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 6 } },
          }),
          col('room_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('sales_close_at', 'timestamptz(6)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 6 } },
          }),
          col('sales_open_at', 'timestamptz(6)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 6 } },
          }),
          col('start_at', 'timestamptz(6)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 6 } },
          }),
          col('status', 'text', {
            notNull: true,
            default: lit('draft'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('updated_at', 'timestamptz(6)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 6 } },
          }),
        ],
        constraints: [
          primaryKey(['id'], { name: 'showtimes_pkey' }),
          checkExpression('showtimes_cancel_reason_check', sql`(btrim(cancel_reason) <> ''::text)`),
          checkExpression(
            'showtimes_check',
            sql`((start_at < end_at) AND (end_at <= blocked_until))`,
          ),
          checkExpression('showtimes_check1', sql`(sales_close_at <= end_at)`),
          checkExpression(
            'showtimes_check2',
            sql`((sales_open_at < start_at) AND (sales_open_at < sales_close_at))`,
          ),
          checkExpression(
            'showtimes_check3',
            sql`((status <> 'draft'::text) OR (published_at IS NULL))`,
          ),
          checkExpression(
            'showtimes_check4',
            sql`((status <> 'published'::text) OR ((published_at IS NOT NULL) AND (sales_open_at IS NOT NULL)))`,
          ),
          checkExpression(
            'showtimes_check5',
            sql`((status = 'cancelled'::text) = (cancelled_at IS NOT NULL))`,
          ),
          checkExpression(
            'showtimes_check6',
            sql`((status = 'cancelled'::text) = (cancel_reason IS NOT NULL))`,
          ),
          checkExpression(
            'showtimes_check7',
            sql`((status = 'cancelled'::text) OR (cancel_note IS NULL))`,
          ),
          checkExpression('showtimes_duration_minutes_check', sql`(duration_minutes > 0)`),
          checkExpression(
            'showtimes_end_time_check',
            sql`(end_at = (start_at + make_interval(mins => ((preroll_minutes + duration_minutes))::integer)))`,
          ),
          checkExpression('showtimes_preroll_minutes_check', sql`(preroll_minutes >= 0)`),
          checkExpression(
            'showtimes_status_check',
            sql`(status = ANY (ARRAY['draft'::text, 'published'::text, 'cancelled'::text]))`,
          ),
        ],
      }),
      this.createTable({
        schema: 'api',
        table: 'users',
        columns: [
          col('cinema_id', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
          col('created_at', 'timestamptz(6)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 6 } },
          }),
          col('date_of_birth', 'date', { codecRef: { codecId: 'pg/date-string@1' } }),
          col('email', 'character varying(255)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 255 } },
          }),
          col('email_verified_at', 'timestamptz(6)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 6 } },
          }),
          col('full_name', 'character varying(100)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 100 } },
          }),
          col('id', 'uuid', {
            notNull: true,
            default: fn(sql`gen_random_uuid()`),
            codecRef: { codecId: 'pg/uuid@1' },
          }),
          col('phone', 'character varying(20)', {
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 20 } },
          }),
          col('role', 'character varying(20)', {
            notNull: true,
            default: lit('customer'),
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 20 } },
          }),
          col('status', 'character varying(20)', {
            notNull: true,
            default: lit('active'),
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 20 } },
          }),
          col('updated_at', 'timestamptz(6)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 6 } },
          }),
        ],
        constraints: [
          primaryKey(['id'], { name: 'users_pkey' }),
          checkExpression(
            'users_cinema_scope_check',
            sql`(((role)::text = ANY (ARRAY['staff'::text, 'manager'::text])) = (cinema_id IS NOT NULL))`,
          ),
          checkExpression('users_email_lower_check', sql`((email)::text = lower((email)::text))`),
          checkExpression(
            'users_role_check',
            sql`((role)::text = ANY (ARRAY['customer'::text, 'staff'::text, 'manager'::text, 'admin'::text]))`,
          ),
          checkExpression(
            'users_status_check',
            sql`((status)::text = ANY (ARRAY['active'::text, 'banned'::text]))`,
          ),
        ],
      }),
      this.createTable({
        schema: 'api',
        table: 'weekday_surcharges',
        columns: [
          col('amount', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('price_list_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('weekday', 'int2', { notNull: true, codecRef: { codecId: 'pg/int2@1' } }),
        ],
        constraints: [
          primaryKey(['price_list_id', 'weekday'], { name: 'weekday_surcharges_pkey' }),
          checkExpression('weekday_surcharges_amount_check', sql`(amount >= 0)`),
          checkExpression(
            'weekday_surcharges_weekday_check',
            sql`((weekday >= 1) AND (weekday <= 7))`,
          ),
        ],
      }),
      this.createTable({
        schema: 'notification',
        table: 'email_logs',
        columns: [
          col('created_at', 'timestamptz(6)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 6 } },
          }),
          col('error', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'uuid', {
            notNull: true,
            default: fn(sql`gen_random_uuid()`),
            codecRef: { codecId: 'pg/uuid@1' },
          }),
          col('message_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('provider_message_id', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('status', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('template', 'character varying(50)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 50 } },
          }),
          col('to_email', 'character varying(255)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 255 } },
          }),
        ],
        constraints: [
          primaryKey(['id'], { name: 'email_logs_pkey' }),
          checkExpression(
            'email_logs_status_check',
            sql`(status = ANY (ARRAY['sent'::text, 'failed'::text]))`,
          ),
        ],
      }),
      this.createTable({
        schema: 'notification',
        table: 'outbox_messages',
        columns: [
          col('attempts', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('available_at', 'timestamptz(6)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 6 } },
          }),
          col('created_at', 'timestamptz(6)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 6 } },
          }),
          col('id', 'uuid', {
            notNull: true,
            default: fn(sql`gen_random_uuid()`),
            codecRef: { codecId: 'pg/uuid@1' },
          }),
          col('idempotency_key', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('last_error', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('payload', 'jsonb', { notNull: true, codecRef: { codecId: 'pg/jsonb@1' } }),
          col('recipient', 'character varying(255)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 255 } },
          }),
          col('sent_at', 'timestamptz(6)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 6 } },
          }),
          col('status', 'character varying(20)', {
            notNull: true,
            default: lit('pending'),
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 20 } },
          }),
          col('type', 'character varying(50)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 50 } },
          }),
          col('updated_at', 'timestamptz(6)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 6 } },
          }),
        ],
        constraints: [
          primaryKey(['id'], { name: 'outbox_messages_pkey' }),
          checkExpression('outbox_messages_attempts_check', sql`(attempts >= 0)`),
          checkExpression(
            'outbox_messages_status_check',
            sql`((status)::text = ANY (ARRAY['pending'::text, 'sent'::text, 'failed'::text]))`,
          ),
        ],
      }),
      raw(
        'showtimes.show_date',
        `ALTER TABLE api.showtimes ADD COLUMN show_date date GENERATED ALWAYS AS
          (((start_at AT TIME ZONE 'Asia/Ho_Chi_Minh') - interval '5 hours')::date) STORED`,
        `EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = to_regclass('api.showtimes')
          AND attname = 'show_date' AND attgenerated = 's')`,
      ),
      this.addUnique({
        schema: 'api',
        table: 'auth_identities',
        constraint: 'auth_identities_provider_subject_key',
        columns: ['provider', 'subject'],
      }),
      this.addUnique({
        schema: 'api',
        table: 'auth_identities',
        constraint: 'auth_identities_user_id_provider_key',
        columns: ['user_id', 'provider'],
      }),
      this.addUnique({
        schema: 'api',
        table: 'auth_refresh_tokens',
        constraint: 'auth_refresh_tokens_token_digest_key',
        columns: ['token_digest'],
      }),
      this.addUnique({
        schema: 'api',
        table: 'cinemas',
        constraint: 'cinemas_slug_key',
        columns: ['slug'],
      }),
      this.addUnique({
        schema: 'api',
        table: 'concessions',
        constraint: 'concessions_code_key',
        columns: ['code'],
      }),
      this.addUnique({
        schema: 'api',
        table: 'movie_versions',
        constraint: 'movie_versions_id_movie_id_key',
        columns: ['id', 'movie_id'],
      }),
      raw(
        VERSION_KEY,
        `ALTER TABLE api.movie_versions ADD CONSTRAINT ${VERSION_KEY} UNIQUE NULLS NOT DISTINCT
          (movie_id, dimension, experience, audio_language_code, subtitle_language_code)`,
        hasConstraint(VERSION_KEY),
      ),
      this.addUnique({
        schema: 'api',
        table: 'movies',
        constraint: 'movies_slug_key',
        columns: ['slug'],
      }),
      this.addUnique({
        schema: 'api',
        table: 'movies',
        constraint: 'movies_tmdb_id_key',
        columns: ['tmdb_id'],
      }),
      this.addUnique({
        schema: 'api',
        table: 'room_layouts',
        constraint: 'room_layouts_id_room_id_key',
        columns: ['id', 'room_id'],
      }),
      this.addUnique({
        schema: 'api',
        table: 'room_layouts',
        constraint: 'room_layouts_room_id_version_key',
        columns: ['room_id', 'version'],
      }),
      this.addUnique({
        schema: 'api',
        table: 'rooms',
        constraint: 'rooms_id_cinema_id_key',
        columns: ['id', 'cinema_id'],
      }),
      this.addUnique({
        schema: 'api',
        table: 'seats',
        constraint: 'seats_id_layout_key',
        columns: ['id', 'layout_id'],
      }),
      this.addUnique({
        schema: 'api',
        table: 'seats',
        constraint: 'seats_layout_id_row_label_column_number_key',
        columns: ['layout_id', 'row_label', 'column_number'],
      }),
      this.addUnique({
        schema: 'api',
        table: 'seats',
        constraint: 'seats_layout_id_y_x_key',
        columns: ['layout_id', 'y', 'x'],
      }),
      this.addUnique({
        schema: 'api',
        table: 'showtimes',
        constraint: 'showtimes_id_layout_key',
        columns: ['id', 'layout_id'],
      }),
      this.addUnique({
        schema: 'api',
        table: 'users',
        constraint: 'users_email_unique',
        columns: ['email'],
      }),
      this.addUnique({
        schema: 'notification',
        table: 'email_logs',
        constraint: 'email_logs_message_id_key',
        columns: ['message_id'],
      }),
      this.addUnique({
        schema: 'notification',
        table: 'outbox_messages',
        constraint: 'outbox_messages_idempotency_key_unique',
        columns: ['idempotency_key'],
      }),
      this.createIndex({
        schema: 'api',
        table: 'audit_logs',
        index: 'audit_logs_actor_idx',
        columns: ['actor_id', 'created_at'],
      }),
      this.createIndex({
        schema: 'api',
        table: 'audit_logs',
        index: 'audit_logs_cinema_idx',
        columns: ['cinema_id', 'created_at'],
        extras: { where: sql`(cinema_id IS NOT NULL)` },
      }),
      this.createIndex({
        schema: 'api',
        table: 'audit_logs',
        index: 'audit_logs_created_at_idx',
        columns: ['created_at'],
      }),
      this.createIndex({
        schema: 'api',
        table: 'audit_logs',
        index: 'audit_logs_key_idx',
        columns: ['target_type', 'target_key', 'created_at'],
        extras: { where: sql`(target_key IS NOT NULL)` },
      }),
      this.createIndex({
        schema: 'api',
        table: 'audit_logs',
        index: 'audit_logs_target_idx',
        columns: ['target_type', 'target_id', 'created_at'],
      }),
      this.createIndex({
        schema: 'api',
        table: 'auth_refresh_tokens',
        index: 'auth_refresh_tokens_one_active_idx',
        columns: ['session_id'],
        extras: { where: sql`(consumed_at IS NULL)`, unique: true },
      }),
      this.createIndex({
        schema: 'api',
        table: 'auth_refresh_tokens',
        index: 'auth_refresh_tokens_session_id_idx',
        columns: ['session_id'],
      }),
      this.createIndex({
        schema: 'api',
        table: 'auth_sessions',
        index: 'auth_sessions_idle_expires_at_idx',
        columns: ['idle_expires_at'],
      }),
      this.createIndex({
        schema: 'api',
        table: 'auth_sessions',
        index: 'auth_sessions_user_id_revoked_at_idx',
        columns: ['user_id', 'revoked_at'],
      }),
      this.createIndex({
        schema: 'api',
        table: 'cinema_concessions',
        index: 'cinema_concessions_concession_idx',
        columns: ['concession_id'],
      }),
      this.createIndex({
        schema: 'api',
        table: 'movies',
        index: 'movies_catalog_idx',
        columns: ['status', 'release_date', 'id'],
      }),
      this.createIndex({
        schema: 'api',
        table: 'movies',
        index: 'movies_genres_idx',
        columns: ['genres'],
        extras: { type: 'gin' },
      }),
      this.createIndex({
        schema: 'api',
        table: 'room_layouts',
        index: 'room_layouts_draft_idx',
        columns: ['room_id'],
        extras: { where: sql`(status = 'draft'::text)`, unique: true },
      }),
      this.createIndex({
        schema: 'api',
        table: 'room_layouts',
        index: 'room_layouts_published_idx',
        columns: ['room_id'],
        extras: { where: sql`(status = 'published'::text)`, unique: true },
      }),
      this.createIndex({
        schema: 'api',
        table: 'rooms',
        index: 'rooms_cinema_status_idx',
        columns: ['cinema_id', 'status'],
      }),
      this.createIndex({
        schema: 'api',
        table: 'rooms',
        index: 'rooms_open_code_idx',
        columns: ['cinema_id', 'code'],
        extras: { where: sql`(status <> 'closed'::text)`, unique: true },
      }),
      this.createIndex({
        schema: 'api',
        table: 'seats',
        index: 'seats_type_idx',
        columns: ['seat_type_code'],
      }),
      this.createIndex({
        schema: 'api',
        table: 'showtimes',
        index: 'showtimes_cinema_date_idx',
        columns: ['cinema_id', 'show_date', 'start_at'],
      }),
      this.createIndex({
        schema: 'api',
        table: 'showtimes',
        index: 'showtimes_cinema_version_start_key',
        columns: ['cinema_id', 'movie_version_id', 'start_at'],
        extras: { where: sql`(status <> 'cancelled'::text)`, unique: true },
      }),
      this.createIndex({
        schema: 'api',
        table: 'showtimes',
        index: 'showtimes_layout_idx',
        columns: ['layout_id'],
      }),
      this.createIndex({
        schema: 'api',
        table: 'showtimes',
        index: 'showtimes_movie_date_idx',
        columns: ['movie_id', 'show_date', 'start_at'],
      }),
      this.createIndex({
        schema: 'api',
        table: 'showtimes',
        index: 'showtimes_room_start_idx',
        columns: ['room_id', 'start_at'],
      }),
      this.createIndex({
        schema: 'api',
        table: 'showtimes',
        index: 'showtimes_version_idx',
        columns: ['movie_version_id'],
      }),
      this.createIndex({
        schema: 'api',
        table: 'users',
        index: 'users_cinema_idx',
        columns: ['cinema_id'],
        extras: { where: sql`(cinema_id IS NOT NULL)` },
      }),
      this.createIndex({
        schema: 'api',
        table: 'users',
        index: 'users_role_status_index',
        columns: ['role', 'status'],
      }),
      this.createIndex({
        schema: 'notification',
        table: 'outbox_messages',
        index: 'outbox_messages_status_available_at_index',
        columns: ['status', 'available_at'],
      }),
      this.addForeignKey({
        schema: 'api',
        table: 'audit_logs',
        foreignKey: {
          name: 'audit_logs_actor_id_fkey',
          columns: ['actor_id'],
          references: { schema: 'api', table: 'users', columns: ['id'] },
        },
      }),
      this.addForeignKey({
        schema: 'api',
        table: 'audit_logs',
        foreignKey: {
          name: 'audit_logs_cinema_id_fkey',
          columns: ['cinema_id'],
          references: { schema: 'api', table: 'cinemas', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'api',
        table: 'auth_identities',
        foreignKey: {
          name: 'auth_identities_user_id_fkey',
          columns: ['user_id'],
          references: { schema: 'api', table: 'users', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'api',
        table: 'auth_refresh_tokens',
        foreignKey: {
          name: 'auth_refresh_tokens_session_id_fkey',
          columns: ['session_id'],
          references: { schema: 'api', table: 'auth_sessions', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'api',
        table: 'auth_sessions',
        foreignKey: {
          name: 'auth_sessions_user_id_fkey',
          columns: ['user_id'],
          references: { schema: 'api', table: 'users', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'api',
        table: 'cinema_concessions',
        foreignKey: {
          name: 'cinema_concessions_cinema_id_fkey',
          columns: ['cinema_id'],
          references: { schema: 'api', table: 'cinemas', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'api',
        table: 'cinema_concessions',
        foreignKey: {
          name: 'cinema_concessions_concession_id_fkey',
          columns: ['concession_id'],
          references: { schema: 'api', table: 'concessions', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'api',
        table: 'dimension_surcharges',
        foreignKey: {
          name: 'dimension_surcharges_price_list_id_fkey',
          columns: ['price_list_id'],
          references: { schema: 'api', table: 'price_lists', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'api',
        table: 'experience_surcharges',
        foreignKey: {
          name: 'experience_surcharges_price_list_id_fkey',
          columns: ['price_list_id'],
          references: { schema: 'api', table: 'price_lists', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'api',
        table: 'movie_versions',
        foreignKey: {
          name: 'movie_versions_movie_id_fkey',
          columns: ['movie_id'],
          references: { schema: 'api', table: 'movies', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'api',
        table: 'price_lists',
        foreignKey: {
          name: 'price_lists_cinema_id_fkey',
          columns: ['cinema_id'],
          references: { schema: 'api', table: 'cinemas', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'api',
        table: 'room_layouts',
        foreignKey: {
          name: 'room_layouts_room_id_fkey',
          columns: ['room_id'],
          references: { schema: 'api', table: 'rooms', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'api',
        table: 'rooms',
        foreignKey: {
          name: 'rooms_cinema_id_fkey',
          columns: ['cinema_id'],
          references: { schema: 'api', table: 'cinemas', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'api',
        table: 'seat_prices',
        foreignKey: {
          name: 'seat_prices_price_list_id_fkey',
          columns: ['price_list_id'],
          references: { schema: 'api', table: 'price_lists', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'api',
        table: 'seat_prices',
        foreignKey: {
          name: 'seat_prices_seat_type_code_fkey',
          columns: ['seat_type_code'],
          references: { schema: 'api', table: 'seat_types', columns: ['code'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'api',
        table: 'seats',
        foreignKey: {
          name: 'seats_layout_id_fkey',
          columns: ['layout_id'],
          references: { schema: 'api', table: 'room_layouts', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'api',
        table: 'seats',
        foreignKey: {
          name: 'seats_seat_type_code_fkey',
          columns: ['seat_type_code'],
          references: { schema: 'api', table: 'seat_types', columns: ['code'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'api',
        table: 'showtimes',
        foreignKey: {
          name: 'showtimes_cinema_id_fkey',
          columns: ['cinema_id'],
          references: { schema: 'api', table: 'cinemas', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'api',
        table: 'showtimes',
        foreignKey: {
          name: 'showtimes_layout_id_room_id_fkey',
          columns: ['layout_id', 'room_id'],
          references: { schema: 'api', table: 'room_layouts', columns: ['id', 'room_id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'api',
        table: 'showtimes',
        foreignKey: {
          name: 'showtimes_movie_id_fkey',
          columns: ['movie_id'],
          references: { schema: 'api', table: 'movies', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'api',
        table: 'showtimes',
        foreignKey: {
          name: 'showtimes_movie_version_id_movie_id_fkey',
          columns: ['movie_version_id', 'movie_id'],
          references: { schema: 'api', table: 'movie_versions', columns: ['id', 'movie_id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'api',
        table: 'showtimes',
        foreignKey: {
          name: 'showtimes_room_id_cinema_id_fkey',
          columns: ['room_id', 'cinema_id'],
          references: { schema: 'api', table: 'rooms', columns: ['id', 'cinema_id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'api',
        table: 'users',
        foreignKey: {
          name: 'users_cinema_id_fkey',
          columns: ['cinema_id'],
          references: { schema: 'api', table: 'cinemas', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'api',
        table: 'weekday_surcharges',
        foreignKey: {
          name: 'weekday_surcharges_price_list_id_fkey',
          columns: ['price_list_id'],
          references: { schema: 'api', table: 'price_lists', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'notification',
        table: 'email_logs',
        foreignKey: {
          name: 'email_logs_message_id_fkey',
          columns: ['message_id'],
          references: { schema: 'notification', table: 'outbox_messages', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      raw(
        'showtimes_room_overlap',
        `ALTER TABLE api.showtimes ADD CONSTRAINT showtimes_room_overlap EXCLUDE USING gist
          (room_id WITH =, tstzrange(start_at, blocked_until, '[)') WITH &&) WHERE (status <> 'cancelled')`,
        hasConstraint('showtimes_room_overlap'),
      ),
      raw(
        'price_lists_global_overlap',
        `ALTER TABLE api.price_lists ADD CONSTRAINT price_lists_global_overlap EXCLUDE USING gist
          (daterange(valid_from, valid_to, '[]') WITH &&) WHERE (active AND cinema_id IS NULL)`,
        hasConstraint('price_lists_global_overlap'),
      ),
      raw(
        'price_lists_cinema_overlap',
        `ALTER TABLE api.price_lists ADD CONSTRAINT price_lists_cinema_overlap EXCLUDE USING gist
          (cinema_id WITH =, daterange(valid_from, valid_to, '[]') WITH &&) WHERE (active AND cinema_id IS NOT NULL)`,
        hasConstraint('price_lists_cinema_overlap'),
      ),
      raw(
        'movies_title_trgm_idx',
        'CREATE INDEX movies_title_trgm_idx ON api.movies USING gin (title extensions.gin_trgm_ops)',
        hasIndex('movies_title_trgm_idx'),
      ),
      raw(
        'movies_original_title_trgm_idx',
        'CREATE INDEX movies_original_title_trgm_idx ON api.movies USING gin (original_title extensions.gin_trgm_ops)',
        hasIndex('movies_original_title_trgm_idx'),
      ),
      raw(
        'base seat types',
        `INSERT INTO api.seat_types (code, name, width, max_occupancy) VALUES
          ('STANDARD', 'Ghế thường', 1, 1),
          ('VIP', 'Ghế VIP', 1, 1),
          ('COUPLE', 'Ghế đôi', 2, 2)`,
        `count(*) = 3 FROM api.seat_types WHERE code IN ('STANDARD', 'VIP', 'COUPLE')`,
      ),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
