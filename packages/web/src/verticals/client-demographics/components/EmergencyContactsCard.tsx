import React, { useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui/button.js';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card.js';
import { Badge } from '@/components/ui/badge.js';
import { Input } from '@/components/ui/input.js';
import { Label } from '@/components/ui/label.js';
import { Checkbox } from '@/components/ui/checkbox.js';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog.js';
import { usePermissions, useSectionAccess } from '@/core/hooks';
import { formatPhone } from '@/core/utils';
import {
  useAddEmergencyContact,
  useUpdateEmergencyContact,
  useRemoveEmergencyContact,
  useUpdateClient,
} from '../hooks';
import type { Client, EmergencyContact } from '../types';

interface ContactForm {
  name: string;
  relationship: string;
  phone: string;
  phoneType: 'MOBILE' | 'HOME' | 'WORK';
  email: string;
  isPrimary: boolean;
  canMakeHealthcareDecisions: boolean;
  notes: string;
}

const EMPTY_FORM: ContactForm = {
  name: '',
  relationship: '',
  phone: '',
  phoneType: 'MOBILE',
  email: '',
  isPrimary: false,
  canMakeHealthcareDecisions: false,
  notes: '',
};

function toForm(c: EmergencyContact): ContactForm {
  return {
    name: c.name,
    relationship: c.relationship,
    phone: c.phone.number,
    phoneType: c.phone.type,
    email: c.email ?? '',
    isPrimary: c.isPrimary,
    canMakeHealthcareDecisions: c.canMakeHealthcareDecisions,
    notes: c.notes ?? '',
  };
}

function validateForm(f: ContactForm): string | null {
  if (!f.name.trim()) return 'Name is required';
  if (!f.relationship.trim()) return 'Relationship is required';
  if (!f.phone.trim()) return 'Phone is required';
  const digits = f.phone.replace(/\D/g, '');
  const normalized = digits.startsWith('1') && digits.length === 11 ? digits.slice(1) : digits;
  if (normalized.length !== 10) return 'Phone must be 10 digits';
  return null;
}

export const EmergencyContactsCard: React.FC<{ client: Client }> = ({ client }) => {
  const { canAny } = usePermissions();
  const { canWrite } = useSectionAccess('clients');
  const editable = canAny(['clients:update', 'clients:write']) && canWrite !== false;
  const contacts = client.emergencyContacts;

  const addMutation = useAddEmergencyContact();
  const updateMutation = useUpdateEmergencyContact();
  const removeMutation = useRemoveEmergencyContact();
  const updateClient = useUpdateClient();

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<EmergencyContact | null>(null);
  const [form, setForm] = useState<ContactForm>(EMPTY_FORM);
  const [error, setError] = useState<string | null>(null);

  const openAdd = () => {
    setEditing(null);
    setForm({ ...EMPTY_FORM, isPrimary: contacts.length === 0 });
    setError(null);
    setOpen(true);
  };

  const openEdit = (c: EmergencyContact) => {
    setEditing(c);
    setForm(toForm(c));
    setError(null);
    setOpen(true);
  };

  const buildInput = (f: ContactForm) => ({
    name: f.name.trim(),
    relationship: f.relationship.trim(),
    phone: { number: f.phone.trim(), type: f.phoneType, canReceiveSMS: false },
    isPrimary: f.isPrimary,
    canMakeHealthcareDecisions: f.canMakeHealthcareDecisions,
    ...(f.email.trim() ? { email: f.email.trim() } : {}),
    ...(f.notes.trim() ? { notes: f.notes.trim() } : {}),
  });

  const handleSubmit = async (e: React.SyntheticEvent) => {
    e.preventDefault();
    const problem = validateForm(form);
    if (problem) {
      setError(problem);
      return;
    }
    const input = buildInput(form);
    try {
      if (!editing) {
        await addMutation.mutateAsync({ clientId: client.id, input });
      } else if (editing.id) {
        await updateMutation.mutateAsync({ clientId: client.id, contactId: editing.id, input });
      } else {
        const next = contacts.map((c) => (c === editing ? { ...input, id: crypto.randomUUID() } : c));
        await updateClient.mutateAsync({ id: client.id, input: { emergencyContacts: next } });
      }
      setOpen(false);
    } catch {
      // Error toast is handled by the mutation.
    }
  };

  const handleRemove = async (c: EmergencyContact) => {
    if (contacts.length <= 1) return;
    if (!window.confirm('Remove this emergency contact?')) return;
    try {
      await removeMutation.mutateAsync({ clientId: client.id, contactId: c.id });
    } catch {
      // Error toast is handled by the mutation.
    }
  };

  const set = <K extends keyof ContactForm>(key: K, value: ContactForm[K]) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  return (
    <Card data-testid="client-emergency-contacts-card">
      <CardHeader className="pb-3 flex flex-row items-center justify-between gap-2">
        <CardTitle className="text-lg font-medium">Emergency Contacts</CardTitle>
        {editable && (
          <Button type="button" variant="outline" className="min-h-[44px]" onClick={openAdd}>
            Add Emergency Contact
          </Button>
        )}
      </CardHeader>
      <CardContent>
        {contacts.length === 0 ? (
          <div role="alert" className="flex items-start gap-2 text-sm text-amber-800">
            <AlertTriangle className="h-5 w-5 mt-0.5" />
            <p>No emergency contact on file. Add at least one emergency contact for this client.</p>
          </div>
        ) : (
          <div className="space-y-4">
            {contacts.map((contact) => (
              <div key={contact.id} className="border-b border-gray-200 last:border-0 pb-4 last:pb-0">
                <div className="flex justify-between items-start gap-2">
                  <div className="min-w-0">
                    <p className="font-medium text-gray-900 break-words">{contact.name}</p>
                    <p className="text-sm text-gray-600">{contact.relationship}</p>
                  </div>
                  {contact.isPrimary && <Badge variant="secondary">Primary</Badge>}
                </div>
                <div className="mt-2 space-y-1">
                  <p className="text-sm text-gray-600">
                    <a href={`tel:${contact.phone.number}`}>{formatPhone(contact.phone.number)}</a>
                  </p>
                  {contact.email && <p className="text-sm text-gray-600 break-words">{contact.email}</p>}
                  {contact.canMakeHealthcareDecisions && (
                    <p className="text-xs text-gray-500">Authorized for healthcare decisions</p>
                  )}
                  {contact.notes && <p className="text-xs text-gray-500">{contact.notes}</p>}
                </div>
                {editable && (
                  <div className="mt-2 flex gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="min-h-[44px]"
                      aria-label={`Edit emergency contact ${contact.name}`}
                      onClick={() => openEdit(contact)}
                    >
                      Edit Contact
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="min-h-[44px]"
                      aria-label={`Remove emergency contact ${contact.name}`}
                      disabled={contacts.length <= 1}
                      title={contacts.length <= 1 ? 'At least one emergency contact is required' : undefined}
                      onClick={() => {
                        void handleRemove(contact);
                      }}
                    >
                      Remove
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </CardContent>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <form onSubmit={(e) => { void handleSubmit(e); }} className="space-y-3">
            <DialogHeader>
              <DialogTitle>{editing ? 'Edit Emergency Contact' : 'Add Emergency Contact'}</DialogTitle>
              <DialogDescription>Name, relationship and phone are required.</DialogDescription>
            </DialogHeader>
            <div>
              <Label htmlFor="ec-name">Name *</Label>
              <Input id="ec-name" value={form.name} onChange={(e) => set('name', e.target.value)} aria-required="true" />
            </div>
            <div>
              <Label htmlFor="ec-rel">Relationship *</Label>
              <Input id="ec-rel" value={form.relationship} onChange={(e) => set('relationship', e.target.value)} aria-required="true" />
            </div>
            <div>
              <Label htmlFor="ec-phone">Phone *</Label>
              <Input id="ec-phone" type="tel" value={form.phone} onChange={(e) => set('phone', e.target.value)} aria-required="true" />
            </div>
            <div>
              <Label htmlFor="ec-email">Email</Label>
              <Input id="ec-email" type="email" value={form.email} onChange={(e) => set('email', e.target.value)} />
            </div>
            <div>
              <Label htmlFor="ec-notes">Notes</Label>
              <Input id="ec-notes" value={form.notes} onChange={(e) => set('notes', e.target.value)} />
            </div>
            <div className="flex items-center gap-2">
              <Checkbox id="ec-primary" checked={form.isPrimary} onCheckedChange={(v) => set('isPrimary', v === true)} />
              <Label htmlFor="ec-primary">Primary Emergency Contact</Label>
            </div>
            <div className="flex items-center gap-2">
              <Checkbox
                id="ec-decisions"
                checked={form.canMakeHealthcareDecisions}
                onCheckedChange={(v) => set('canMakeHealthcareDecisions', v === true)}
              />
              <Label htmlFor="ec-decisions">Authorized for Healthcare Decisions</Label>
            </div>
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit">Save</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </Card>
  );
};
