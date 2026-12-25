/** @format */

import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import {
  pushNotificationsApi,
  servicesApi,
  type PushAudience,
  type PushResult,
  type PushRole,
  type PushTarget,
} from '@/api/endpoints';
import type { RequesterUser } from '@/types';
import { Header } from '@/components/layout/Header';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { apiErrorMessage } from '@/lib/utils';

const AUDIENCES: { key: PushAudience; label: string; hint: string }[] = [
  { key: 'all', label: 'Everyone', hint: 'Request app and Render app users' },
  { key: 'requesters', label: 'Requesters', hint: 'Request app users only' },
  { key: 'renderers', label: 'Renderers', hint: 'Render app users only' },
  { key: 'users', label: 'Specific people', hint: 'Search for the people to message, in either app' },
  { key: 'service_renderers', label: 'Renderers by service', hint: 'Renderers who offer any of the services you tick' },
  { key: 'online_renderers', label: 'Online renderers', hint: 'Renderers who are online right now' },
  { key: 'unapproved_renderers', label: 'Renderers awaiting approval', hint: 'Renderers with no approved service yet, e.g. to finish their setup' },
  { key: 'inactive', label: 'Inactive users', hint: "People who haven't opened the app for a while" },
];
const ROLES: { key: PushRole; label: string }[] = [
  { key: 'all', label: 'Both apps' },
  { key: 'requesters', label: 'Requesters' },
  { key: 'renderers', label: 'Renderers' },
];
const TITLE_MAX = 65;
const BODY_MAX = 240;

const personName = (u: RequesterUser) =>
  [u.UserProfile?.firstName, u.UserProfile?.lastName].filter(Boolean).join(' ') || u.phone || u.email || `User #${u.id}`;

function useDebounced<T>(value: T, ms = 400) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return debounced;
}

