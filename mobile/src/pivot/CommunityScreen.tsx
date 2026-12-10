import { useEffect, useRef, useState } from 'react';
import { Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { ApiError, communityPreview } from '../ApiService';
import { allowFollower, followMember, joinCommunity, kudosCard, leaveCommunity, publishCard, readCommunity, reportCard, restrictMember, uuid, withdrawCard } from './communityClient';
import type { FeedCard, ReportReason } from './communityClient';
import { projectCard } from './communityCard';
import type { CardDraft } from './communityCard';
import { Button, colors, Label, Page, Row } from './PivotUI';
import type { Recorder } from './useRecorder';

const reasons: ReportReason[] = ['privacy', 'abuse', 'spam', 'misleading'];
const summary = (card: Pick<CardDraft, 'sport' | 'distance100m' | 'minutes'>) =>
  `${card.sport} · about ${card.minutes} min${card.distance100m == null ? '' : ` · ${(card.distance100m / 10).toFixed(1)} km`}`;
const aliasRule = /^[A-Za-z0-9][A-Za-z0-9_. -]{1,23}$/;

export function CommunityScreen({ token, recorder, back }: { token?: string; recorder: Recorder; back: () => void }) {
  const [state, setState] = useState<Awaited<ReturnType<typeof readCommunity>>>();
  const [alias, setAlias] = useState('');
  const [invite, setInvite] = useState('');
  const [confirm, setConfirm] = useState<'join' | 'leave'>();
  const [report, setReport] = useState<FeedCard>();
  const [selected, setSelected] = useState<string>();
  const [theme, setTheme] = useState<CardDraft['theme']>('sun');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const alive = useRef(false);
  const request = useRef(false);
  const tokenRef = useRef(token);
  tokenRef.current = token;
  const current = (session: string) => alive.current && tokenRef.current === session;
  const failed = (failure: unknown) => {
    if (failure instanceof ApiError && failure.status === 409) return 'The publication changed or was withdrawn. Check the current status.';
    if (failure instanceof ApiError && failure.status === 401) return 'Sign in again to use Community.';
    return 'Community could not complete the request. Check the service and try again.';
  };
  useEffect(() => {
    alive.current = true;
    setState(undefined); setError(''); setNotice('');
    if (token && communityPreview) {
      void readCommunity(token).then(data => { if (current(token)) setState(data); })
        .catch(failure => { if (current(token)) setError(failed(failure)); });
    }
    return () => { alive.current = false; };
  }, [token]);

  const run = (work: (session: string) => Promise<unknown>, done?: string, extraRefresh = true) => {
    if (!token || request.current) return;
    request.current = true;
    const session = token;
    setBusy(true); setError(''); setNotice('');
    void work(session).then(async () => {
      if (!current(session)) return;
      if (done) setNotice(done);
      if (extraRefresh) {
        setState(undefined);
        const fresh = await readCommunity(session);
        if (current(session)) setState(fresh);
      }
    }).catch(failure => { if (current(session)) setError(failed(failure)); })
      .finally(() => { request.current = false; if (current(session)) setBusy(false); });
  };
  if (!communityPreview || !token) return <Page title="Community" back={back}>
    <Label muted>{!communityPreview ? 'Follower-only community is not enabled in this build.'
      : 'Sign in to access the follower-only community preview.'}</Label>
  </Page>;

  const withdraw = (id: string) => run(async session => {
    await withdrawCard(session, id);
    if (!current(session)) return;
    if (recorder.enabled && !await recorder.clearPublication(id)) throw new Error('Local publication acknowledgement failed.');
  }, 'Card withdrawn. The private activity was not deleted.');
  const mine = new Map(state?.published.map(row => [row.clientId, row]) ?? []);
  const marks = new Map(recorder.publications.map(row => [row.id, row.card]));
  const pending = recorder.publications.filter(row => !mine.has(row.id));
  const activity = recorder.history.find(row => row.id === selected);
  const projection = activity ? (marks.get(activity.id) ?? projectCard(activity, theme)) : null;

  return <Page title="Community" subtitle="Staging preview · Approved followers only" back={back}>
    {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
    {!!notice && <Text accessibilityLiveRegion="polite">{notice}</Text>}
    {!state ? <Label muted>{error ? 'No feed is shown while access is being checked.' : 'Checking community access…'}</Label> : <>
      {!state.profile ? <>
        <Label muted>Joining creates an alias and invite code. No activity is shared when you join.</Label>
        <TextInput accessibilityLabel="Community alias" placeholder="Community alias" value={alias} onChangeText={setAlias}
          autoCapitalize="none" maxLength={24} style={s.input} />
        {confirm === 'join' ? <>
          <Label muted>People can request access using your invite code. You approve each follower before they can read any card you choose to share.</Label>
          <Button disabled={busy || !aliasRule.test(alias.trim())} onPress={() => run(async session => {
            await joinCommunity(session, alias.trim()); if (current(session)) setConfirm(undefined);
          })}>Join with approved followers only</Button>
          <Button secondary onPress={() => setConfirm(undefined)}>Cancel</Button>
        </> : <Button onPress={() => setConfirm('join')}>Review community access</Button>}
      </> : <>
        <Row title={state.profile.alias} subtitle={`Invite code: ${state.profile.id}`} />
        <Button secondary onPress={() => {
          void Share.share({ message: `My AERIVA community invite code: ${state.profile!.id}` }).catch(() => setError('Could not share the invite code.'));
        }}>Share my invite code</Button>
        <TextInput accessibilityLabel="Follower invite code" placeholder="Paste another member’s invite code" autoCapitalize="none"
          maxLength={36} value={invite} onChangeText={setInvite} style={s.input} />
        <Button secondary disabled={busy || !uuid.test(invite.trim())} onPress={() => run(async session => {
          await followMember(session, invite.trim()); if (current(session)) setInvite('');
        }, 'Follow request sent. The other member must approve it.')}>Request to follow</Button>
        {state.incoming.map(member => <View key={`follower:${member.id}`} style={s.card}>
          <Label>{`${member.alias} · ${member.approved ? 'Approved follower' : 'Follow request'}`}</Label>
          {!member.approved && <Button disabled={busy} onPress={() => run(session => allowFollower(session, member.id, true))}>Approve follower</Button>}
          <Button secondary disabled={busy} onPress={() => run(session => allowFollower(session, member.id, false))}>{member.approved ? 'Remove follower' : 'Decline request'}</Button>
          <Button secondary disabled={busy} onPress={() => run(session => restrictMember(session, member.id, 'block', true))}>Block member</Button>
        </View>)}
        {state.following.map(member => <View key={`following:${member.id}`} style={s.card}>
          <Label>{`${member.alias} · ${member.approved ? 'Following' : 'Awaiting approval'}`}</Label>
          <Button secondary disabled={busy} onPress={() => run(session => followMember(session, member.id, false))}>{member.approved ? 'Unfollow' : 'Cancel request'}</Button>
        </View>)}
        <Label>Share an activity card</Label>
        <Label muted small>Only rounded distance, duration, sport and theme are shared. No title, route, timing, sensor or comfort data.</Label>
        {projection && activity ? <View style={s.card}>
          <Label>{summary(projection)}</Label>
          <Label muted small>Audience: approved followers · self-reported · not a competition result</Label>
          {!marks.has(activity.id) && <View style={s.actions}>
            <Button secondary={theme !== 'sun'} onPress={() => setTheme('sun')}>Sun theme</Button>
            <Button secondary={theme !== 'night'} onPress={() => setTheme('night')}>Night theme</Button>
          </View>}
          <Button disabled={busy || recorder.busy} onPress={() => run(async session => {
            const marked = await recorder.markPublication(activity.id, projection.theme);
            if (!marked || !current(session)) throw new Error('Local publish intent was not confirmed.');
            await publishCard(session, activity.id, marked);
            if (current(session)) setSelected(undefined);
          }, 'Card shared with approved followers.')}>Publish to approved followers</Button>
          <Button secondary disabled={busy} onPress={() => setSelected(undefined)}>Cancel</Button>
        </View> : recorder.history.filter(row => !mine.has(row.id) && !marks.has(row.id) && projectCard(row, theme)).slice(0, 20).map(row => (
          <Row key={row.id} title={`Preview card: ${row.title}`} onPress={() => setSelected(row.id)} />))}
        <Label>Follower feed</Label>
        {!state.feed.length && <Label muted>No visible cards yet.</Label>}
        {state.feed.map(item => <View key={item.id} style={[s.card, item.theme === 'night' && s.night]}>
          <Label light={item.theme === 'night'}>{item.alias}</Label>
          <Label light={item.theme === 'night'}>{summary(item)}</Label>
          <Label light={item.theme === 'night'} small>{`Self-reported · no location · ${item.kudos} kudos`}</Label>
          {!item.mine && (report?.id === item.id ? <>
            {reasons.map(reason => <Button key={reason} secondary disabled={busy} onPress={() => run(async session => {
              await reportCard(session, item.id, reason); if (current(session)) setReport(undefined);
            }, 'Report submitted.')}>{`Report: ${reason}`}</Button>)}
            <Button secondary onPress={() => setReport(undefined)}>Cancel report</Button>
          </> : <>
            <Button secondary disabled={busy} onPress={() => run(session => kudosCard(session, item.id, !item.gaveKudos))}>
              {item.gaveKudos ? 'Remove kudos' : 'Give kudos'}
            </Button>
            <Button secondary disabled={busy} onPress={() => setReport(item)}>Report card…</Button>
            <Button secondary disabled={busy} onPress={() => run(session => restrictMember(session, item.author, 'mute', true))}>Mute author</Button>
            <Button secondary disabled={busy} onPress={() => run(session => restrictMember(session, item.author, 'block', true))}>Block author</Button>
          </>)}
        </View>)}
        {state.muted.map(member => <Row key={`mute:${member.id}`} title={`Unmute ${member.alias}`} onPress={() => run(session => restrictMember(session, member.id, 'mute', false))} />)}
        {state.blocked.map(member => <Row key={`block:${member.id}`} title={`Unblock ${member.alias}`} onPress={() => run(session => restrictMember(session, member.id, 'block', false))} />)}
        {confirm === 'leave' ? <>
          <Label muted>Leaving removes your cards from followers and removes follow relationships. The private journal is not changed.</Label>
          <Button danger disabled={busy} onPress={() => run(async session => {
            await leaveCommunity(session);
            if (current(session)) setConfirm(undefined);
          }, 'Community access removed.')}>Leave and withdraw all cards</Button>
          <Button secondary onPress={() => setConfirm(undefined)}>Cancel</Button>
        </> : <Button danger onPress={() => setConfirm('leave')}>Leave community…</Button>}
      </>}
      <Label>Manage publications</Label>
      {!state.published.length && !pending.length && <Label muted>No cards or pending publications.</Label>}
      {state.published.map(item => <View key={item.clientId} style={s.card}>
        <Label>{`${summary(item)} · ${item.state === 'hidden' ? 'Hidden by moderation' : 'Shared with approved followers'}`}</Label>
        <Button danger disabled={busy} onPress={() => withdraw(item.clientId)}>Withdraw card</Button>
      </View>)}
      {pending.map(item => <View key={item.id} style={s.card}>
        <Label>{summary(item.card)}</Label>
        <Label muted small>Publication not confirmed or already withdrawn. You can withdraw it before deleting the activity.</Label>
        {state.profile && <Button secondary disabled={busy} onPress={() => setSelected(item.id)}>Review pending card</Button>}
        <Button danger disabled={busy} onPress={() => withdraw(item.id)}>Withdraw and clear pending card</Button>
      </View>)}
    </>}
    <Button secondary disabled={busy} onPress={() => run(async () => undefined)}>Refresh community</Button>
  </Page>;
}

const s = StyleSheet.create({
  card: { gap: 9, padding: 12, borderRadius: 16, backgroundColor: colors.surface }, night: { backgroundColor: '#303640' },
  input: { backgroundColor: colors.surface, color: colors.ink, borderRadius: 10, minHeight: 48, fontSize: 16, paddingHorizontal: 12 },
  actions: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' }, error: { color: colors.danger },
});
