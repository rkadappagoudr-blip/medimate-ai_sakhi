import React, { useState, useEffect } from 'react';
import { ShieldCheck, UserPlus, Trash2, Mail, Check, AlertCircle } from 'lucide-react';
import { api } from '../../services/api';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { Badge } from '../../components/ui/Badge';

export const MyGuardiansPage: React.FC = () => {
  const [guardians, setGuardians] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Invite modal
  const [isInviteOpen, setIsInviteOpen] = useState(false);
  const [guardianEmail, setGuardianEmail] = useState('');
  const [relationshipType, setRelationshipType] = useState('daughter');
  const [viewProfile, setViewProfile] = useState(true);
  const [viewReports, setViewReports] = useState(true);
  const [viewMedications, setViewMedications] = useState(true);
  const [viewAppointments, setViewAppointments] = useState(true);
  const [bookAppointments, setBookAppointments] = useState(true);
  const [viewDocuments, setViewDocuments] = useState(false);
  const [isInviting, setIsInviting] = useState(false);
  const [inviteError, setInviteError] = useState('');

  const loadGuardians = async () => {
    setIsLoading(true);
    try {
      const res = await api.getMyGuardians();
      if (res.success && res.data) setGuardians(res.data);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadGuardians();
  }, []);

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!guardianEmail) {
      setInviteError('Please enter the guardian’s email address');
      return;
    }
    setInviteError('');
    setIsInviting(true);

    try {
      await api.inviteGuardian({
        guardianEmail,
        relationshipType,
        permissions: {
          viewProfile,
          viewReports,
          viewMedications,
          viewAppointments,
          bookAppointments,
          viewDocuments,
        },
      });

      setIsInviteOpen(false);
      setGuardianEmail('');
      loadGuardians();
    } catch (err: any) {
      setInviteError(err.message || 'Invitation failed');
    } finally {
      setIsInviting(false);
    }
  };

  const handleRemove = async (id: string) => {
    if (confirm('Revoke access for this guardian?')) {
      await api.removeGuardian(id);
      loadGuardians();
    }
  };

  const handleRespond = async (id: string, action: 'accept' | 'reject') => {
    try {
      await api.respondToGuardianRequest(id, action);
      loadGuardians();
    } catch (err: any) {
      alert(err.message || 'Failed to update request');
    }
  };

  const pendingRequests = guardians.filter(g => g.status === 'pending');
  const acceptedGuardians = guardians.filter(g => g.status !== 'pending');

  return (
    <div className="space-y-6 max-w-4xl mx-auto animate-fade-in text-[#26364A]">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-3xl border border-[#D7EBFB] shadow-[0_4px_20px_rgba(25,118,210,0.05)]">
        <div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#E0F2F1] text-[#00796B] border border-[#B2DFDB] text-xs font-bold mb-2">
            <ShieldCheck className="w-3.5 h-3.5 text-[#26A69A]" /> Caregiver Authorization System
          </div>
          <h1 className="text-2xl font-black text-[#26364A] font-display">Authorized Guardians & Caregivers</h1>
          <p className="text-xs text-[#546E7A] font-medium">
            Grant permission to trusted family members or caregivers to view health records and coordinate appointment logistics.
          </p>
        </div>

        <Button
          variant="primary"
          onClick={() => setIsInviteOpen(true)}
          icon={<UserPlus className="w-4 h-4" />}
          className="bg-[#26A69A] hover:bg-[#00897B] text-white font-bold"
        >
          Authorize New Guardian
        </Button>
      </div>

      {/* Incoming Guardian Connection Requests (Patient can Accept or Reject) */}
      {pendingRequests.length > 0 && (
        <Card className="p-6 border-2 border-[#26A69A]/40 bg-gradient-to-r from-[#E0F2F1]/50 to-white shadow-md">
          <div className="flex items-center gap-2 mb-3">
            <span className="w-2.5 h-2.5 rounded-full bg-[#26A69A] animate-ping" />
            <h3 className="text-sm font-black text-[#00796B] uppercase tracking-wider font-display">
              Pending Caregiver Requests ({pendingRequests.length})
            </h3>
          </div>
          <p className="text-xs text-[#546E7A] mb-4">
            The following guardians or family members have requested to connect with your health account. You can accept or decline based on your choice.
          </p>

          <div className="space-y-3">
            {pendingRequests.map(req => (
              <div key={req.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl bg-white border border-[#B2DFDB] shadow-2xs">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-[#E0F2F1] text-[#00796B] font-black flex items-center justify-center text-sm border border-[#B2DFDB]">
                    {req.guardianName?.charAt(0) || 'G'}
                  </div>
                  <div>
                    <h4 className="text-sm font-black text-[#26364A]">{req.guardianName}</h4>
                    <p className="text-xs text-[#26A69A] font-bold capitalize">Requested Role: {req.relationshipType}</p>
                    <p className="text-[11px] text-[#546E7A]">{req.guardianEmail}</p>
                  </div>
                </div>

                <div className="flex items-center gap-2 self-end sm:self-auto">
                  <Button
                    size="sm"
                    variant="primary"
                    className="bg-[#2E7D32] hover:bg-[#1b5e20] text-white text-xs font-bold"
                    onClick={() => handleRespond(req.id, 'accept')}
                  >
                    <Check className="w-3.5 h-3.5 mr-1" /> Accept Request
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="text-rose-600 hover:bg-rose-50 border-rose-200 text-xs font-bold"
                    onClick={() => handleRespond(req.id, 'reject')}
                  >
                    Decline
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {acceptedGuardians.length === 0 && pendingRequests.length === 0 ? (
        <Card className="text-center py-12">
          <ShieldCheck className="w-12 h-12 text-midnight-200 mx-auto mb-3" />
          <h3 className="text-base font-bold text-midnight-950">No Guardians Connected</h3>
          <p className="text-xs text-midnight-500 mt-1 max-w-md mx-auto">
            Authorize a family member (daughter, son, spouse, or relative) to help coordinate your doctor visits and monitor medications.
          </p>
          <Button
            variant="primary"
            size="sm"
            className="mt-4"
            onClick={() => setIsInviteOpen(true)}
            icon={<UserPlus className="w-4 h-4" />}
          >
            Invite a Guardian
          </Button>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {acceptedGuardians.map(g => (
            <Card key={g.id} className="flex flex-col justify-between">
              <div>
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-3">
                    <div className="p-2.5 rounded-xl bg-teal-50 text-teal-700 font-bold text-sm">
                      {g.guardianName?.charAt(0) || 'G'}
                    </div>
                    <div>
                      <h4 className="text-sm font-bold text-midnight-950">{g.guardianName}</h4>
                      <p className="text-xs text-teal-700 capitalize font-medium">{g.relationshipType}</p>
                      <p className="text-[11px] text-midnight-400 mt-0.5">{g.guardianEmail}</p>
                    </div>
                  </div>

                  <Badge variant={g.status === 'accepted' ? 'success' : 'warning'}>
                    {g.status}
                  </Badge>
                </div>

                <div className="mt-4 pt-3 border-t border-midnight-100">
                  <span className="text-[11px] font-bold text-midnight-700 block mb-1.5">Granted Permissions:</span>
                  <div className="flex flex-wrap gap-1.5 text-[10px]">
                    {g.permissions.viewProfile && <span className="px-2 py-0.5 rounded-md bg-midnight-50 text-midnight-800">Profile</span>}
                    {g.permissions.viewReports && <span className="px-2 py-0.5 rounded-md bg-midnight-50 text-midnight-800">Reports</span>}
                    {g.permissions.viewMedications && <span className="px-2 py-0.5 rounded-md bg-midnight-50 text-midnight-800">Medicines</span>}
                    {g.permissions.viewAppointments && <span className="px-2 py-0.5 rounded-md bg-midnight-50 text-midnight-800">Appointments</span>}
                    {g.permissions.bookAppointments && <span className="px-2 py-0.5 rounded-md bg-teal-50 text-teal-800 font-semibold">Can Book Appts</span>}
                  </div>
                </div>
              </div>

              <div className="mt-5 pt-3 border-t border-midnight-100 flex justify-end">
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-red-600 hover:bg-red-50 text-xs"
                  onClick={() => handleRemove(g.id)}
                  icon={<Trash2 className="w-3.5 h-3.5" />}
                >
                  Revoke Authorization
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Invite Modal */}
      <Modal isOpen={isInviteOpen} onClose={() => setIsInviteOpen(false)} title="Authorize Guardian">
        <form onSubmit={handleInvite} className="space-y-4">
          {inviteError && (
            <div className="flex items-center gap-2 p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{inviteError}</span>
            </div>
          )}

          <Input
            label="Guardian's Email Address"
            type="email"
            required
            icon={<Mail className="w-4 h-4" />}
            placeholder="family.member@example.com"
            value={guardianEmail}
            onChange={e => setGuardianEmail(e.target.value)}
          />

          <div>
            <label className="block text-sm font-semibold text-midnight-900 mb-1">Relationship</label>
            <select
              value={relationshipType}
              onChange={e => setRelationshipType(e.target.value)}
              className="w-full rounded-xl border border-midnight-200 bg-white text-midnight-950 text-sm py-2.5 px-3 focus:outline-none focus:ring-2 focus:ring-teal-500"
            >
              <option value="daughter">Daughter</option>
              <option value="son">Son</option>
              <option value="spouse">Spouse / Partner</option>
              <option value="mother">Mother</option>
              <option value="father">Father</option>
              <option value="sibling">Sibling (Brother / Sister)</option>
              <option value="relative">Other Relative</option>
              <option value="caregiver">Professional Caregiver</option>
            </select>
          </div>

          <div>
            <label className="block text-sm font-semibold text-midnight-900 mb-2">Permissions to Grant</label>
            <div className="space-y-2 text-xs">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={viewReports}
                  onChange={e => setViewReports(e.target.checked)}
                  className="rounded text-teal-600 focus:ring-teal-500"
                />
                <span>View uploaded medical reports and AI summaries</span>
              </label>

              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={viewMedications}
                  onChange={e => setViewMedications(e.target.checked)}
                  className="rounded text-teal-600 focus:ring-teal-500"
                />
                <span>View current medication schedule and doses</span>
              </label>

              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={bookAppointments}
                  onChange={e => setBookAppointments(e.target.checked)}
                  className="rounded text-teal-600 focus:ring-teal-500"
                />
                <span>Allow guardian to book doctor appointments on my behalf</span>
              </label>

              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={viewDocuments}
                  onChange={e => setViewDocuments(e.target.checked)}
                  className="rounded text-teal-600 focus:ring-teal-500"
                />
                <span>View insurance and official identity documents</span>
              </label>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setIsInviteOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" isLoading={isInviting}>
              Authorize Guardian
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