// Send a push notification to the apps. Reaches people whose app has
// registered for notifications; everyone in the audience also gets it in-app.
export function PushNotificationsPage() {
  const [audience, setAudience] = useState<PushAudience>('all');
  const [people, setPeople] = useState<RequesterUser[]>([]);
  const [search, setSearch] = useState('');
  const [serviceIds, setServiceIds] = useState<number[]>([]);
  const [approvedOnly, setApprovedOnly] = useState(true);
  const [role, setRole] = useState<PushRole>('all');
  const [inactiveDays, setInactiveDays] = useState(14);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [result, setResult] = useState<PushResult | null>(null);

  const target: PushTarget = useMemo(() => {
    switch (audience) {
      case 'users':
        return { audience, userIds: people.map((p) => p.id) };
      case 'service_renderers':
        return { audience, serviceIds, approvedOnly };
      case 'inactive':
        return { audience, role, inactiveDays };
      default:
        return { audience };
    }
  }, [audience, people, serviceIds, approvedOnly, role, inactiveDays]);

  const targetReady =
    (audience !== 'users' || people.length > 0) &&
    (audience !== 'service_renderers' || serviceIds.length > 0) &&
    (audience !== 'inactive' || inactiveDays >= 1);

  const debouncedTarget = useDebounced(target);
  const previewQuery = useQuery({
    queryKey: ['push-preview', debouncedTarget],
    queryFn: () => pushNotificationsApi.preview(debouncedTarget),
    enabled: targetReady,
  });
  const preview = targetReady ? previewQuery.data?.data?.data : undefined;

  const servicesQuery = useQuery({
    queryKey: ['services', 'push'],
    queryFn: () => servicesApi.getAll({ limit: 100 }),
    enabled: audience === 'service_renderers',
  });
  const services = servicesQuery.data?.data?.data ?? [];

  const debouncedSearch = useDebounced(search.trim());
  const searchQuery = useQuery({
    queryKey: ['push-user-search', debouncedSearch],
    queryFn: () => pushNotificationsApi.searchUsers(debouncedSearch),
    enabled: audience === 'users' && debouncedSearch.length >= 2,
  });
  const matches = (searchQuery.data?.data?.data ?? []).filter((u) => !people.some((p) => p.id === u.id));

  const sendMutation = useMutation({
    mutationFn: () => pushNotificationsApi.send({ ...target, title: title.trim(), body: body.trim() }),
    onSuccess: (res) => {
      const data = res.data?.data as PushResult;
      setResult(data);
      setConfirming(false);
      setTitle('');
      setBody('');
      toast.success(`Sent to ${data?.sent ?? 0} device${data?.sent === 1 ? '' : 's'}`);
    },
    onError: (err) => {
      setConfirming(false);
      toast.error(apiErrorMessage(err, 'Failed to send notification'));
    },
  });

  const canSend = targetReady && title.trim().length > 0 && body.trim().length > 0;
  const audienceInfo = AUDIENCES.find((a) => a.key === audience);
  const reachText = preview
    ? `${preview.users} ${preview.users === 1 ? 'person' : 'people'}, ${preview.withApp} with notifications on`
    : null;

  const toggleService = (id: number) =>
    setServiceIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));

  return (
    <div>
      <Header title="Push Notifications" subtitle="Send a notification to the Request and Render apps" />

      <Card className="p-6 space-y-5 max-w-3xl">
        <div className="space-y-2">
          <Label>Send to</Label>
          <div className="flex flex-wrap gap-2" role="radiogroup">
            {AUDIENCES.map((a) => (
              <Button
                key={a.key}
                role="radio"
                aria-checked={audience === a.key}
                variant={audience === a.key ? 'default' : 'outline'}
                onClick={() => {
                  setAudience(a.key);
                  setConfirming(false);
                }}>
                {a.label}
              </Button>
            ))}
          </div>
          <p className="text-xs text-gray-500">{audienceInfo?.hint}</p>
        </div>

        {audience === 'users' && (
          <div className="space-y-2">
            <Label htmlFor="push-search">People</Label>
            {people.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {people.map((p) => (
                  <span key={p.id} className="inline-flex items-center gap-1 rounded-full bg-gray-100 px-3 py-1 text-sm">
                    {personName(p)} <span className="text-gray-400">({p.role})</span>
                    <button
                      type="button"
                      aria-label={`Remove ${personName(p)}`}
                      className="ml-1 text-gray-500 hover:text-gray-800"
                      onClick={() => setPeople((list) => list.filter((x) => x.id !== p.id))}>
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}
            <Input
              id="push-search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by name, phone or email"
            />
            {matches.length > 0 && (
              <ul className="rounded-md border divide-y max-h-56 overflow-y-auto">
                {matches.map((u) => (
                  <li key={u.id}>
                    <button
                      type="button"
                      className="w-full text-left px-3 py-2 text-sm hover:bg-gray-50"
                      onClick={() => {
                        setPeople((list) => [...list, u]);
                        setSearch('');
                      }}>
                      {personName(u)} <span className="text-gray-400">· {u.role} · {u.phone || u.email}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {audience === 'service_renderers' && (
          <div className="space-y-2">
            <Label>Services</Label>
            {servicesQuery.isLoading ? (
              <p className="text-sm text-gray-500">Loading services...</p>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                {services.map((s) => (
                  <label key={s.id} className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={serviceIds.includes(s.id)} onChange={() => toggleService(s.id)} />
                    {s.name}
                  </label>
                ))}
              </div>
            )}
            <label className="flex items-center gap-2 text-sm text-gray-700">
              <input type="checkbox" checked={approvedOnly} onChange={(e) => setApprovedOnly(e.target.checked)} />
              Only renderers approved for these services
            </label>
          </div>
        )}

        {audience === 'inactive' && (
          <div className="flex flex-wrap items-end gap-4">
            <div className="space-y-2">
              <Label>App</Label>
              <div className="flex gap-2">
                {ROLES.map((r) => (
                  <Button key={r.key} size="sm" variant={role === r.key ? 'default' : 'outline'} onClick={() => setRole(r.key)}>
                    {r.label}
                  </Button>
                ))}
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="push-days">Not seen for (days)</Label>
              <Input
                id="push-days"
                type="number"
                min={1}
                max={365}
                className="w-28"
                value={inactiveDays}
                onChange={(e) => setInactiveDays(Math.max(0, parseInt(e.target.value, 10) || 0))}
              />
            </div>
          </div>
        )}

        <p className="text-sm text-gray-600" aria-live="polite">
          {!targetReady
            ? audience === 'users'
              ? 'Add at least one person.'
              : 'Tick at least one service.'
            : previewQuery.isFetching && !preview
              ? 'Counting...'
              : reachText
                ? `Reaches ${reachText}.`
                : null}
        </p>

        <div className="space-y-2">
          <Label htmlFor="push-title">Title</Label>
          <Input
            id="push-title"
            value={title}
            maxLength={TITLE_MAX}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. New services available"
          />
          <p className="text-xs text-gray-400 text-right">{title.length}/{TITLE_MAX}</p>
        </div>

        <div className="space-y-2">
          <Label htmlFor="push-body">Message</Label>
          <Textarea
            id="push-body"
            value={body}
            maxLength={BODY_MAX}
            rows={4}
            onChange={(e) => setBody(e.target.value)}
            placeholder="What do you want to tell them?"
          />
          <p className="text-xs text-gray-400 text-right">{body.length}/{BODY_MAX}</p>
        </div>

        {confirming ? (
          <div className="rounded-md bg-amber-50 p-4 space-y-3">
            <p className="text-sm text-amber-800">
              Send "{title.trim()}" to <strong>{audienceInfo?.label}</strong>
              {reachText ? ` (${reachText})` : ''}? This can't be undone.
            </p>
            <div className="flex gap-2">
              <Button onClick={() => sendMutation.mutate()} disabled={sendMutation.isPending}>
                {sendMutation.isPending ? 'Sending...' : 'Yes, send'}
              </Button>
              <Button variant="secondary" onClick={() => setConfirming(false)} disabled={sendMutation.isPending}>
                Cancel
              </Button>
            </div>
          </div>
        ) : (
          <Button onClick={() => setConfirming(true)} disabled={!canSend}>
            Send notification
          </Button>
        )}

        {result && (
          <div className="rounded-md bg-gray-50 p-4 text-sm text-gray-700" role="status">
            Sent to <strong>{result.sent}</strong> of {result.withApp} devices with notifications on
            ({result.users} {result.users === 1 ? 'person' : 'people'} in the audience).
            {result.failed > 0 && <> {result.failed} couldn't be delivered.</>}
            {result.withApp < result.users && (
              <> The rest haven't allowed notifications in the latest app yet.</>
            )}
          </div>
        )}
      </Card>
    </div>
  );
}
