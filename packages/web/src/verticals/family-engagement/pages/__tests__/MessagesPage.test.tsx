import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { toast } from 'sonner';
import { MessagesPage } from '../MessagesPage';

const mockCreateThreadMutate = vi.fn();
const mockSendMessageMutate = vi.fn();
const mockUseFamilyMemberProfile = vi.fn();
const mockUseMessageThreads = vi.fn();
const mockUseAuth = vi.fn();

vi.mock('sonner', () => ({
  toast: {
    error: vi.fn(),
    success: vi.fn(),
  },
}));

vi.mock('@/core/hooks', () => ({
  useAuth: () => mockUseAuth(),
}));

vi.mock('../../hooks', () => ({
  useFamilyMemberProfile: (...args: unknown[]) => mockUseFamilyMemberProfile(...args),
  useMessageThreads: (...args: unknown[]) => mockUseMessageThreads(...args),
  useMessagesInThread: () => ({
    data: [],
    isLoading: false,
  }),
  useSendMessage: () => ({
    mutate: mockSendMessageMutate,
    isPending: false,
  }),
  useCreateMessageThread: () => ({
    mutate: mockCreateThreadMutate,
    isPending: false,
  }),
}));

vi.mock('../../components', () => ({
  MessageList: () => <div>MessageList</div>,
  MessageThread: () => <div>MessageThread</div>,
  MessageComposer: () => <div>MessageComposer</div>,
}));

function renderMessagesPage() {
  return render(
    <MemoryRouter>
      <MessagesPage />
    </MemoryRouter>
  );
}

describe('MessagesPage error handling', () => {
  const alertMock = vi.fn();
  const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

  beforeEach(() => {
    vi.clearAllMocks();
    mockCreateThreadMutate.mockReset();
    vi.stubGlobal('alert', alertMock);
    mockUseAuth.mockReturnValue({
      user: { id: 'fm-1' },
    });
    mockUseMessageThreads.mockReturnValue({
      data: [],
      isLoading: false,
    });
    mockUseFamilyMemberProfile.mockReturnValue({
      data: { clientId: 'client-1' },
    });
  });

  it('shows toast.error instead of window.alert when fields are missing', async () => {
    const user = userEvent.setup();
    renderMessagesPage();

    await user.click(screen.getByRole('button', { name: 'New Message' }));
    await user.click(screen.getByRole('button', { name: 'Send Message' }));

    expect(toast.error).toHaveBeenCalledWith('Please fill in all fields');
    expect(alertMock).not.toHaveBeenCalled();
  });

  it('shows toast.error instead of window.alert when clientId is missing', async () => {
    const user = userEvent.setup();
    mockUseFamilyMemberProfile.mockReturnValue({ data: null });
    renderMessagesPage();

    await user.click(screen.getByRole('button', { name: 'New Message' }));
    await user.type(screen.getByPlaceholderText('What is this about?'), 'Schedule question');
    await user.type(screen.getByPlaceholderText('Type your message...'), 'When is the next visit?');
    await user.click(screen.getByRole('button', { name: 'Send Message' }));

    expect(toast.error).toHaveBeenCalledWith(
      'Unable to create message. Please try refreshing the page.'
    );
    expect(alertMock).not.toHaveBeenCalled();
  });

  it('shows toast.error and logs sanitized error without raw payload on create failure', async () => {
    const user = userEvent.setup();
    const rawError = new Error('PHI patient Jane Doe SSN 123-45-6789');
    mockCreateThreadMutate.mockImplementation((_input, options) => {
      options?.onError?.(rawError);
    });

    renderMessagesPage();

    await user.click(screen.getByRole('button', { name: 'New Message' }));
    await user.type(screen.getByPlaceholderText('What is this about?'), 'Schedule question');
    await user.type(screen.getByPlaceholderText('Type your message...'), 'When is the next visit?');
    await user.click(screen.getByRole('button', { name: 'Send Message' }));

    expect(toast.error).toHaveBeenCalledWith(
      'Failed to create message thread. Please try again.'
    );
    expect(alertMock).not.toHaveBeenCalled();
    expect(consoleErrorSpy).toHaveBeenCalledWith('Failed to create message thread');
    expect(consoleErrorSpy).not.toHaveBeenCalledWith(rawError);
  });

  it('uses user.familyMemberIds[0] and user.familyClientIds[0] instead of user.id', async () => {
    const user = userEvent.setup();
    mockUseAuth.mockReturnValue({
      user: {
        id: 'user-auth-1',
        familyMemberIds: ['fm-real-1'],
        familyClientIds: ['client-real-1'],
      },
    });
    mockUseFamilyMemberProfile.mockReturnValue({ data: null });

    renderMessagesPage();

    expect(mockUseFamilyMemberProfile).toHaveBeenCalledWith('fm-real-1');
    expect(mockUseMessageThreads).toHaveBeenCalledWith('fm-real-1');

    await user.click(screen.getByRole('button', { name: 'New Message' }));
    await user.type(screen.getByPlaceholderText('What is this about?'), 'Care question');
    await user.type(screen.getByPlaceholderText('Type your message...'), 'Hello care team');
    await user.click(screen.getByRole('button', { name: 'Send Message' }));

    expect(mockCreateThreadMutate).toHaveBeenCalledWith(
      {
        familyMemberId: 'fm-real-1',
        clientId: 'client-real-1',
        subject: 'Care question',
        initialMessage: 'Hello care team',
      },
      expect.any(Object)
    );
    expect(toast.error).not.toHaveBeenCalled();
  });
});
