import { ApiError, communityRequest } from '../ApiService';
import type { CardDraft } from './communityCard';

export type Member = { id: string; alias: string };
type Connection = Member & { approved: boolean };
export type CommunityProfile = { profile: Member | null; incoming: Connection[]; following: Connection[]; blocked: Member[]; muted: Member[] };
type PublicCard = Omit<CardDraft, 'audience'> & { id: string; alias: string };
export type FeedCard = PublicCard & { author: string; mine: boolean; kudos: number; gaveKudos: boolean };
export type Publication = PublicCard & { clientId: string; state: 'published' | 'hidden' };
export type ReportReason = 'privacy' | 'abuse' | 'spam' | 'misleading';
export const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const segment = (id: string) => {
  if (!uuid.test(id)) throw new ApiError(400, 'Enter a valid community invite code.');
  return id;
};
const obj = (value: unknown) => typeof value === 'object' && value !== null && !Array.isArray(value)
  ? value as Record<string, unknown> : {};
const items = (value: unknown) => Array.isArray(value) ? value : [];
const member = (value: unknown) => {
  const row = obj(value);
  return typeof row.id === 'string' && uuid.test(row.id) && typeof row.alias === 'string'
    ? { id: row.id, alias: row.alias } : null;
};
const members = (value: unknown) => items(value).flatMap(item => {
  const row = member(item);
  return row ? [row] : [];
});
const edges = (value: unknown) => items(value).flatMap(item => {
  const row = member(item);
  return row ? [{ ...row, approved: obj(item).approved === true }] : [];
});
const card = (value: unknown): PublicCard | null => {
  const row = obj(value);
  if (!member(row) || typeof row.sport !== 'string' || (row.theme !== 'sun' && row.theme !== 'night') ||
      typeof row.minutes !== 'number' || !Number.isInteger(row.minutes) ||
      (row.distance100m !== null && (typeof row.distance100m !== 'number' || !Number.isInteger(row.distance100m)))) return null;
  return { ...member(row)!, sport: row.sport as PublicCard['sport'], minutes: row.minutes, distance100m: row.distance100m, theme: row.theme };
};

export async function readCommunity(token: string) {
  const state = obj(await communityRequest(token, '/me'));
  const profile: CommunityProfile = { profile: member(state.profile), incoming: edges(state.incoming), following: edges(state.following),
    blocked: members(state.blocked), muted: members(state.muted) };
  const [feed, published] = await Promise.all([
    profile.profile ? communityRequest(token, '/feed') : Promise.resolve([]),
    communityRequest(token, '/publications'),
  ]);
  return { ...profile, feed: items(feed).flatMap((item): FeedCard[] => {
    const row = obj(item), parsed = card(item);
    return parsed && typeof row.author === 'string' && uuid.test(row.author) ? [{ ...parsed, author: row.author, mine: row.mine === true,
      kudos: typeof row.kudos === 'number' && Number.isSafeInteger(row.kudos) && row.kudos >= 0 ? row.kudos : 0, gaveKudos: row.gaveKudos === true }] : [];
  }), published: items(published).flatMap((item): Publication[] => {
    const row = obj(item), parsed = card(item);
    return parsed && typeof row.clientId === 'string' && uuid.test(row.clientId) && (row.state === 'published' || row.state === 'hidden')
      ? [{ ...parsed, clientId: row.clientId, state: row.state }] : [];
  }) };
}

export const joinCommunity = (token: string, alias: string) => communityRequest(token, '/me',
  { method: 'PUT', body: { alias, consent: 'approved-followers-v1' } });
export const leaveCommunity = (token: string) => communityRequest(token, '/me', { method: 'DELETE' });
export const followMember = (token: string, id: string, follow = true) =>
  communityRequest(token, `/following/${segment(id)}`, { method: follow ? 'PUT' : 'DELETE' });
export const allowFollower = (token: string, id: string, allow: boolean) =>
  communityRequest(token, `/followers/${segment(id)}`, { method: allow ? 'PUT' : 'DELETE' });
export const restrictMember = (token: string, id: string, kind: 'block' | 'mute', enabled: boolean) =>
  communityRequest(token, `/restrictions/${kind}/${segment(id)}`, { method: enabled ? 'PUT' : 'DELETE' });
export const publishCard = (token: string, id: string, draft: CardDraft) =>
  communityRequest(token, `/publications/${segment(id)}`, { method: 'PUT', body: {
    audience: 'approved-followers', sport: draft.sport, distance100m: draft.distance100m, minutes: draft.minutes, theme: draft.theme,
  } });
export const withdrawCard = (token: string, id: string) => communityRequest(token, `/publications/${segment(id)}`, { method: 'DELETE' });
export const reportCard = (token: string, id: string, reason: ReportReason) =>
  communityRequest(token, `/cards/${segment(id)}/report`, { method: 'PUT', body: { reason } });
export const kudosCard = (token: string, id: string, enabled: boolean) =>
  communityRequest(token, `/cards/${segment(id)}/kudos`, { method: enabled ? 'PUT' : 'DELETE' });
