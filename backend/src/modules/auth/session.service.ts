import { randomUUID } from 'node:crypto';
import { Types } from 'mongoose';
import { env } from '@/config/env';
import { requestContext } from '@/core/context/requestContext';
import { signAccessToken, type AccessClaims } from '@/core/auth/token.service';
import { ApiError } from '@/core/http/ApiError';
import { getPermVersion } from '@/core/rbac/permission.service';
import { runWithoutTenant } from '@/core/tenancy/tenantPlugin';
import { ClinicModel } from '@/modules/platform/clinic.model';
import { StaffModel } from '@/modules/staff/staff.model';
import type { UserDoc } from '@/modules/users/user.model';
import { randomToken, sha256 } from '@/shared/crypto';
import { RefreshTokenModel } from './auth.models';

export type ClinicChoice = { id: string; name: string; slug: string; isOwner: boolean };

/** Active staff memberships of a user across clinics (clinic chosen at login, 02 §5). */
export async function clinicsOf(userId: Types.ObjectId | string): Promise<(ClinicChoice & { staffId: string })[]> {
  return runWithoutTenant(async () => {
    const staff = await StaffModel.find({ userId, status: 'active' }).setOptions({ skipTenant: true }).select('clinicId isOwner').lean();
    if (!staff.length) return [];
    const clinics = await ClinicModel.find({ _id: { $in: staff.map((s) => s.clinicId) } }).select('name slug status').lean();
    return staff
      .map((s) => {
        const c = clinics.find((x) => x._id.equals(s.clinicId));
        return c ? { id: String(c._id), name: c.name, slug: c.slug, isOwner: Boolean(s.isOwner), staffId: String(s._id) } : null;
      })
      .filter((x): x is ClinicChoice & { staffId: string } => Boolean(x));
  });
}

export async function accessTokenFor(user: Pick<UserDoc, '_id' | 'kind'>, ctx: { clinicId?: string; staffId?: string; isOwner?: boolean; impersonatorUserId?: string; readOnly?: boolean; patientId?: string } = {}): Promise<string> {
  const claims: AccessClaims = { sub: String(user._id), kind: user.kind };
  if (ctx.clinicId) {
    claims.cid = ctx.clinicId;
    claims.pv = await getPermVersion(ctx.clinicId);
  }
  if (ctx.staffId) claims.sid = ctx.staffId;
  if (ctx.isOwner) claims.own = true;
  if (ctx.impersonatorUserId) claims.imp = ctx.impersonatorUserId;
  if (ctx.readOnly) claims.ro = true;
  if (ctx.patientId) claims.pid = ctx.patientId;
  return signAccessToken(claims);
}

export type IssuedRefresh = { raw: string; expiresAt: Date; remember: boolean };

/** Creates the refresh token of a new session (the family groups it for sign-out). */
export async function createRefreshToken(userId: Types.ObjectId | string, opts: { clinicId?: string; patientId?: string; familyId?: string; remember: boolean; impersonatorUserId?: string }): Promise<IssuedRefresh> {
  const raw = randomToken(32);
  // Every session persists until sign-out: "remember this device" no longer shortens it.
  const expiresAt = new Date(Date.now() + env.JWT_REFRESH_TTL_DAYS * 86_400_000);
  const ctx = requestContext.get();
  await RefreshTokenModel.create({
    userId,
    clinicId: opts.clinicId,
    patientId: opts.patientId,
    tokenHash: sha256(raw),
    familyId: opts.familyId ?? randomUUID(),
    remember: true,
    impersonatorUserId: opts.impersonatorUserId,
    sessionId: ctx?.sessionId,
    expiresAt,
    userAgent: ctx?.userAgent,
    ip: ctx?.ip,
  });
  return { raw, expiresAt, remember: true };
}

/**
 * Renews a session (11 §1). The refresh token stays the same and its expiry slides forward, so
 * a session lasts until the user signs out, is signed out on purpose (password change, sign out
 * everywhere, access removed), or doesn't use it for JWT_REFRESH_TTL_DAYS. There is no rotation:
 * parallel tabs, reloads and replies the browser never received can't end a session.
 */
export async function renewRefreshToken(raw: string): Promise<{ refresh: IssuedRefresh; token: TokenDoc }> {
  const current = await RefreshTokenModel.findOne({ tokenHash: sha256(raw) });
  if (!current) throw ApiError.unauthenticated('SESSION_REVOKED', 'Unknown refresh token');
  if (current.revokedAt) {
    // A token the old rotating scheme replaced, still held by a browser whose session is live:
    // take it back into use instead of signing the user out.
    const live =
      current.revokedReason === 'rotated' &&
      (await RefreshTokenModel.exists({ familyId: current.familyId, revokedAt: null, expiresAt: { $gt: new Date() } }));
    if (!live) throw ApiError.unauthenticated('SESSION_REVOKED', 'Session ended');
  } else if (current.expiresAt.getTime() < Date.now()) {
    throw ApiError.unauthenticated('SESSION_REVOKED', 'Refresh token expired');
  }
  const expiresAt = new Date(Date.now() + env.JWT_REFRESH_TTL_DAYS * 86_400_000);
  await RefreshTokenModel.updateOne(
    { _id: current._id },
    { $set: { expiresAt, remember: true, lastUsedAt: new Date() }, $unset: { revokedAt: 1, revokedReason: 1, replacedByHash: 1 } },
  );
  return { refresh: { raw, expiresAt, remember: true }, token: current };
}

type TokenDoc = InstanceType<typeof RefreshTokenModel>;

export async function revokeFamilyByRaw(raw: string | undefined): Promise<void> {
  if (!raw) return;
  const t = await RefreshTokenModel.findOne({ tokenHash: sha256(raw) }).lean();
  if (t) await RefreshTokenModel.updateMany({ familyId: t.familyId, revokedAt: null }, { $set: { revokedAt: new Date(), revokedReason: 'logout' } });
}

export async function revokeAllForUser(userId: Types.ObjectId | string, exceptFamilyId?: string): Promise<void> {
  await RefreshTokenModel.updateMany(
    { userId, revokedAt: null, ...(exceptFamilyId ? { familyId: { $ne: exceptFamilyId } } : {}) },
    { $set: { revokedAt: new Date(), revokedReason: 'revoke_all' } },
  );
}

/** Sets the clinic on the current refresh family (select-clinic / switch clinic). */
export async function setFamilyClinic(raw: string | undefined, clinicId: string): Promise<void> {
  if (!raw) return;
  const t = await RefreshTokenModel.findOne({ tokenHash: sha256(raw) }).lean();
  if (t) await RefreshTokenModel.updateMany({ familyId: t.familyId, revokedAt: null }, { $set: { clinicId: new Types.ObjectId(clinicId) } });
}

export async function familyOf(raw: string | undefined): Promise<string | undefined> {
  if (!raw) return undefined;
  const t = await RefreshTokenModel.findOne({ tokenHash: sha256(raw) }).select('familyId').lean();
  return t?.familyId;
}
