import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const send = vi.fn();
const preview = vi.fn();
const searchUsers = vi.fn();
const getServices = vi.fn();
vi.mock('@/api/endpoints', () => ({
  pushNotificationsApi: {
    send: (...a: unknown[]) => send(...a),
    preview: (...a: unknown[]) => preview(...a),
    searchUsers: (...a: unknown[]) => searchUsers(...a),
  },
  servicesApi: { getAll: (...a: unknown[]) => getServices(...a) },
}));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/components/layout/Header', () => ({ Header: ({ title }: { title: string }) => <h1>{title}</h1> }));

import { PushNotificationsPage } from '@/pages/PushNotifications';
import { SendUserNotification } from '@/components/SendUserNotification';

const renderPage = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <PushNotificationsPage />
    </QueryClientProvider>,
  );

beforeEach(() => {
  preview.mockReset().mockImplementation(async (target: { audience: string }) => ({
    data: { success: true, data: { audience: target.audience, users: 40, withApp: 25 } },
  }));
  searchUsers.mockReset().mockResolvedValue({
    data: {
      success: true,
      data: [{ id: 12, role: 'renderer', phone: '+2348012345678', email: null, UserProfile: { firstName: 'Ada', lastName: 'Obi' } }],
    },
  });
  getServices.mockReset().mockResolvedValue({
    data: { success: true, data: [{ id: 2, name: 'Cleaning' }, { id: 5, name: 'Babysitting' }] },
  });
  send.mockReset().mockResolvedValue({
    data: { success: true, data: { audience: 'renderers', users: 40, withApp: 25, sent: 24, failed: 1 } },
  });
});

describe('Push Notifications page', () => {
  it("can't send without a title and message", () => {
    renderPage();
    expect(screen.getByRole('button', { name: 'Send notification' })).toBeDisabled();
  });

  it('asks for confirmation, then sends to the chosen audience', async () => {
    renderPage();
    await userEvent.click(screen.getByRole('radio', { name: 'Renderers' }));
    await userEvent.type(screen.getByLabelText('Title'), 'Busy weekend');
    await userEvent.type(screen.getByLabelText('Message'), 'Go online for more requests');
    await userEvent.click(screen.getByRole('button', { name: 'Send notification' }));

    expect(send).not.toHaveBeenCalled();
    expect(screen.getByText(/Send "Busy weekend" to/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Yes, send' }));

    await waitFor(() =>
      expect(send).toHaveBeenCalledWith({ audience: 'renderers', title: 'Busy weekend', body: 'Go online for more requests' }),
    );
    expect(await screen.findByRole('status')).toHaveTextContent('Sent to 24 of 25 devices');
  });

  it('shows how many people the audience reaches before sending', async () => {
    renderPage();
    expect(await screen.findByText('Reaches 40 people, 25 with notifications on.')).toBeInTheDocument();
    expect(preview).toHaveBeenCalledWith({ audience: 'all' });
  });

  it('sends to specific people found by search', async () => {
    renderPage();
    await userEvent.click(screen.getByRole('radio', { name: 'Specific people' }));
    expect(screen.getByText('Add at least one person.')).toBeInTheDocument();

    await userEvent.type(screen.getByLabelText('People'), 'Ada');
    await userEvent.click(await screen.findByRole('button', { name: /Ada Obi/ }));
    expect(screen.getByRole('button', { name: 'Remove Ada Obi' })).toBeInTheDocument();

    await userEvent.type(screen.getByLabelText('Title'), 'Hello');
    await userEvent.type(screen.getByLabelText('Message'), 'Your tools have arrived');
    await userEvent.click(screen.getByRole('button', { name: 'Send notification' }));
    await userEvent.click(screen.getByRole('button', { name: 'Yes, send' }));

    await waitFor(() =>
      expect(send).toHaveBeenCalledWith({ audience: 'users', userIds: [12], title: 'Hello', body: 'Your tools have arrived' }),
    );
  });

  it('sends to renderers of the ticked services', async () => {
    renderPage();
    await userEvent.click(screen.getByRole('radio', { name: 'Renderers by service' }));
    expect(screen.getByRole('button', { name: 'Send notification' })).toBeDisabled();
    await userEvent.click(await screen.findByLabelText('Babysitting'));

    await userEvent.type(screen.getByLabelText('Title'), 'New ages');
    await userEvent.type(screen.getByLabelText('Message'), 'Babysitting now covers 2-13');
    await userEvent.click(screen.getByRole('button', { name: 'Send notification' }));
    await userEvent.click(screen.getByRole('button', { name: 'Yes, send' }));

    await waitFor(() =>
      expect(send).toHaveBeenCalledWith({
        audience: 'service_renderers',
        serviceIds: [5],
        approvedOnly: true,
        title: 'New ages',
        body: 'Babysitting now covers 2-13',
      }),
    );
  });

  it('sends to inactive users of one app', async () => {
    renderPage();
    await userEvent.click(screen.getByRole('radio', { name: 'Inactive users' }));
    await userEvent.click(screen.getByRole('button', { name: 'Requesters' }));
    const days = screen.getByLabelText('Not seen for (days)');
    await userEvent.clear(days);
    await userEvent.type(days, '30');
    await userEvent.type(screen.getByLabelText('Title'), 'We miss you');
    await userEvent.type(screen.getByLabelText('Message'), 'Book a service today');
    await userEvent.click(screen.getByRole('button', { name: 'Send notification' }));
    await userEvent.click(screen.getByRole('button', { name: 'Yes, send' }));

    await waitFor(() =>
      expect(send).toHaveBeenCalledWith(
        expect.objectContaining({ audience: 'inactive', role: 'requesters', inactiveDays: 30 }),
      ),
    );
  });
});

describe('sending one person a notification', () => {
  it('sends to just that user', async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <SendUserNotification userId={7} name="Lewa Spa" />
      </QueryClientProvider>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Send notification' }));
    await userEvent.type(screen.getByLabelText('Title'), 'Balance updated');
    await userEvent.type(screen.getByLabelText('Message'), 'You can withdraw now');
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));

    await waitFor(() =>
      expect(send).toHaveBeenCalledWith({
        audience: 'users',
        userIds: [7],
        title: 'Balance updated',
        body: 'You can withdraw now',
      }),
    );
  });
});
