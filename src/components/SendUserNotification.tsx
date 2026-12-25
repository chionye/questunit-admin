/** @format */

import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { pushNotificationsApi, type PushResult } from '@/api/endpoints';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { apiErrorMessage } from '@/lib/utils';

const TITLE_MAX = 65;
const BODY_MAX = 240;

// Send one person a push notification from their details dialog. It's also
// saved as an in-app notification, so it isn't lost if their phone can't get
// pushes.
export function SendUserNotification({ userId, name }: { userId: number; name: string }) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');

  const sendMutation = useMutation({
    mutationFn: () =>
      pushNotificationsApi.send({ audience: 'users', userIds: [userId], title: title.trim(), body: body.trim() }),
    onSuccess: (res) => {
      const data = res.data?.data as PushResult;
      if (data?.sent) toast.success(`Notification sent to ${name}`);
      else toast.success(`Saved for ${name}, but their phone isn't set up for notifications`);
      setTitle('');
      setBody('');
      setOpen(false);
    },
    onError: (err) => toast.error(apiErrorMessage(err, 'Failed to send notification')),
  });

  if (!open) {
    return (
      <div className="flex items-center justify-between">
        <h4 className="text-sm font-semibold text-gray-700">Notification</h4>
        <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
          Send notification
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <h4 className="text-sm font-semibold text-gray-700">Send {name} a notification</h4>
      <div className="space-y-1">
        <Label htmlFor={`notify-title-${userId}`}>Title</Label>
        <Input
          id={`notify-title-${userId}`}
          value={title}
          maxLength={TITLE_MAX}
          onChange={(e) => setTitle(e.target.value)}
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor={`notify-body-${userId}`}>Message</Label>
        <Textarea
          id={`notify-body-${userId}`}
          value={body}
          rows={3}
          maxLength={BODY_MAX}
          onChange={(e) => setBody(e.target.value)}
        />
      </div>
      <div className="flex gap-2">
        <Button
          size="sm"
          onClick={() => sendMutation.mutate()}
          disabled={!title.trim() || !body.trim() || sendMutation.isPending}>
          {sendMutation.isPending ? 'Sending...' : 'Send'}
        </Button>
        <Button size="sm" variant="secondary" onClick={() => setOpen(false)} disabled={sendMutation.isPending}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
