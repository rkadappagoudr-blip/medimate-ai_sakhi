import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Users, Activity, FileCheck2, Calendar, Pill, ArrowRight, ShieldCheck, Heart, UserPlus, Clock, Check, AlertCircle } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { api } from '../../services/api';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { Modal } from '../../components/ui/Modal';
import { Input } from '../../components/ui/Input';

export const GuardianDashboard: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [connectedPatients, setConnectedPatients] = useState<any[]>([]);
  const [pendingRequests, setPendingRequests] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Send request modal
  const [isRequestOpen, setIsRequestOpen] = useState(false);
  const [patientEmail, setPatientEmail] = useState('');
  const [relationshipType, setRelationshipType] = useState('Son');
  const [isSending, setIsSending] = useState(false);
  const [requestError, setRequestError] = useState('');
  const [requestSuccess, setRequestSuccess] = useState('');

  const loadData = () => {
    setIsLoading(true);
    Promise.all([api.getMyPatients(), api.getGuardianPendingRequests()])
      .then(([patRes, reqRes]) => {
        if (patRes.success && patRes.data) setConnectedPatients(patRes.data);
        if (reqRes.success && reqRes.data) setPendingRequests(reqRes.data);
      })
      .finally(() => setIsLoading(false));
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleSendRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!patientEmail.trim()) {
      setRequestError('Please enter the patient’s registered email address.');
      return;
    }
    setRequestError('');
    setIsSending(true);

    try {
      const res = await api.sendPatientRequest({
        patientEmail: patientEmail.trim(),
        relationshipType,
      });

      setRequestSuccess(res.message || 'Request successfully sent to patient for approval.');
      setTimeout(() => {
        setRequestSuccess('');
        setIsRequestOpen(false);
        setPatientEmail('');
        loadData();
      }, 1800);
    } catch (err: any) {
      setRequestError(err.message || 'Failed to send request');
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="space-y-8 animate-fade-in text-[#26364A]">
      {/* Guardian Welcome Banner */}
      <div className="bg-gradient-to-r from-[#1E2B3B] via-[#1565C0] to-[#1976D2] rounded-3xl p-6 md:p-8 text-white shadow-[0_8px_30px_rgba(25,118,210,0.18)] border border-white/20 relative overflow-hidden">
        <div className="relative z-10">
          <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-white/15 text-white text-xs font-bold mb-2.5 backdrop-blur-md border border-white/20">
            <ShieldCheck className="w-3.5 h-3.5 text-[#80CBC4]" />
            Authorized Guardian Care Center • Ward Monitoring Active
          </div>
          <h1 className="text-2xl md:text-3xl font-black tracking-tight font-display">
            Hello, {user?.fullName || 'Guardian'}
          </h1>
          <p className="text-xs md:text-sm text-blue-100 mt-1 max-w-xl font-medium leading-relaxed">
            Coordinate care, monitor medication adherence, review clinical lab reports, and assist authorized family members with appointment schedules.
          </p>
        </div>
      </div>

      {/* Connected Patients Section */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="text-lg font-black text-[#26364A] flex items-center gap-2 font-display">
            <Users className="w-5 h-5 text-[#26A69A]" /> Connected Family Members ({connectedPatients.length})
          </h2>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="primary"
              className="bg-[#26A69A] hover:bg-[#00897B] text-white text-xs font-bold"
              onClick={() => setIsRequestOpen(true)}
              icon={<UserPlus className="w-4 h-4" />}
            >
              Send Request to Patient
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="text-xs font-bold"
              onClick={() => navigate('/guardian/care')}
            >
              Care Coordination
            </Button>
          </div>
        </div>

        {/* Pending Requests Sent Awaiting Patient Approval */}
        {pendingRequests.length > 0 && (
          <Card className="p-4 border-2 border-dashed border-[#B2DFDB] bg-[#E0F2F1]/30">
            <div className="flex items-center gap-2 mb-2">
              <Clock className="w-4 h-4 text-[#00796B]" />
              <span className="text-xs font-black text-[#00796B] uppercase tracking-wider">
                Connection Requests Sent ({pendingRequests.length}) • Awaiting Patient Acceptance
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {pendingRequests.map(r => (
                <div key={r.id} className="p-3 rounded-2xl bg-white border border-[#D7EBFB] flex items-center justify-between text-xs">
                  <div>
                    <span className="font-bold text-[#26364A]">{r.patientName || r.patientEmail}</span>
                    <span className="text-[11px] text-[#546E7A] block">Role: {r.relationshipType}</span>
                  </div>
                  <Badge variant="warning">⏳ Awaiting Approval</Badge>
                </div>
              ))}
            </div>
          </Card>
        )}

        {connectedPatients.length === 0 ? (
          <Card className="text-center py-12 border-[#D7EBFB]">
            <Users className="w-12 h-12 text-[#83C2F1] mx-auto mb-3" />
            <h3 className="text-base font-black text-[#26364A]">No Patients Connected</h3>
            <p className="text-xs text-[#546E7A] mt-1 max-w-md mx-auto font-medium">
              When a patient invites you with your email ({user?.email}), their health dashboard, vital alerts, and care reminders will appear here.
            </p>
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {connectedPatients.map(p => (
              <Card key={p.relationshipId} className="flex flex-col justify-between hover:border-[#1976D2] border-[#D7EBFB] shadow-[0_4px_20px_rgba(25,118,210,0.06)] hover:-translate-y-1 transition-all">
                <div>
                  <div className="flex items-start justify-between">
                    <div className="flex items-center gap-3">
                      <div className="w-11 h-11 rounded-2xl bg-[#E0F2F1] text-[#00796B] font-bold flex items-center justify-center text-sm border border-[#B2DFDB]">
                        {p.patientName?.charAt(0) || 'P'}
                      </div>
                      <div>
                        <h4 className="text-sm font-black text-[#26364A]">{p.patientName}</h4>
                        <span className="text-xs font-bold text-[#26A69A] capitalize">
                          {p.relationshipType}
                        </span>
                        <div className="text-[11px] text-[#546E7A] mt-0.5 font-medium">{p.patientEmail}</div>
                      </div>
                    </div>
                    <Badge variant="success">✓ Authorized</Badge>
                  </div>

                  <div className="mt-4 pt-3 border-t border-[#EDF6FD] text-xs space-y-1 text-[#546E7A] font-medium">
                    {p.bloodGroup && <div><span className="font-bold text-[#26364A]">Blood Group:</span> {p.bloodGroup}</div>}
                    {p.dateOfBirth && <div><span className="font-bold text-[#26364A]">DOB:</span> {p.dateOfBirth}</div>}
                  </div>
                </div>

                <div className="mt-5 pt-3 border-t border-[#EDF6FD] flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-[#2E7D32]">● Permissions Active</span>
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={() => navigate(`/guardian/patients?patientId=${p.patientUserId}`)}
                  >
                    View Care Records <ArrowRight className="w-3.5 h-3.5 ml-1" />
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>

      {/* Send Request to Patient Modal */}
      <Modal isOpen={isRequestOpen} onClose={() => setIsRequestOpen(false)} title="Send Connection Request to Patient">
        <form onSubmit={handleSendRequest} className="space-y-4">
          <p className="text-xs text-[#546E7A]">
            Enter the patient’s registered MediMate email. The patient will receive your request on their portal to accept or decline.
          </p>

          {requestError && (
            <div className="flex items-center gap-2 p-3 bg-red-50 border border-red-200 text-red-700 text-xs font-bold rounded-xl">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{requestError}</span>
            </div>
          )}

          {requestSuccess && (
            <div className="flex items-center gap-2 p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold rounded-xl">
              <Check className="w-4 h-4 shrink-0" />
              <span>{requestSuccess}</span>
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-[#26364A] mb-1">Patient Registered Email</label>
            <input
              type="email"
              required
              placeholder="e.g. patient@medimate.ai"
              value={patientEmail}
              onChange={e => setPatientEmail(e.target.value)}
              className="w-full rounded-xl border border-[#D7EBFB] px-3.5 py-2.5 text-xs text-[#26364A] font-semibold focus:outline-none focus:ring-2 focus:ring-[#26A69A]"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-[#26364A] mb-1">Your Relationship to Patient</label>
            <select
              value={relationshipType}
              onChange={e => setRelationshipType(e.target.value)}
              className="w-full rounded-xl border border-[#D7EBFB] px-3.5 py-2.5 text-xs text-[#26364A] font-semibold focus:outline-none focus:ring-2 focus:ring-[#26A69A] bg-white"
            >
              <option value="Son">Son</option>
              <option value="Daughter">Daughter</option>
              <option value="Spouse">Spouse (Husband/Wife)</option>
              <option value="Parent">Parent (Father/Mother)</option>
              <option value="Caregiver">Authorized Healthcare Caregiver</option>
              <option value="Sibling">Brother / Sister</option>
              <option value="Guardian">Legal Healthcare Guardian</option>
            </select>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-[#EDF6FD]">
            <Button type="button" variant="ghost" onClick={() => setIsRequestOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" isLoading={isSending} icon={<UserPlus className="w-4 h-4" />}>
              Send Connection Request
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

